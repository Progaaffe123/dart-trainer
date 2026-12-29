import { err, ok, type Result } from './result';

export type Multiplier = 1 | 2 | 3;

export type Dart =
  | { readonly kind: 'miss' }
  | { readonly kind: 'hit'; readonly number: number; readonly multiplier: Multiplier };

export type DartError = { code: 'INVALID_NUMBER'; number: number } | { code: 'TRIPLE_BULL' };

const BULL = 25;

export const BOARD_ORDER: readonly number[] = Object.freeze([
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
]);

export const MISS: Dart = Object.freeze({ kind: 'miss' as const });

function isValidNumber(n: number): boolean {
  return Number.isInteger(n) && ((n >= 1 && n <= 20) || n === BULL);
}

export function createDart(number: number, multiplier: Multiplier): Result<Dart, DartError> {
  if (!isValidNumber(number)) {
    return err({ code: 'INVALID_NUMBER', number });
  }
  if (number === BULL && multiplier === 3) {
    return err({ code: 'TRIPLE_BULL' });
  }
  return ok(Object.freeze({ kind: 'hit' as const, number, multiplier }));
}

/** Kaputte Struktur, z. B. in gespeicherten Daten. */
export interface MalformedDart {
  code: 'MALFORMED_DART';
}

function isMultiplier(n: unknown): n is Multiplier {
  return n === 1 || n === 2 || n === 3;
}

/** Liest einen Dart aus ungeprüften (gespeicherten) Daten. */
export function parseDart(raw: unknown): Result<Dart, DartError | MalformedDart> {
  if (typeof raw !== 'object' || raw === null) return err({ code: 'MALFORMED_DART' });
  const { kind, number, multiplier } = raw as Record<string, unknown>;
  if (kind === 'miss') return ok(MISS);
  if (kind !== 'hit' || typeof number !== 'number' || !isMultiplier(multiplier)) return err({ code: 'MALFORMED_DART' });
  return createDart(number, multiplier);
}

export function dartScore(d: Dart): number {
  return d.kind === 'miss' ? 0 : d.number * d.multiplier;
}

export function isDouble(d: Dart): boolean {
  return d.kind === 'hit' && d.multiplier === 2;
}

export function isTriple(d: Dart): boolean {
  return d.kind === 'hit' && d.multiplier === 3;
}

export function dartLabel(d: Dart): string {
  if (d.kind === 'miss') {
    return 'MISS';
  }
  if (d.number === BULL) {
    return d.multiplier === 2 ? 'BULL' : '25';
  }
  const prefix = d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : 'S';
  return prefix + String(d.number);
}
