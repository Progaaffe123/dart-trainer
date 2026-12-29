import { describe, expect, it } from 'vitest';
import { scoringState } from './scoring';
import { ds } from './testDarts';

const CONFIG = { type: 'scoring', target: 20, visits: 5 } as const;

describe('Punkte-Training', () => {
  it('beginnt ohne Punkte in der ersten Aufnahme', () => {
    expect(scoringState(CONFIG, [])).toEqual({
      type: 'scoring',
      points: 0,
      dartsThrown: 0,
      visit: 1,
      average: null,
      bestVisit: null,
      tripleHits: 0,
      tripleRate: null,
      currentVisit: [],
      over: false,
    });
  });

  it('zählt alle geworfenen Punkte, auch neben dem Ziel', () => {
    expect(scoringState(CONFIG, ds('T20 S5 0')).points).toBe(65);
  });

  it('zählt als Treffer nur das Triple der Zielzahl', () => {
    const s = scoringState({ ...CONFIG, target: 19 }, ds('T19 S19 T20 T19'));
    expect(s.tripleHits).toBe(2);
    expect(s.tripleRate).toBe(0.5);
  });

  it('Schnitt pro drei Darts und beste vollständige Aufnahme', () => {
    const s = scoringState(CONFIG, ds('S20 S20 S20 T20 S20 S20 T20'));
    expect(s.average).toBeCloseTo((220 / 7) * 3);
    expect(s.bestVisit).toBe(100);
  });

  it('nach drei Darts beginnt die nächste Aufnahme, die letzte bleibt sichtbar', () => {
    const s = scoringState(CONFIG, ds('S20 S20 S20'));
    expect(s.visit).toBe(2);
    expect(s.currentVisit).toEqual(ds('S20 S20 S20'));
  });

  it('endet nach der letzten Aufnahme', () => {
    const fifteen = ds(Array.from({ length: 15 }, () => 'S20').join(' '));
    expect(scoringState(CONFIG, fifteen.slice(1)).over).toBe(false);
    expect(scoringState(CONFIG, fifteen)).toMatchObject({ over: true, points: 300, visit: 5 });
  });
});
