import type { Dart } from '../dart';
import type { Game } from '../games/game';
import { DARTS_PER_VISIT } from '../games/visits';
import { computeState, type X01Match } from '../x01/match';

/** Geworfene Darts eines Spielers. */
export interface ThrownDarts {
  darts: readonly Dart[];
  /** Darts aus Summeneingaben: geworfen, aber ohne bekanntes Feld. */
  unrecorded: number;
}

export interface NumberHits {
  /** 1 bis 20, 25 für Bull. */
  number: number;
  single: number;
  double: number;
  triple: number;
  total: number;
}

export interface HitStats {
  /** Darts mit bekanntem Ergebnis, samt Fehlwürfen. */
  darts: number;
  misses: number;
  unrecorded: number;
  /** Treffer des meistgetroffenen einzelnen Feldes. */
  highest: number;
  /** Nur getroffene Zahlen, häufigste zuerst. */
  numbers: NumberHits[];
}

export function x01Throws(match: X01Match): ThrownDarts[] {
  const state = computeState(match);
  return state.remaining.map((_, player) => {
    const visits = state.visits.filter((v) => v.playerIndex === player);
    const running = player === state.currentPlayer ? state.currentVisitDarts : [];
    return {
      darts: [...visits.flatMap((v) => v.darts ?? []), ...running],
      unrecorded: visits.reduce((sum, v) => (v.darts === null ? sum + v.dartsThrown : sum), 0),
    };
  });
}

/** Trainings und Cricket: Die Spieler wechseln sich nach je drei Darts ab. */
export function gameThrows(game: Game): ThrownDarts[] {
  return Array.from({ length: game.playerCount }, (_, player) => ({
    darts: game.darts.filter((_dart, i) => Math.floor(i / DARTS_PER_VISIT) % game.playerCount === player),
    unrecorded: 0,
  }));
}

export function mergeThrows(throws: readonly ThrownDarts[]): ThrownDarts {
  return {
    darts: throws.flatMap((t) => t.darts),
    unrecorded: throws.reduce((sum, t) => sum + t.unrecorded, 0),
  };
}

const FIELD = { 1: 'single', 2: 'double', 3: 'triple' } as const;

export function hitStats({ darts, unrecorded }: ThrownDarts): HitStats {
  const byNumber = new Map<number, NumberHits>();
  let misses = 0;
  for (const dart of darts) {
    if (dart.kind === 'miss') {
      misses += 1;
      continue;
    }
    const { number } = dart;
    const entry = byNumber.get(number) ?? { number, single: 0, double: 0, triple: 0, total: 0 };
    entry[FIELD[dart.multiplier]] += 1;
    entry.total += 1;
    byNumber.set(number, entry);
  }
  const numbers = [...byNumber.values()].sort((a, b) => b.total - a.total || b.number - a.number);
  return {
    darts: darts.length,
    misses,
    unrecorded,
    highest: Math.max(0, ...numbers.flatMap((n) => [n.single, n.double, n.triple])),
    numbers,
  };
}
