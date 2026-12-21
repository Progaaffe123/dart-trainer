import { dartScore, type Dart, type Multiplier } from './dart';
import type { OutMode } from './x01/config';

type DartsLeft = 1 | 2 | 3;

const BULL = 25;
const MAX_SCORE = 180;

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
/** Setup-Rang der Singles liegt hinter allen Triples (T20..T1 = 0..19, S20..S1 = 20..39). */
const SINGLE_BASE = 20;

function setupRank(number: number, multiplier: Multiplier): number {
  const byNumber = 20 - number;
  if (number === BULL) {
    return SINGLE_BASE + 20 + (multiplier === 2 ? BULL_SETUP_PENALTY : SINGLE_BULL_SETUP_PENALTY);
  }
  if (multiplier === 3) return byNumber;
  if (multiplier === 1) return SINGLE_BASE + byNumber;
  return SINGLE_BASE + byNumber + DOUBLE_SETUP_PENALTY;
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

interface Candidate {
  readonly darts: readonly Dart[];
  readonly length: number;
  readonly cost: number;
  /** Bei gleichen Kosten gewinnt das bevorzugte Enddoppel. */
  readonly finish: number;
}

function isBetter(candidate: Candidate, current: Candidate | undefined): boolean {
  if (current === undefined) return true;
  if (candidate.length !== current.length) return candidate.length < current.length;
  if (candidate.cost !== current.cost) return candidate.cost < current.cost;
  return candidate.finish < current.finish;
}

function sortSetup(setup: readonly Segment[]): Segment[] {
  return [...setup].sort((a, b) => b.score - a.score || a.setupRank - b.setupRank);
}

function buildTable(outMode: OutMode, dartsLeft: DartsLeft): readonly (readonly Dart[] | undefined)[] {
  const best: (Candidate | undefined)[] = new Array<Candidate | undefined>(MAX_SCORE + 1);

  const consider = (setup: readonly Segment[], finisher: Segment, total: number): void => {
    if (total > MAX_SCORE || !isValidFinish(finisher.dart, outMode)) return;
    const ordered = sortSetup(setup);
    const finish = finishRank(finisher.dart);
    const cost = finish * FINISH_WEIGHT + ordered.reduce((sum, s) => sum + s.setupRank, 0);
    const candidate: Candidate = {
      darts: [...ordered.map((s) => s.dart), finisher.dart],
      length: ordered.length + 1,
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

function tableFor(outMode: OutMode, dartsLeft: DartsLeft): readonly (readonly Dart[] | undefined)[] {
  const key = `${outMode}:${String(dartsLeft)}`;
  let table = tableCache.get(key);
  if (table === undefined) {
    table = buildTable(outMode, dartsLeft);
    tableCache.set(key, table);
  }
  return table;
}

/**
 * Schlägt den kürzesten Weg zum Finish vor (null, wenn keiner existiert).
 * Bei gleicher Länge gewinnen die bevorzugten Enddoppel und Setup-Darts.
 */
export function suggestCheckout(
  remaining: number,
  dartsLeft: DartsLeft,
  outMode: OutMode,
): Dart[] | null {
  if (!Number.isInteger(remaining) || remaining < 1 || remaining > MAX_SCORE) return null;
  const path = tableFor(outMode, dartsLeft)[remaining];
  return path === undefined ? null : path.map((d) => ({ ...d }));
}

const DART_COUNTS: readonly DartsLeft[] = [1, 2, 3];

/** Kleinste Dartzahl (1–3), mit der `remaining` beendbar ist; `null`, wenn es in einer Aufnahme keinen Weg gibt. */
export function minCheckoutDarts(remaining: number, outMode: OutMode): DartsLeft | null {
  return DART_COUNTS.find((n) => suggestCheckout(remaining, n, outMode) !== null) ?? null;
}
