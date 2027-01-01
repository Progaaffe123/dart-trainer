import { describe, expect, it } from 'vitest';
import { DOUBLES_IN_ORDER } from '../games/doubles';
import type { Game, GameConfig } from '../games/game';
import { ds } from '../games/testDarts';
import type { OutMode, X01Event, X01Match } from '../x01/match';
import { gameDoubleTallies, mergeTallies, x01DoubleTallies } from './doubles';

function match(labels: string, outMode: OutMode = 'double', playerCount = 1): X01Match {
  return {
    config: { startScore: 301, inMode: 'straight', outMode, legsToWinSet: 1, setsToWinMatch: 1 },
    playerCount,
    events: ds(labels).map((dart) => ({ type: 'dart', dart })),
  };
}

function game(config: GameConfig, labels: string): Game {
  return { config, playerCount: 1, darts: ds(labels) };
}

describe('x01DoubleTallies', () => {
  it('zählt jeden Dart bei ausmachbarem Rest als Versuch auf das passende Doppel', () => {
    // 301 - 180 = 121, dann 60 und 21: Rest 40. S20: Rest 20. Daneben. D10.
    expect(x01DoubleTallies(match('T20 T20 T20 T20 S20 S1 S20 0 D10'), 0)).toEqual([
      { number: 10, hits: 1, darts: 2 },
      { number: 20, hits: 0, darts: 1 },
    ]);
  });

  it('zählt Rest 50 als Versuch auf Bull', () => {
    // 121 - 60 - 11 = 50
    expect(x01DoubleTallies(match('T20 T20 T20 T20 S11 BULL'), 0)).toEqual([{ number: 25, hits: 1, darts: 1 }]);
  });

  it('zählt einen überworfenen Dart als Versuch und beginnt danach beim alten Rest', () => {
    // Rest 40: S20, dann überworfen mit T20 (Rest 20). Nächste Aufnahme wieder ab 40.
    expect(x01DoubleTallies(match('T20 T20 T20 T20 S20 S1 S20 T20 D20'), 0)).toEqual([
      { number: 10, hits: 0, darts: 1 },
      { number: 20, hits: 1, darts: 2 },
    ]);
  });

  it('zählt vor dem Double-In keine Versuche', () => {
    const doubleIn = match('T20 T20 T20 S20 D20 T20');
    const config = { ...doubleIn.config, inMode: 'double' as const };
    expect(x01DoubleTallies({ ...doubleIn, config }, 0)).toEqual([]);
  });

  it('trennt die Spieler', () => {
    const both = match('T20 T20 T20 T20 T20 T20 T20 S20 S1 T20 S20 S1 D20', 'double', 2);
    expect(x01DoubleTallies(both, 0)).toEqual([{ number: 20, hits: 1, darts: 1 }]);
    expect(x01DoubleTallies(both, 1)).toEqual([]);
  });

  it('lässt Summeneingaben und andere Out-Regeln aus: Dort ist das Ziel nicht bekannt', () => {
    const labels = 'T20 T20 T20 T20 S20 S1 D20';
    expect(x01DoubleTallies(match(labels, 'single'), 0)).toEqual([]);
    expect(x01DoubleTallies(match(labels, 'master'), 0)).toEqual([]);
    const total: X01Event = { type: 'visitTotal', total: 40, dartsThrown: 1, dartsAtDouble: 1 };
    const opening = match('T20 T20 T20 T20 S20 S1');
    expect(x01DoubleTallies({ ...opening, events: [...opening.events, total] }, 0)).toEqual([]);
  });
});

describe('gameDoubleTallies', () => {
  it('nimmt beim Doppel-Training die geworfenen Doppel', () => {
    const config: GameConfig = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER };
    expect(gameDoubleTallies(game(config, 'D1 0 D1 0'))).toEqual([
      { number: 1, hits: 2, darts: 3 },
      { number: 2, hits: 0, darts: 1 },
    ]);
  });

  it('nimmt beim Check-in-Training das geübte Doppel', () => {
    const config: GameConfig = { type: 'checkIn', target: 16, attempts: 10 };
    expect(gameDoubleTallies(game(config, '0 D16 0 0'))).toEqual([{ number: 16, hits: 1, darts: 4 }]);
    expect(gameDoubleTallies(game(config, ''))).toEqual([]);
  });

  it('nimmt bei Around the Clock nur die Variante mit Doubles', () => {
    expect(gameDoubleTallies(game({ type: 'aroundTheClock', field: 'double' }, '0 D1 D2 0'))).toEqual([
      { number: 1, hits: 1, darts: 2 },
      { number: 2, hits: 1, darts: 1 },
      { number: 3, hits: 0, darts: 1 },
    ]);
    expect(gameDoubleTallies(game({ type: 'aroundTheClock', field: 'any' }, 'S1'))).toEqual([]);
  });

  it("nimmt bei Bob's 27 alle geworfenen Doppel", () => {
    expect(gameDoubleTallies(game({ type: 'bobs27' }, 'D1 0 0 0'))).toEqual([
      { number: 1, hits: 1, darts: 3 },
      { number: 2, hits: 0, darts: 1 },
    ]);
  });

  it('nimmt bei der 121er-Leiter wie bei X01 jeden Dart bei ausmachbarem Rest, auch in der laufenden Aufnahme', () => {
    // 121 - 81 = 40: daneben, S20, D10. Danach 122: kein Versuch.
    expect(gameDoubleTallies(game({ type: 'ladder', rounds: 5 }, 'T20 S1 S20 0 S20 D10 T20'))).toEqual([
      { number: 10, hits: 1, darts: 1 },
      { number: 20, hits: 0, darts: 2 },
    ]);
  });

  it('kennt bei Punkte-Training und Cricket keine Doppel-Versuche', () => {
    expect(gameDoubleTallies(game({ type: 'scoring', target: 20, visits: 5 }, 'D20'))).toEqual([]);
    expect(gameDoubleTallies(game({ type: 'cricket' }, 'D20'))).toEqual([]);
  });
});

describe('mergeTallies', () => {
  it('zählt je Doppel zusammen, von D1 bis Bull', () => {
    expect(
      mergeTallies([
        { number: 25, hits: 1, darts: 2 },
        { number: 16, hits: 0, darts: 3 },
        { number: 16, hits: 2, darts: 3 },
      ]),
    ).toEqual([
      { number: 16, hits: 2, darts: 6 },
      { number: 25, hits: 1, darts: 2 },
    ]);
  });
});
