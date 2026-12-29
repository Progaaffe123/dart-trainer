import type { Dart } from '../dart';
import { isDoubleOf } from './doubles';
import { DARTS_PER_VISIT } from './visits';

export const CHECK_IN_ATTEMPTS = [10, 20, 30] as const;

/** Double-In üben: Jeder Versuch hat bis zu drei Darts und endet mit dem ersten Treffer. */
export interface CheckInConfig {
  readonly type: 'checkIn';
  /** Zahl des Doppels, 25 für Bull. */
  readonly target: number;
  readonly attempts: (typeof CHECK_IN_ATTEMPTS)[number];
}

export interface CheckInState {
  type: 'checkIn';
  /** 1-basierte Nummer des laufenden Versuchs. */
  attempt: number;
  /** Versuche mit Treffer. */
  checkIns: number;
  /** Davon mit dem ersten Dart. */
  firstDartHits: number;
  dartsThrown: number;
  /** Darts des zuletzt begonnenen Versuchs; ein fertiger bleibt stehen, bis der nächste Dart fliegt. */
  currentVisit: Dart[];
  over: boolean;
}

export function checkInState(config: CheckInConfig, darts: readonly Dart[]): CheckInState {
  let finished = 0;
  let checkIns = 0;
  let firstDartHits = 0;
  let currentVisit: Dart[] = [];
  let running = false;
  for (const dart of darts) {
    currentVisit = running ? [...currentVisit, dart] : [dart];
    const hit = isDoubleOf(dart, config.target);
    if (hit) {
      checkIns += 1;
      if (currentVisit.length === 1) firstDartHits += 1;
    }
    running = !hit && currentVisit.length < DARTS_PER_VISIT;
    if (!running) finished += 1;
  }
  return {
    type: 'checkIn',
    attempt: Math.min(config.attempts, finished + 1),
    checkIns,
    firstDartHits,
    dartsThrown: darts.length,
    currentVisit,
    over: finished >= config.attempts,
  };
}
