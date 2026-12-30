import { describe, expect, it } from 'vitest';
import { MISS } from '../dart';
import { ds } from '../games/testDarts';
import type { Game } from '../games/game';
import type { X01Config, X01Event, X01Match } from '../x01/match';
import { gameThrows, hitStats, mergeThrows, x01Throws } from './hits';

const X01: X01Config = { startScore: 501, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 };

function match(playerCount: number, events: X01Event[], config = X01): X01Match {
  return { config, playerCount, events };
}

function thrown(labels: string): X01Event[] {
  return ds(labels).map((dart) => ({ type: 'dart', dart }));
}

describe('x01Throws', () => {
  it('ordnet die Darts den Spielern zu, auch die laufende Aufnahme', () => {
    expect(x01Throws(match(2, thrown('T20 S20 0 S5 S1 S12 D16')))).toEqual([
      { darts: ds('T20 S20 0 D16'), unrecorded: 0 },
      { darts: ds('S5 S1 S12'), unrecorded: 0 },
    ]);
  });

  it('zählt Darts aus Summeneingaben als nicht erfasst', () => {
    const total: X01Event = { type: 'visitTotal', total: 60, dartsThrown: 3, dartsAtDouble: 0 };
    expect(x01Throws(match(1, [total, ...thrown('S20')]))).toEqual([{ darts: ds('S20'), unrecorded: 3 }]);
  });

  it('nimmt auch überworfene Aufnahmen mit: Getroffen ist getroffen', () => {
    const visits = thrown('T20 T20 T20 T20 T20 T20 T20 T20');
    expect(x01Throws(match(1, visits))[0]?.darts).toHaveLength(8);
    expect(x01Throws(match(1, [...visits, ...thrown('T20 S1')]))[0]?.darts).toHaveLength(10);
  });
});

describe('gameThrows', () => {
  it('gibt beim Training alle Darts dem einen Spieler', () => {
    const game: Game = { config: { type: 'scoring', target: 20, visits: 5 }, playerCount: 1, darts: ds('T20 0 S5 S1') };
    expect(gameThrows(game)).toEqual([{ darts: ds('T20 0 S5 S1'), unrecorded: 0 }]);
  });

  it('verteilt die Darts beim Cricket aufnahmeweise', () => {
    const game: Game = { config: { type: 'cricket' }, playerCount: 2, darts: ds('S20 S20 S20 S19 S19 0 T18') };
    expect(gameThrows(game).map((t) => t.darts)).toEqual([ds('S20 S20 S20 T18'), ds('S19 S19 0')]);
  });
});

describe('mergeThrows', () => {
  it('fasst mehrere Spiele zusammen', () => {
    expect(
      mergeThrows([
        { darts: ds('S1'), unrecorded: 3 },
        { darts: ds('T20 0'), unrecorded: 6 },
      ]),
    ).toEqual({ darts: ds('S1 T20 0'), unrecorded: 9 });
    expect(mergeThrows([])).toEqual({ darts: [], unrecorded: 0 });
  });
});

describe('hitStats', () => {
  it('zählt Treffer je Zahl und Feld, häufigste zuerst', () => {
    const stats = hitStats({ darts: [...ds('S5 T20 T20 S20 D16 BULL 25 25'), MISS, MISS], unrecorded: 3 });
    expect(stats).toEqual({
      darts: 10,
      misses: 2,
      unrecorded: 3,
      highest: 2,
      numbers: [
        { number: 25, single: 2, double: 1, triple: 0, total: 3 },
        { number: 20, single: 1, double: 0, triple: 2, total: 3 },
        { number: 16, single: 0, double: 1, triple: 0, total: 1 },
        { number: 5, single: 1, double: 0, triple: 0, total: 1 },
      ],
    });
  });

  it('kommt ohne Darts aus', () => {
    expect(hitStats({ darts: [], unrecorded: 0 })).toEqual({
      darts: 0,
      misses: 0,
      unrecorded: 0,
      highest: 0,
      numbers: [],
    });
  });
});
