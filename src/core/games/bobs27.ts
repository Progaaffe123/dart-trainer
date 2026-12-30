import { dartScore, type Dart } from '../dart';
import { DOUBLES_IN_ORDER, doubleOf, isDoubleOf, type DoubleTally } from './doubles';
import { DARTS_PER_VISIT, latestVisit } from './visits';

const START_POINTS = 27;

/** Doppel unter Druck: drei Darts je Doppel, Treffer bringen Punkte, drei Fehlwürfe kosten welche. */
export interface Bobs27Config {
  readonly type: 'bobs27';
}

export interface Bobs27State {
  type: 'bobs27';
  /** Aktueller Stand; nach dem Ausscheiden negativ. */
  points: number;
  /** Aktuelles Doppel; `null` nach dem Ende. */
  target: number | null;
  /** 1-basierte Nummer des laufenden, am Ende des letzten Doppels. */
  position: number;
  hits: number;
  dartsThrown: number;
  /** Treffer und Darts der bisher geworfenen Doppel. */
  perDouble: DoubleTally[];
  currentVisit: Dart[];
  /** Vor dem Ende unter null gefallen. */
  eliminated: boolean;
  over: boolean;
}

export function bobs27State(darts: readonly Dart[]): Bobs27State {
  const perDouble = DOUBLES_IN_ORDER.map((number, i) => {
    const thrown = darts.slice(i * DARTS_PER_VISIT, (i + 1) * DARTS_PER_VISIT);
    return { number, hits: thrown.filter((d) => isDoubleOf(d, number)).length, darts: thrown.length };
  }).filter((d) => d.darts > 0);
  const points = perDouble.reduce((sum, { number, hits, darts: thrown }) => {
    const value = dartScore(doubleOf(number));
    const missedAll = hits === 0 && thrown === DARTS_PER_VISIT;
    return missedAll ? sum - value : sum + hits * value;
  }, START_POINTS);
  // Abzüge gibt es nur nach dem dritten Dart, und nach dem Ende kommt keiner mehr dazu.
  const eliminated = points < 0;
  const finished = Math.floor(darts.length / DARTS_PER_VISIT);
  const over = eliminated || finished >= DOUBLES_IN_ORDER.length;
  return {
    type: 'bobs27',
    points,
    target: over ? null : (DOUBLES_IN_ORDER[finished] ?? null),
    position: over ? finished : finished + 1,
    hits: perDouble.reduce((sum, d) => sum + d.hits, 0),
    dartsThrown: darts.length,
    perDouble,
    currentVisit: latestVisit(darts),
    eliminated,
    over,
  };
}
