import type { Dart, Multiplier } from '../dart';
import { latestVisit } from './visits';

/** Welche Felder der Zahl zählen: alle, nur das Double oder nur das Triple. */
export type ClockField = 'any' | 'double' | 'triple';

export interface AroundTheClockConfig {
  readonly type: 'aroundTheClock';
  readonly field: ClockField;
}

export interface AroundTheClockState {
  type: 'aroundTheClock';
  /** Aktuelle Zielzahl; `null`, wenn die 20 getroffen ist. */
  target: number | null;
  hits: number;
  dartsThrown: number;
  currentVisit: Dart[];
  over: boolean;
}

export const CLOCK_TARGETS = 20;

const HIT_MULTIPLIER: Readonly<Record<ClockField, Multiplier>> = { any: 1, double: 2, triple: 3 };

/** Der Dart, der `target` in dieser Variante trifft (bei „alle Felder“ steht das Single dafür). */
export function clockHit(target: number, field: ClockField): Dart {
  return { kind: 'hit', number: target, multiplier: HIT_MULTIPLIER[field] };
}

function isHit(dart: Dart, target: number, field: ClockField): boolean {
  return (
    dart.kind === 'hit' &&
    dart.number === target &&
    (field === 'any' || dart.multiplier === HIT_MULTIPLIER[field])
  );
}

export function aroundTheClockState(config: AroundTheClockConfig, darts: readonly Dart[]): AroundTheClockState {
  const hits = darts.reduce((n, dart) => (isHit(dart, n + 1, config.field) ? n + 1 : n), 0);
  const over = hits >= CLOCK_TARGETS;
  return {
    type: 'aroundTheClock',
    target: over ? null : hits + 1,
    hits,
    dartsThrown: darts.length,
    currentVisit: latestVisit(darts),
    over,
  };
}
