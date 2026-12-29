import { dartScore, type Dart, type Multiplier } from './dart';
import type { OutMode } from './x01/config';

type DartsLeft = 1 | 2 | 3;

const BULL = 25;
const MAX_SCORE = 180;

/** Lieblingsdoppel: die Nummer des Doppels (1–20) oder 25 für Bull. */
export type PreferredDouble = number;

/** Wählbare Lieblingsdoppel: D1 bis D20 und Bull. */
export const PREFERRED_DOUBLE_OPTIONS: readonly PreferredDouble[] = Object.freeze([
  ...Array.from({ length: 20 }, (_, i) => i + 1),
  BULL,
]);

export function isPreferredDouble(value: unknown): value is PreferredDouble {
  return typeof value === 'number' && PREFERRED_DOUBLE_OPTIONS.includes(value);
}

/** Bevorzugte Enddoppel in dieser Reihenfolge; Rest nach absteigender Nummer. */
const PREFERRED_DOUBLES: readonly number[] = [20, 16, 8, 10, 12, 18, 4, 2, 1, BULL];

type HitDart = Extract<Dart, { kind: 'hit' }>;

interface Segment {
  readonly dart: HitDart;
  readonly score: number;
  /** Rang als Setup-Dart (kleiner = bevorzugt). */
  readonly setupRank: number;
}

function hit(number: number, multiplier: Multiplier): HitDart {
  return { kind: 'hit', number, multiplier };
}

/** Aufschläge für unnatürliche Setup-Darts (Bull nur wenn nötig, Doppel vermeiden). */
const BULL_SETUP_PENALTY = 50;
const SINGLE_BULL_SETUP_PENALTY = 30;
const DOUBLE_SETUP_PENALTY = 20;
/** Gewicht des Enddoppels gegenüber der Summe der Setup-Ränge. */
const FINISH_WEIGHT = 3;
/** Grundrang für Bull und Doppel als Vorbereitung (hinter allen Triples T20..T1 = 0..19). */
const SETUP_BASE = 20;
/**
 * Singles sind leicht zu treffen: S10 bis S20 kosten nichts, kleinere je Nummer etwas mehr,
 * S1 und S2 zusätzlich. So schlägt ein Single, das ein gutes Doppel lässt, ein Triple mit
 * schlechterem Doppel (46: S6 D20 statt T10 D8), und 41 geht über S9 auf D16 statt über S1.
 */
const SMALL_SINGLE_STEP = 0.3;
const SMALL_SINGLE_BELOW = 10;
const TINY_SINGLE_MAX = 2;
const TINY_SINGLE_PENALTY = 1;

function setupRank(number: number, multiplier: Multiplier): number {
  const byNumber = 20 - number;
  if (number === BULL) {
    return SETUP_BASE + 20 + (multiplier === 2 ? BULL_SETUP_PENALTY : SINGLE_BULL_SETUP_PENALTY);
  }
  if (multiplier === 3) return byNumber;
  if (multiplier === 1) {
    const small = SMALL_SINGLE_STEP * Math.max(0, SMALL_SINGLE_BELOW - number);
    return number <= TINY_SINGLE_MAX ? small + TINY_SINGLE_PENALTY : small;
  }
  return SETUP_BASE + byNumber + DOUBLE_SETUP_PENALTY;
}

function buildSegments(): readonly Segment[] {
  const segments: Segment[] = [];
  const add = (number: number, multiplier: Multiplier): void => {
    const dart = hit(number, multiplier);
    segments.push({ dart, score: dartScore(dart), setupRank: setupRank(number, multiplier) });
  };
  for (let n = 1; n <= 20; n += 1) {
    add(n, 1);
    add(n, 2);
    add(n, 3);
  }
  add(BULL, 1);
  add(BULL, 2);
  return segments;
}

const SEGMENTS: readonly Segment[] = buildSegments();

function isValidFinish(dart: HitDart, outMode: OutMode): boolean {
  if (outMode === 'single') return true;
  if (outMode === 'master') return dart.multiplier !== 1;
  return dart.multiplier === 2;
}

/** Rang des letzten Darts (kleiner = bevorzugt). */
function finishRank(dart: HitDart): number {
  if (dart.multiplier === 2) {
    const preferred = PREFERRED_DOUBLES.indexOf(dart.number);
    return preferred >= 0 ? preferred : PREFERRED_DOUBLES.length + (19 - dart.number);
  }
  // Nur Single-/Master-Out: Singles und Triples ranken hinter allen Doppeln (>= 100),
  // höhere Punktzahl zuerst, bei gleicher Punktzahl das Single vor dem Triple.
  const score = dartScore(dart);
  return 100 + (60 - score) * 2 + (dart.multiplier === 1 ? 0 : 1);
}

/** 0, wenn der Weg auf dem Lieblingsdoppel endet, sonst 1 (dann entscheidet die Standard-Rangfolge). */
function missesPreferred(dart: HitDart, preferred: PreferredDouble): number {
  return dart.number === preferred ? 0 : 1;
}

/** Vorbereitungsdarts auf Doppel oder Bull: mit Lieblingsdoppel nur, wenn es nicht anders geht. */
function awkwardSetups(setup: readonly Segment[]): number {
  return setup.filter((s) => s.dart.multiplier === 2 || s.dart.number === BULL).length;
}

