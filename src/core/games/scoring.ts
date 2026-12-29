import { dartScore, isTriple, type Dart } from '../dart';
import { DARTS_PER_VISIT, latestVisit } from './visits';

export const SCORING_TARGETS = [20, 19, 18] as const;
export const SCORING_VISITS = [5, 10, 20] as const;

export interface ScoringConfig {
  readonly type: 'scoring';
  /** Es wird auf das Triple dieser Zahl geworfen. */
  readonly target: (typeof SCORING_TARGETS)[number];
  readonly visits: (typeof SCORING_VISITS)[number];
}

export interface ScoringState {
  type: 'scoring';
  /** Summe aller geworfenen Punkte, auch neben dem Ziel. */
  points: number;
  dartsThrown: number;
  /** 1-basierte Nummer der laufenden Aufnahme. */
  visit: number;
  /** Punkte pro drei Darts; `null` vor dem ersten Dart. */
  average: number | null;
  /** Höchste vollständige Aufnahme. */
  bestVisit: number | null;
  tripleHits: number;
  tripleRate: number | null;
  currentVisit: Dart[];
  over: boolean;
}

function sum(darts: readonly Dart[]): number {
  return darts.reduce((total, dart) => total + dartScore(dart), 0);
}

function bestVisit(darts: readonly Dart[]): number | null {
  let best: number | null = null;
  for (let end = DARTS_PER_VISIT; end <= darts.length; end += DARTS_PER_VISIT) {
    best = Math.max(best ?? 0, sum(darts.slice(end - DARTS_PER_VISIT, end)));
  }
  return best;
}

export function scoringState(config: ScoringConfig, darts: readonly Dart[]): ScoringState {
  const points = sum(darts);
  const thrown = darts.length;
  const tripleHits = darts.filter((d) => isTriple(d) && d.kind === 'hit' && d.number === config.target).length;
  return {
    type: 'scoring',
    points,
    dartsThrown: thrown,
    visit: Math.min(config.visits, Math.floor(thrown / DARTS_PER_VISIT) + 1),
    average: thrown === 0 ? null : (points / thrown) * DARTS_PER_VISIT,
    bestVisit: bestVisit(darts),
    tripleHits,
    tripleRate: thrown === 0 ? null : tripleHits / thrown,
    currentVisit: latestVisit(darts),
    over: thrown >= config.visits * DARTS_PER_VISIT,
  };
}
