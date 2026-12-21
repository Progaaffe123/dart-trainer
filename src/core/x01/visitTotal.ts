import { err, ok, type Result } from '../result';
import type { InMode, OutMode } from './config';

/** Summen, die mit drei Darts nicht erreichbar sind. */
export const IMPOSSIBLE_VISIT_TOTALS: readonly number[] = [163, 166, 169, 172, 173, 175, 176, 178, 179];

/** Restpunktzahlen > 170 sowie diese Werte sind mit Double-Out nicht in einer Aufnahme zu beenden. */
const IMPOSSIBLE_DOUBLE_OUT_FINISHES: readonly number[] = [169, 168, 166, 165, 163, 162, 159];
const MAX_DOUBLE_OUT_FINISH = 170;
const MAX_VISIT_TOTAL = 180;

export type VisitTotalError =
  | { code: 'TOTAL_OUT_OF_RANGE'; total: number }
  | { code: 'TOTAL_IMPOSSIBLE'; total: number }
  | { code: 'CHECKOUT_IMPOSSIBLE'; remaining: number }
  | { code: 'INVALID_DART_COUNTS' };

export interface VisitTotalOutcome {
  bust: boolean;
  checkout: boolean;
}

function isImpossibleFinish(remaining: number, outMode: OutMode): boolean {
  if (outMode === 'double') {
    return remaining > MAX_DOUBLE_OUT_FINISH || IMPOSSIBLE_DOUBLE_OUT_FINISHES.includes(remaining);
  }
  return remaining > MAX_VISIT_TOTAL;
}

/**
 * Prüft eine Summeneingabe auf Plausibilität und bestimmt Bust/Checkout.
 * Reihenfolge: Dart-Zahlen und Bereich, unmögliche Summe, dann Bust/Checkout.
 * Eine Summe über dem Rest (oder Rest 1 bei Double/Master-Out) ist ein Bust, kein Fehler.
 */
export function validateVisitTotal(
  total: number,
  dartsThrown: number,
  dartsAtDouble: number,
  remaining: number,
  outMode: OutMode,
  inMode: InMode,
  hasDoubledIn: boolean,
): Result<VisitTotalOutcome, VisitTotalError> {
  if (dartsAtDouble > dartsThrown) {
    return err({ code: 'INVALID_DART_COUNTS' });
  }
  if (!Number.isInteger(total) || total < 0 || total > MAX_VISIT_TOTAL) {
    return err({ code: 'TOTAL_OUT_OF_RANGE', total });
  }
  if (IMPOSSIBLE_VISIT_TOTALS.includes(total)) {
    return err({ code: 'TOTAL_IMPOSSIBLE', total });
  }
  // Bei Double-In zählt die erste Summe > 0 als eingecheckt; vorher wird nichts abgezogen.
  const counts = inMode === 'straight' || hasDoubledIn || total > 0;
  if (!counts) {
    return ok({ bust: false, checkout: false });
  }
  const after = remaining - total;
  if (after < 0 || (after === 1 && outMode !== 'single')) {
    return ok({ bust: true, checkout: false });
  }
  if (after > 0) {
    return ok({ bust: false, checkout: false });
  }
  if (isImpossibleFinish(remaining, outMode)) {
    return err({ code: 'CHECKOUT_IMPOSSIBLE', remaining });
  }
  if (outMode === 'double' && dartsAtDouble === 0) {
    return err({ code: 'INVALID_DART_COUNTS' });
  }
  return ok({ bust: false, checkout: true });
}
