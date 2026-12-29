import { describe, expect, it } from 'vitest';
import { bestResult, compareToRecord, sameConfig, trainingResult } from './record';
import { aroundTheClockState } from './aroundTheClock';
import { cricketState } from './cricket';
import { scoringState } from './scoring';
import { ds } from './testDarts';

const ALL = Array.from({ length: 20 }, (_, i) => `S${String(i + 1)}`).join(' ');

describe('trainingResult', () => {
  it('Around the Clock: Anzahl der Darts, erst wenn fertig', () => {
    const config = { type: 'aroundTheClock', field: 'any' } as const;
    expect(trainingResult(aroundTheClockState(config, ds('S1')))).toBeNull();
    expect(trainingResult(aroundTheClockState(config, ds(`0 ${ALL}`)))).toBe(21);
  });

  it('Punkte-Training: Punkte, erst wenn fertig', () => {
    const config = { type: 'scoring', target: 20, visits: 5 } as const;
    const darts = ds(Array.from({ length: 15 }, () => 'S20').join(' '));
    expect(trainingResult(scoringState(config, darts.slice(1)))).toBeNull();
    expect(trainingResult(scoringState(config, darts))).toBe(300);
  });

  it('Cricket hat keinen Rekord', () => {
    expect(trainingResult(cricketState(2, []))).toBeNull();
  });
});

describe('bestResult', () => {
  it('wenigste Darts bei Around the Clock, meiste Punkte im Punkte-Training', () => {
    expect(bestResult('aroundTheClock', [40, 32, 51])).toBe(32);
    expect(bestResult('scoring', [400, 620, 510])).toBe(620);
  });

  it('ohne Ergebnisse null', () => {
    expect(bestResult('scoring', [])).toBeNull();
  });
});

describe('compareToRecord', () => {
  it.each([
    ['aroundTheClock', 30, 32, 'better'],
    ['aroundTheClock', 34, 32, 'worse'],
    ['scoring', 600, 500, 'better'],
    ['scoring', 400, 500, 'worse'],
    ['scoring', 500, 500, 'equal'],
    ['scoring', 500, null, 'first'],
  ] as const)('%s: %d gegen Rekord %s ist %s', (type, result, record, expected) => {
    expect(compareToRecord(type, result, record)).toBe(expected);
  });
});

describe('sameConfig', () => {
  const clock = { type: 'aroundTheClock', field: 'any' } as const;
  const scoring = { type: 'scoring', target: 20, visits: 10 } as const;

  it('vergleicht alle Regeln, die ein Ergebnis vergleichbar machen', () => {
    expect(sameConfig(clock, { ...clock })).toBe(true);
    expect(sameConfig(clock, { ...clock, field: 'double' })).toBe(false);
    expect(sameConfig(scoring, { ...scoring })).toBe(true);
    expect(sameConfig(scoring, { ...scoring, target: 19 })).toBe(false);
    expect(sameConfig(scoring, { ...scoring, visits: 5 })).toBe(false);
    expect(sameConfig(clock, scoring)).toBe(false);
    expect(sameConfig(scoring, clock)).toBe(false);
    expect(sameConfig({ type: 'cricket' }, { type: 'cricket' })).toBe(true);
    expect(sameConfig({ type: 'cricket' }, clock)).toBe(false);
  });
});
