/** Dauer, in der der Rest vom alten zum neuen Wert herunterzählt. */
export const COUNTDOWN_MS = 800;

/** Erst schnell, dann langsam (kubisches Ease-out). */
function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

/**
 * Angezeigter Wert `elapsedMs` nach Beginn des Herunterzählens von `from` nach `to`
 * (rein, ganzzahlig, endet genau bei `to`).
 */
export function countdownValue(from: number, to: number, durationMs: number, elapsedMs: number): number {
  if (durationMs <= 0 || elapsedMs >= durationMs) return to;
  if (elapsedMs <= 0) return from;
  return Math.round(from - (from - to) * easeOutCubic(elapsedMs / durationMs));
}
