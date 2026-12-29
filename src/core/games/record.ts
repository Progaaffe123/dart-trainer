import type { GameConfig, GameState, TrainingConfig } from './game';

export type TrainingType = TrainingConfig['type'];
export type RecordComparison = 'first' | 'better' | 'equal' | 'worse';

/** Vergleichbares Ergebnis eines beendeten Trainings; `null`, solange es läuft, und bei Cricket. */
export function trainingResult(state: GameState): number | null {
  if (!state.over) return null;
  switch (state.type) {
    case 'aroundTheClock':
      return state.dartsThrown;
    case 'scoring':
      return state.points;
    case 'cricket':
      return null;
  }
}

/** Around the Clock: wenigste Darts. Punkte-Training: meiste Punkte. */
export function bestResult(type: TrainingType, results: readonly number[]): number | null {
  if (results.length === 0) return null;
  return type === 'aroundTheClock' ? Math.min(...results) : Math.max(...results);
}

/** Vergleicht ein Ergebnis mit dem bisherigen Rekord (`null` = noch keiner). */
export function compareToRecord(type: TrainingType, result: number, record: number | null): RecordComparison {
  if (record === null) return 'first';
  if (result === record) return 'equal';
  return bestResult(type, [result, record]) === result ? 'better' : 'worse';
}

/** Sind zwei Ergebnisse vergleichbar, also unter denselben Regeln entstanden? */
export function sameConfig(a: GameConfig, b: GameConfig): boolean {
  switch (a.type) {
    case 'aroundTheClock':
      return b.type === a.type && b.field === a.field;
    case 'scoring':
      return b.type === a.type && b.target === a.target && b.visits === a.visits;
    case 'cricket':
      return b.type === a.type;
  }
}