interface Candidate {
  readonly darts: readonly Dart[];
  readonly length: number;
  /** Nur mit Lieblingsdoppel: Doppel/Bull unter den Vorbereitungsdarts. */
  readonly awkward: number;
  /** Nur mit Lieblingsdoppel: 1, wenn der Weg nicht auf dem Lieblingsdoppel endet. */
  readonly distance: number;
  readonly cost: number;
  /** Bei gleichen Kosten gewinnt das bevorzugte Enddoppel. */
  readonly finish: number;
}

function isBetter(candidate: Candidate, current: Candidate | undefined): boolean {
  if (current === undefined) return true;
  if (candidate.length !== current.length) return candidate.length < current.length;
  if (candidate.awkward !== current.awkward) return candidate.awkward < current.awkward;
  if (candidate.distance !== current.distance) return candidate.distance < current.distance;
  if (candidate.cost !== current.cost) return candidate.cost < current.cost;
  return candidate.finish < current.finish;
}

function sortSetup(setup: readonly Segment[]): Segment[] {
  return [...setup].sort((a, b) => b.score - a.score || a.setupRank - b.setupRank);
}

function buildTable(
  outMode: OutMode,
  dartsLeft: DartsLeft,
  preferred: PreferredDouble | null,
): readonly (readonly Dart[] | undefined)[] {
  const best: (Candidate | undefined)[] = new Array<Candidate | undefined>(MAX_SCORE + 1);

  const consider = (setup: readonly Segment[], finisher: Segment, total: number): void => {
    if (total > MAX_SCORE || !isValidFinish(finisher.dart, outMode)) return;
    const ordered = sortSetup(setup);
    const finish = finishRank(finisher.dart);
    const cost = finish * FINISH_WEIGHT + ordered.reduce((sum, s) => sum + s.setupRank, 0);
    const candidate: Candidate = {
      darts: [...ordered.map((s) => s.dart), finisher.dart],
      length: ordered.length + 1,
      awkward: preferred === null ? 0 : awkwardSetups(ordered),
      distance: preferred === null ? 0 : missesPreferred(finisher.dart, preferred),
      cost,
      finish,
    };
    if (isBetter(candidate, best[total])) best[total] = candidate;
  };

  const extend = (setup: readonly Segment[], setupTotal: number): void => {
    for (const finisher of SEGMENTS) {
      consider(setup, finisher, setupTotal + finisher.score);
    }
    if (setup.length + 1 >= dartsLeft) return;
    for (const next of SEGMENTS) {
      extend([...setup, next], setupTotal + next.score);
    }
  };
  extend([], 0);

  return best.map((c) => c?.darts);
}

const tableCache = new Map<string, readonly (readonly Dart[] | undefined)[]>();

function tableFor(
  outMode: OutMode,
  dartsLeft: DartsLeft,
  preferred: PreferredDouble | null,
): readonly (readonly Dart[] | undefined)[] {
  const key = `${outMode}:${String(dartsLeft)}:${String(preferred)}`;
  let table = tableCache.get(key);
  if (table === undefined) {
    table = buildTable(outMode, dartsLeft, preferred);
    tableCache.set(key, table);
  }
  return table;
}

/**
 * Schlägt den kürzesten Weg zum Finish vor (null, wenn keiner existiert).
 * Bei gleicher Länge gewinnen die bevorzugten Enddoppel und Setup-Darts.
 *
 * Mit Lieblingsdoppel (nur Double-Out) gilt bei gleicher Dartzahl der Reihe nach:
 * 1. möglichst wenige Doppel/Bull als Vorbereitungsdarts,
 * 2. der Weg endet auf dem Lieblingsdoppel, wenn das geht,
 * 3. sonst die übliche Bewertung wie ohne Lieblingsdoppel (Standarddoppel D20, D16, D8 …).
 * Die Dartzahl ändert sich nie: Ein kürzerer Weg geht immer vor.
 */
export function suggestCheckout(
  remaining: number,
  dartsLeft: DartsLeft,
  outMode: OutMode,
  preferredDouble: PreferredDouble | null = null,
): Dart[] | null {
  if (preferredDouble !== null && !isPreferredDouble(preferredDouble)) {
    throw new RangeError(`Ungültiges Lieblingsdoppel: ${String(preferredDouble)}`);
  }
  if (!Number.isInteger(remaining) || remaining < 1 || remaining > MAX_SCORE) return null;
  const preferred = outMode === 'double' ? preferredDouble : null;
  const path = tableFor(outMode, dartsLeft, preferred)[remaining];
  return path === undefined ? null : path.map((d) => ({ ...d }));
}

const DART_COUNTS: readonly DartsLeft[] = [1, 2, 3];

/** Kleinste Dartzahl (1–3), mit der `remaining` beendbar ist; `null`, wenn es in einer Aufnahme keinen Weg gibt. */
export function minCheckoutDarts(remaining: number, outMode: OutMode): DartsLeft | null {
  return DART_COUNTS.find((n) => suggestCheckout(remaining, n, outMode) !== null) ?? null;
}
