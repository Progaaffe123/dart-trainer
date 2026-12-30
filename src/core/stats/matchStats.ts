import type { X01Config } from '../x01/config';
import type { VisitRecord, X01State } from '../x01/match';

export interface PlayerMatchStats {
  dartsThrown: number;
  pointsScored: number;
  /** Punkte / Darts × 3; 0 ohne Darts. Ungerundet. */
  threeDartAverage: number;
  /** Average der ersten (bis zu) 3 Aufnahmen jedes Legs; `null` ohne Aufnahmen. */
  first9Average: number | null;
  /** Ø nur über Aufnahmen, die mit mehr als 100 Rest beginnen („Ø bis 100“); `null` ohne solche. Ungerundet. */
  scoringAverage: number | null;
  /** Höchster „Ø bis 100“ eines einzelnen Legs; `null` ohne solche Aufnahmen. */
  bestLegScoringAverage: number | null;
  checkoutAttempts: number;
  checkoutHits: number;
  /** Treffer / Versuche; `null` ohne Versuche. */
  checkoutRate: number | null;
  /** Meiste Punkte einer Aufnahme; überworfene zählen 0. `null` ohne Aufnahmen. */
  highestVisit: number | null;
  highestFinish: number | null;
  bestLegDarts: number | null;
  legsWon: number;
  /** Exklusive Bänder auf `scored`: 60–99, 100–139, 140–179, 180. */
  count60plus: number;
  count100plus: number;
  count140plus: number;
  count180: number;
}

const DARTS_PER_VISIT = 3;
const FIRST_NINE_VISITS = 3;
const BAND_60 = 60;
const BAND_100 = 100;
const BAND_140 = 140;
const BAND_180 = 180;
/** Ab diesem Rest beginnt das Auschecken; solche Aufnahmen zählen nicht zum Scoring. */
const SCORING_LIMIT = 100;

function key(set: number, leg: number): string {
  return `${String(set)}:${String(leg)}`;
}

function legKey(v: VisitRecord): string {
  return key(v.set, v.leg);
}

function average(points: number, darts: number): number {
  return (points / darts) * DARTS_PER_VISIT;
}

function sum(visits: readonly VisitRecord[], pick: (v: VisitRecord) => number): number {
  return visits.reduce((acc, v) => acc + pick(v), 0);
}

function first9(visits: readonly VisitRecord[]): number | null {
  if (visits.length === 0) {
    return null;
  }
  const seen = new Map<string, number>();
  const counted: VisitRecord[] = [];
  for (const v of visits) {
    const leg = legKey(v);
    const n = seen.get(leg) ?? 0;
    seen.set(leg, n + 1);
    if (n < FIRST_NINE_VISITS) {
      counted.push(v);
    }
  }
  return average(
    sum(counted, (v) => v.scored),
    sum(counted, (v) => v.dartsThrown),
  );
}

function scoringAverage(visits: readonly VisitRecord[]): number | null {
  const scoring = visits.filter((v) => v.remainingBefore > SCORING_LIMIT);
  if (scoring.length === 0) {
    return null;
  }
  return average(
    sum(scoring, (v) => v.scored),
    sum(scoring, (v) => v.dartsThrown),
  );
}

/** „Ø bis 100“ nur aus einem Leg: Er beginnt in jedem Leg neu. `null` ohne Aufnahme über 100 Rest. */
export function legScoringAverage(state: X01State, player: number, set: number, leg: number): number | null {
  return scoringAverage(state.visits.filter((v) => v.playerIndex === player && v.set === set && v.leg === leg));
}

function bestLegScoringAverage(visits: readonly VisitRecord[]): number | null {
  const perLeg = [...new Set(visits.map(legKey))]
    .map((leg) => scoringAverage(visits.filter((v) => legKey(v) === leg)))
    .filter((average) => average !== null);
  return perLeg.length === 0 ? null : Math.max(...perLeg);
}

function bestLegDarts(visits: readonly VisitRecord[], state: X01State, player: number): number | null {
  const perLeg = new Map<string, number>();
  for (const v of visits) {
    perLeg.set(legKey(v), (perLeg.get(legKey(v)) ?? 0) + v.dartsThrown);
  }
  const won = state.legWinners
    .filter((w) => w.playerIndex === player)
    .map((w) => perLeg.get(key(w.set, w.leg)) ?? 0);
  return won.length === 0 ? null : Math.min(...won);
}

function playerStats(state: X01State, player: number): PlayerMatchStats {
  const visits = state.visits.filter((v) => v.playerIndex === player);
  const checkouts = visits.filter((v) => v.checkout);
  const dartsThrown = sum(visits, (v) => v.dartsThrown);
  const pointsScored = sum(visits, (v) => v.scored);
  const checkoutAttempts = sum(visits, (v) => v.dartsAtDouble);
  const checkoutHits = checkouts.length;
  const countIn = (min: number, max: number): number => visits.filter((v) => v.scored >= min && v.scored < max).length;
  return {
    dartsThrown,
    pointsScored,
    threeDartAverage: dartsThrown === 0 ? 0 : average(pointsScored, dartsThrown),
    first9Average: first9(visits),
    scoringAverage: scoringAverage(visits),
    bestLegScoringAverage: bestLegScoringAverage(visits),
    checkoutAttempts,
    checkoutHits,
    checkoutRate: checkoutAttempts === 0 ? null : checkoutHits / checkoutAttempts,
    highestVisit: visits.length === 0 ? null : Math.max(...visits.map((v) => v.scored)),
    highestFinish: checkouts.length === 0 ? null : Math.max(...checkouts.map((v) => v.remainingBefore)),
    bestLegDarts: bestLegDarts(visits, state, player),
    legsWon: state.legWinners.filter((w) => w.playerIndex === player).length,
    count60plus: countIn(BAND_60, BAND_100),
    count100plus: countIn(BAND_100, BAND_140),
    count140plus: countIn(BAND_140, BAND_180),
    count180: visits.filter((v) => v.scored === BAND_180).length,
  };
}

/**
 * Statistik je Spieler aus den abgeschlossenen Aufnahmen. Die laufende Aufnahme zählt nicht.
 * Die Config ist Teil der Signatur für spätere Modi; die Engine hat `dartsAtDouble` bereits modusgerecht gesetzt.
 */
export const computeMatchStats: (state: X01State, config: X01Config) => PlayerMatchStats[] = (state) =>
  state.remaining.map((_, player) => playerStats(state, player));
