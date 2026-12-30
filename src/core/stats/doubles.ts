import { dartScore } from '../dart';
import { aroundTheClockState } from '../games/aroundTheClock';
import { DOUBLES_IN_ORDER, doublesState, isDoubleOf, type DoubleTally } from '../games/doubles';
import type { Game } from '../games/game';
import { computeState, type X01Match } from '../x01/match';

const BULL = 25;
const HIGHEST_DOUBLE_REST = 40;

/** Das Doppel, das `remaining` sofort beendet; `null`, wenn es keins gibt. */
function finishingDouble(remaining: number): number | null {
  if (remaining === 2 * BULL) return BULL;
  return remaining >= 2 && remaining <= HIGHEST_DOUBLE_REST && remaining % 2 === 0 ? remaining / 2 : null;
}

/** Zählt je Doppel zusammen, von D1 bis Bull; Doppel ohne Darts fehlen. */
export function mergeTallies(tallies: readonly DoubleTally[]): DoubleTally[] {
  return DOUBLES_IN_ORDER.map((number) => {
    const own = tallies.filter((t) => t.number === number);
    return {
      number,
      hits: own.reduce((sum, t) => sum + t.hits, 0),
      darts: own.reduce((sum, t) => sum + t.darts, 0),
    };
  }).filter((t) => t.darts > 0);
}

/**
 * Versuche auf Doppel in einem X01-Spiel. Wie bei der Checkout-Quote gilt jeder Dart bei ausmachbarem
 * Rest als Versuch. Nur bei Double-Out: Sonst ist nicht klar, worauf gezielt wurde.
 */
export function x01DoubleTallies(match: X01Match, player: number): DoubleTally[] {
  if (match.config.outMode !== 'double') return [];
  const tallies: DoubleTally[] = [];
  for (const visit of computeState(match).visits) {
    if (visit.playerIndex !== player) continue;
    // Vor dem Double-In zählt hier zu viel, der Rest bleibt aber in jedem Fall über 50.
    let remaining = visit.remainingBefore;
    for (const dart of visit.darts ?? []) {
      const number = finishingDouble(remaining);
      if (number !== null) tallies.push({ number, hits: isDoubleOf(dart, number) ? 1 : 0, darts: 1 });
      remaining -= dartScore(dart);
    }
  }
  return mergeTallies(tallies);
}

function clockTallies({ config, darts }: Game): DoubleTally[] {
  if (config.type !== 'aroundTheClock' || config.field !== 'double') return [];
  return mergeTallies(
    darts.flatMap((dart, i) => {
      const { target } = aroundTheClockState(config, darts.slice(0, i));
      return target === null ? [] : [{ number: target, hits: isDoubleOf(dart, target) ? 1 : 0, darts: 1 }];
    }),
  );
}

/** Versuche auf Doppel in einer Übung mit festem Ziel; bei allen anderen Spielen leer. */
export function gameDoubleTallies(game: Game): DoubleTally[] {
  const { config, darts } = game;
  switch (config.type) {
    case 'doubles':
      return mergeTallies(doublesState(config, darts).perDouble);
    case 'checkIn':
      return mergeTallies([
        {
          number: config.target,
          hits: darts.filter((d) => isDoubleOf(d, config.target)).length,
          darts: darts.length,
        },
      ]);
    case 'aroundTheClock':
      return clockTallies(game);
    case 'scoring':
    case 'cricket':
      return [];
  }
}
