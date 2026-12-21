import { dartScore, type Dart, type Multiplier } from './dart';
import type { OutMode } from './x01/config';

type DartsLeft = 1 | 2 | 3;

const BULL = 25;
const MAX_SCORE = 180;

/** Bevorzugte Enddoppel in dieser Reihenfolge; Rest nach absteigender Nummer. */
const PREFERRED_DOUBLES: readonly number[] = [20, 16, 8, 10, 12, 18, 4, 2, 1, BULL];

interface Segment {
  readonly dart: Dart;
  readonly score: number;
  /** Rang als Setup-Dart (kleiner = bevorzugt). */
  readonly setupRank: number;
}

function hit(number: number, multiplier: Multiplier): Dart {
  return { kind: 'hit', number, multiplier };
}

function setupRank(number: number, multiplier: Multiplier): number {
  if (number === BULL) {
    return multiplier === 2 ? 100 : 40;
  }
  const byNumber = 20 - number;
  if (multiplier === 3) return byNumber;
  if (multiplier === 1) return 20 + byNumber;
  return 41 + byNumber;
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

function isValidFinish(dart: Dart, outMode: OutMode): boolean {
  if (dart.kind !== 'hit') return false;
  if (outMode === 'single') return true;
  if (outMode === 'master') return dart.multiplier !== 1;
  return dart.multiplier === 2;
}

/** Rang des letzten Darts (kleiner = bevorzugt). */
function finishRank(dart: Dart): number {
  if (dart.kind !== 'hit') return Number.MAX_SAFE_INTEGER;
  if (dart.multiplier === 2) {
    const preferred = PREFERRED_DOUBLES.indexOf(dart.number);
    return preferred >= 0 ? preferred : PREFERRED_DOUBLES.length + (20 - dart.number);
  }
  const score = dartScore(dart);
  return 100 + (60 - score) * 2 + (dart.multiplier === 1 ? 0 : 1);
}

interface Candidate {
  readonly darts: readonly Dart[];
  readonly length: number;
  readonly cost: number;
}

function isBetter(candidate: Candidate, current: Candidate | undefined): boolean {
  if (current === undefined) return true;
  if (candidate.length !== current.length) return candidate.length < current.length;
  return candidate.cost < current.cost;
}

function sortSetup(setup: readonly Segment[]): Segment[] {
  return [...setup].sort((a, b) => b.score - a.score || a.setupRank - b.setupRank);
}

function buildTable(outMode: OutMode, dartsLeft: DartsLeft): readonly (readonly Dart[] | undefined)[] {
  const best: (Candidate | undefined)[] = new Array<Candidate | undefined>(MAX_SCORE + 1);

  const consider = (setup: readonly Segment[], finisher: Segment, total: number): void => {
    if (total > MAX_SCORE || !isValidFinish(finisher.dart, outMode)) return;
    const ordered = sortSetup(setup);
    const cost =
      finishRank(finisher.dart) * 1000 + ordered.reduce((sum, s) => sum + s.setupRank, 0);
    const candidate: Candidate = {
      darts: [...ordered.map((s) => s.dart), finisher.dart],
      length: ordered.length + 1,
      cost,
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
