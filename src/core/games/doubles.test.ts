import { describe, expect, it } from 'vitest';
import { seededRng } from '../rng';
import { DOUBLES_IN_ORDER, doublesState, shuffledDoubles, type DoublesConfig } from './doubles';
import { ds } from './testDarts';

const CONFIG: DoublesConfig = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER };

describe('Doppel-Training', () => {
  it('geht D1 bis D20 und Bull durch', () => {
    expect(DOUBLES_IN_ORDER).toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), 25]);
  });

  it('beginnt beim ersten Doppel', () => {
    expect(doublesState(CONFIG, [])).toMatchObject({
      type: 'doubles',
      target: 1,
      position: 1,
      dartsAtTarget: 0,
      hits: 0,
      dartsThrown: 0,
      currentVisit: [],
      over: false,
    });
  });

  it('wechselt nach der festen Dartzahl, egal ob getroffen', () => {
    expect(doublesState(CONFIG, ds('D1 D1'))).toMatchObject({ target: 1, dartsAtTarget: 2, hits: 2 });
    expect(doublesState(CONFIG, ds('0 0 0'))).toMatchObject({ target: 2, position: 2, dartsAtTarget: 0, hits: 0 });
    expect(doublesState({ ...CONFIG, dartsPerDouble: 6 }, ds('0 0 0'))).toMatchObject({ target: 1, dartsAtTarget: 3 });
  });

  it('nur das Doppel des Ziels ist ein Treffer', () => {
    expect(doublesState(CONFIG, ds('S1 D2 T1 D2 D1 S2')).hits).toBe(1);
  });

  it('folgt der gespeicherten Reihenfolge', () => {
    const sequence = [25, ...DOUBLES_IN_ORDER.slice(0, 20)];
    expect(doublesState({ ...CONFIG, order: 'random', sequence }, ds('BULL 25 0 D1'))).toMatchObject({ target: 1, hits: 2 });
  });

  it('zählt Treffer und Darts je Doppel, immer von D1 bis Bull sortiert', () => {
    const sequence = [25, ...DOUBLES_IN_ORDER.slice(0, 20)];
    const { perDouble } = doublesState({ ...CONFIG, order: 'random', sequence }, ds('BULL 0 0 D1'));
    expect(perDouble).toHaveLength(21);
    expect(perDouble[0]).toEqual({ number: 1, hits: 1, darts: 1 });
    expect(perDouble[1]).toEqual({ number: 2, hits: 0, darts: 0 });
    expect(perDouble[20]).toEqual({ number: 25, hits: 1, darts: 3 });
  });

  it('endet nach dem letzten Dart auf das letzte Doppel', () => {
    const misses = ds(Array.from({ length: 63 }, () => '0').join(' '));
    expect(doublesState(CONFIG, misses.slice(1))).toMatchObject({ over: false, target: 25 });
    expect(doublesState(CONFIG, misses)).toMatchObject({ over: true, target: null, position: 21, dartsAtTarget: 3 });
  });
});

describe('shuffledDoubles', () => {
  it('enthält jedes Doppel genau einmal, in anderer Reihenfolge je nach Zufall', () => {
    const a = shuffledDoubles(seededRng(1));
    const b = shuffledDoubles(seededRng(2));
    expect([...a].sort((x, y) => x - y)).toEqual(DOUBLES_IN_ORDER);
    expect(a).not.toEqual(DOUBLES_IN_ORDER);
    expect(a).not.toEqual(b);
    expect(shuffledDoubles(seededRng(1))).toEqual(a);
  });
});
