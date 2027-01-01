import { dartScore, isDouble, type Dart } from '../dart';
import { DARTS_PER_VISIT } from './visits';

export const LADDER_ROUNDS = [5, 10, 20] as const;
export const LADDER_VISITS_PER_ROUND = 3;
const LOWEST_TARGET = 121;

/** Hohe Reste checken: Jeder Versuch hat neun Darts; danach geht es einen Punkt hoch oder runter. */
export interface LadderConfig {
  readonly type: 'ladder';
  /** Anzahl Versuche. */
  readonly rounds: (typeof LADDER_ROUNDS)[number];
}

/** Eine begonnene Aufnahme mit dem Rest an ihrem Anfang. */
export interface LadderVisit {
  remainingBefore: number;
  darts: Dart[];
}

export interface LadderState {
  type: 'ladder';
  /** Startzahl des laufenden Versuchs. */
  target: number;
  remaining: number;
  /** 1-basierte Nummer des laufenden Versuchs. */
  round: number;
  /** 1-basierte Nummer der laufenden Aufnahme im Versuch. */
  visit: number;
  /** Schon geworfene Darts der laufenden Aufnahme. */
  dartsInVisit: number;
  checkouts: number;
  /** Fertige Versuche. */
  roundsPlayed: number;
  /** Höchstes gechecktes Finish; `null` ohne Checkout. */
  best: number | null;
  dartsThrown: number;
  /** Darts der zuletzt begonnenen Aufnahme; eine fertige bleibt stehen, bis der nächste Dart fliegt. */
  currentVisit: Dart[];
  visits: LadderVisit[];
  /** Endete die gezeigte Aufnahme mit Bust oder Checkout? `null`, solange sie läuft, und nach drei normalen Darts. */
  visitEnd: 'bust' | 'checkout' | null;
  over: boolean;
}

export function ladderState(config: LadderConfig, darts: readonly Dart[]): LadderState {
  let target = LOWEST_TARGET;
  let remaining = target;
  let visit = 1;
  let checkouts = 0;
  let roundsPlayed = 0;
  let best: number | null = null;
  let running: LadderVisit | null = null;
  let visitEnd: LadderState['visitEnd'] = null;
  const visits: LadderVisit[] = [];

  for (const dart of darts) {
    if (running === null) {
      running = { remainingBefore: remaining, darts: [] };
      visits.push(running);
    }
    running.darts.push(dart);
    remaining -= dartScore(dart);

    const checkout = remaining === 0 && isDouble(dart);
    const bust = !checkout && remaining < 2;
    visitEnd = checkout ? 'checkout' : bust ? 'bust' : null;
    if (bust) remaining = running.remainingBefore;
    if (visitEnd === null && running.darts.length < DARTS_PER_VISIT) continue;

    running = null;
    if (!checkout && visit < LADDER_VISITS_PER_ROUND) {
      visit += 1;
      continue;
    }
    roundsPlayed += 1;
    if (checkout) {
      checkouts += 1;
      best = Math.max(best ?? 0, target);
      target += 1;
    } else {
      target = Math.max(LOWEST_TARGET, target - 1);
    }
    remaining = target;
    visit = 1;
  }

  return {
    type: 'ladder',
    target,
    remaining,
    round: Math.min(config.rounds, roundsPlayed + 1),
    visit,
    dartsInVisit: running?.darts.length ?? 0,
    checkouts,
    roundsPlayed,
    best,
    dartsThrown: darts.length,
    currentVisit: visits.at(-1)?.darts ?? [],
    visits,
    visitEnd,
    over: roundsPlayed >= config.rounds,
  };
}
