import { describe, expect, it } from 'vitest';
import { bestResult, compareToRecord, sameConfig, trainingResult } from './record';
import { aroundTheClockState } from './aroundTheClock';
import { bobs27State } from './bobs27';
import { checkInState } from './checkIn';
import { DOUBLES_IN_ORDER, doublesState } from './doubles';
import { cricketState } from './cricket';
import { ladderState } from './ladder';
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

  it('Doppel-Training: Treffer; Check-in-Training: Check-ins', () => {
    const doubles = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER } as const;
    const sixtyThree = ds(`D1 D1 ${Array.from({ length: 61 }, () => '0').join(' ')}`);
    expect(trainingResult(doublesState(doubles, sixtyThree))).toBe(2);
    expect(trainingResult(doublesState(doubles, sixtyThree.slice(0, 62)))).toBeNull();
    const checkIn = { type: 'checkIn', target: 20, attempts: 10 } as const;
    expect(trainingResult(checkInState(checkIn, ds(Array.from({ length: 10 }, () => 'D20').join(' '))))).toBe(10);
  });

  it("Bob's 27: Punkte; wer ausscheidet, hat 0", () => {
    const misses = ds(Array.from({ length: 15 }, () => '0').join(' '));
    expect(trainingResult(bobs27State(misses.slice(1)))).toBeNull();
    expect(trainingResult(bobs27State(misses))).toBe(0);
    const doubles = [...DOUBLES_IN_ORDER].map((n) => (n === 25 ? 'BULL' : `D${String(n)}`));
    expect(trainingResult(bobs27State(ds(doubles.map((l) => `${l} 0 0`).join(' '))))).toBe(27 + 420 + 50);
  });

  it('121er-Leiter: höchstes Finish, 0 ohne Checkout', () => {
    const config = { type: 'ladder', rounds: 5 } as const;
    const misses = (rounds: number) => Array.from({ length: rounds * 9 }, () => '0').join(' ');
    expect(trainingResult(ladderState(config, ds(misses(4))))).toBeNull();
    expect(trainingResult(ladderState(config, ds(misses(5))))).toBe(0);
    expect(trainingResult(ladderState(config, ds(`T20 T11 D14 T20 T10 D16 ${misses(3)}`)))).toBe(122);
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
    const doubles = { type: 'doubles', order: 'random', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER } as const;
    // Die ausgeloste Reihenfolge ist jedes Mal anders und ändert nichts an der Vergleichbarkeit.
    expect(sameConfig(doubles, { ...doubles, sequence: [...DOUBLES_IN_ORDER].reverse() })).toBe(true);
    expect(sameConfig(doubles, { ...doubles, order: 'sequence' })).toBe(false);
    expect(sameConfig(doubles, { ...doubles, dartsPerDouble: 6 })).toBe(false);
    const checkIn = { type: 'checkIn', target: 20, attempts: 10 } as const;
    expect(sameConfig(checkIn, { ...checkIn })).toBe(true);
    expect(sameConfig(checkIn, { ...checkIn, target: 16 })).toBe(false);
    expect(sameConfig(checkIn, { ...checkIn, attempts: 20 })).toBe(false);
    expect(sameConfig(checkIn, doubles)).toBe(false);
    const ladder = { type: 'ladder', rounds: 10 } as const;
    expect(sameConfig(ladder, { ...ladder })).toBe(true);
    expect(sameConfig(ladder, { ...ladder, rounds: 5 })).toBe(false);
    expect(sameConfig({ type: 'bobs27' }, { type: 'bobs27' })).toBe(true);
    expect(sameConfig({ type: 'bobs27' }, ladder)).toBe(false);
    expect(sameConfig(clock, scoring)).toBe(false);
    expect(sameConfig(scoring, clock)).toBe(false);
    expect(sameConfig({ type: 'cricket' }, { type: 'cricket' })).toBe(true);
    expect(sameConfig({ type: 'cricket' }, clock)).toBe(false);
  });
});
