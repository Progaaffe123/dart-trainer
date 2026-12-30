import type { Dart } from '../dart';
import type { Rng } from '../rng';
import { latestVisit } from './visits';

export const DOUBLES_DARTS = [3, 6, 9] as const;

/** Alle Doppel der Reihe nach: D1 bis D20, dann Bull (25). */
export const DOUBLES_IN_ORDER: readonly number[] = Object.freeze([...Array.from({ length: 20 }, (_, i) => i + 1), 25]);

export interface DoublesConfig {
  readonly type: 'doubles';
  readonly order: 'sequence' | 'random';
  /** Feste Dartzahl pro Doppel, unabhängig von Treffern. */
  readonly dartsPerDouble: (typeof DOUBLES_DARTS)[number];
  /** Tatsächliche Reihenfolge. Sie wird gespeichert, damit ein ausgelostes Training fortsetzbar bleibt. */
  readonly sequence: readonly number[];
}

export interface DoubleTally {
  number: number;
  hits: number;
  darts: number;
}

export interface DoublesState {
  type: 'doubles';
  /** Aktuelles Doppel; `null` nach dem letzten. */
  target: number | null;
  /** 1-basierte Nummer des laufenden Doppels. */
  position: number;
  /** Schon geworfene Darts auf das laufende Doppel. */
  dartsAtTarget: number;
  hits: number;
  dartsThrown: number;
  /** Treffer und Darts je Doppel, immer von D1 bis Bull. */
  perDouble: DoubleTally[];
  currentVisit: Dart[];
  over: boolean;
}

/** Der Dart auf das Doppel von `number` (25: Bull). */
export function doubleOf(number: number): Dart {
  return { kind: 'hit', number, multiplier: 2 };
}

export function isDoubleOf(dart: Dart, number: number | undefined): boolean {
  return dart.kind === 'hit' && dart.multiplier === 2 && dart.number === number;
}

/** Lost die Reihenfolge aus (Fisher-Yates). */
export function shuffledDoubles(rng: Rng): number[] {
  const pool = [...DOUBLES_IN_ORDER];
  const drawn: number[] = [];
  while (pool.length > 0) drawn.push(...pool.splice(Math.floor(rng() * pool.length), 1));
  return drawn;
}

/** Liest eine Reihenfolge aus ungeprüften Daten: jedes Doppel genau einmal; sonst `null`. */
export function parseSequence(raw: unknown, order: DoublesConfig['order']): number[] | null {
  if (!Array.isArray(raw) || raw.length !== DOUBLES_IN_ORDER.length) return null;
  const values: readonly unknown[] = raw;
  const complete = DOUBLES_IN_ORDER.every((n) => values.includes(n));
  const inOrder = DOUBLES_IN_ORDER.every((n, i) => values[i] === n);
  if (!complete || (order === 'sequence' && !inOrder)) return null;
  return values.filter((n) => typeof n === 'number');
}

export function doublesState(config: DoublesConfig, darts: readonly Dart[]): DoublesState {
  const { sequence, dartsPerDouble } = config;
  const perDouble = DOUBLES_IN_ORDER.map((number) => {
    const start = sequence.indexOf(number) * dartsPerDouble;
    const thrown = darts.slice(start, start + dartsPerDouble);
    return { number, hits: thrown.filter((d) => isDoubleOf(d, number)).length, darts: thrown.length };
  });
  const over = darts.length >= sequence.length * dartsPerDouble;
  const index = over ? sequence.length - 1 : Math.floor(darts.length / dartsPerDouble);
  return {
    type: 'doubles',
    target: over ? null : (sequence[index] ?? null),
    position: index + 1,
    dartsAtTarget: darts.length - index * dartsPerDouble,
    hits: perDouble.reduce((sum, d) => sum + d.hits, 0),
    dartsThrown: darts.length,
    perDouble,
    currentVisit: latestVisit(darts),
    over,
  };
}
