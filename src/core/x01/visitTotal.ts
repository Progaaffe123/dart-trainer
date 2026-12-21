import { err, ok, type Result } from '../result';
import { minCheckoutDarts } from '../checkout';
import type { InMode, OutMode } from './config';

/** Summen, die mit drei Darts nicht erreichbar sind. */
export const IMPOSSIBLE_VISIT_TOTALS: readonly number[] = [163, 166, 169, 172, 173, 175, 176, 178, 179];

const MAX_VISIT_TOTAL = 180;
const MAX_DARTS = 3;

export type VisitTotalError =
  | { code: 'TOTAL_OUT_OF_RANGE'; total: number }
  | { code: 'TOTAL_IMPOSSIBLE'; total: number }
  | { code: 'CHECKOUT_IMPOSSIBLE'; remaining: number }
  | { code: 'INVALID_DART_COUNTS' }
  | { code: 'TOO_FEW_DARTS'; remaining: number; minDarts: number };

export interface VisitTotalOutcome {
  bust: boolean;
  checkout: boolean;
}

/**
 * Prüft eine Summeneingabe auf Plausibilität und bestimmt Bust/Checkout.
 * Reihenfolge: Dart-Zahlen und Bereich, unmögliche Summe, dann Bust/Checkout
 * (Checkout: unmöglich, zu wenige Darts, fehlender Doppel-/Triple-Versuch).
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
  const countsValid =
    Number.isInteger(dartsThrown) &&
    dartsThrown >= 1 &&
    dartsThrown <= MAX_DARTS &&
    Number.isInteger(dartsAtDouble) &&
    dartsAtDouble >= 0 &&
    dartsAtDouble <= dartsThrown;
  if (!countsValid) {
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
  const minDarts = minCheckoutDarts(remaining, outMode);
  if (minDarts === null) {
    return err({ code: 'CHECKOUT_IMPOSSIBLE', remaining });
  }
  if (dartsThrown < minDarts) {
    return err({ code: 'TOO_FEW_DARTS', remaining, minDarts });
  }
  if (outMode !== 'single' && dartsAtDouble === 0) {
    return err({ code: 'INVALID_DART_COUNTS' });
  }
  return ok({ bust: false, checkout: true });
}
