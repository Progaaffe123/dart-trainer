import type { Dart } from '../dart';

export const DARTS_PER_VISIT = 3;

/** Die zuletzt begonnene Aufnahme; eine volle bleibt stehen, bis der nächste Dart fliegt. */
export function latestVisit(darts: readonly Dart[]): Dart[] {
  if (darts.length === 0) return [];
  return darts.slice(Math.floor((darts.length - 1) / DARTS_PER_VISIT) * DARTS_PER_VISIT);
}
