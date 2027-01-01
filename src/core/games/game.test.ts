import { describe, expect, it } from 'vitest';
import { MISS } from '../dart';
import { DOUBLES_IN_ORDER } from './doubles';
import { addGameDart, attemptTarget, gameState, newGame, replayGame, type Game, type GameConfig } from './game';
import { d, ds } from './testDarts';

const CLOCK: GameConfig = { type: 'aroundTheClock', field: 'any' };
const SCORING: GameConfig = { type: 'scoring', target: 20, visits: 5 };
const CRICKET: GameConfig = { type: 'cricket' };
const DOUBLES: GameConfig = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER };
const CHECK_IN: GameConfig = { type: 'checkIn', target: 16, attempts: 10 };
const BOBS27: GameConfig = { type: 'bobs27' };
const LADDER: GameConfig = { type: 'ladder', rounds: 10 };

function game(config: GameConfig, players: number, darts = ''): Game {
  const r = replayGame(config, players, ds(darts));
  if (!r.ok) throw new Error(`Testaufbau: ${r.error.code}`);
  return r.value;
}

describe('newGame', () => {
  it.each<[GameConfig, number]>([
    [CLOCK, 1],
    [SCORING, 1],
    [DOUBLES, 1],
    [{ ...DOUBLES, order: 'random', sequence: [...DOUBLES_IN_ORDER].reverse() }, 1],
    [CHECK_IN, 1],
    [BOBS27, 1],
    [LADDER, 1],
    [CRICKET, 2],
    [CRICKET, 4],
  ])('erlaubt %o mit %i Teilnehmern', (config, players) => {
    expect(newGame(config, players)).toEqual({ ok: true, value: { config, playerCount: players, darts: [] } });
  });

  it.each<[GameConfig, number]>([
    [CLOCK, 0],
    [CLOCK, 2],
    [SCORING, 2],
    [DOUBLES, 2],
    [CHECK_IN, 2],
    [BOBS27, 2],
    [LADDER, 2],
    [CRICKET, 1],
    [CRICKET, 5],
    [CRICKET, 2.5],
  ])('lehnt %o mit %d Teilnehmern ab', (config, players) => {
    expect(newGame(config, players)).toEqual({ ok: false, error: { code: 'INVALID_PLAYER_COUNT' } });
  });

  it.each<[string, unknown]>([
    ['kein Objekt', 'cricket'],
    ['null', null],
    ['unbekanntes Spiel', { type: 'shanghai' }],
    ['falsches Feld', { type: 'aroundTheClock', field: 'single' }],
    ['falsches Ziel', { type: 'scoring', target: 1, visits: 10 }],
    ['Doppel: falsche Dartzahl', { ...DOUBLES, dartsPerDouble: 4 }],
    ['Doppel: unbekannte Reihenfolge', { ...DOUBLES, order: 'x' }],
    ['Doppel: Reihenfolge fehlt', { ...DOUBLES, sequence: undefined }],
    ['Doppel: ein Doppel fehlt', { ...DOUBLES, sequence: DOUBLES_IN_ORDER.slice(1) }],
    ['Doppel: ein Doppel doppelt', { ...DOUBLES, order: 'random', sequence: [1, ...DOUBLES_IN_ORDER.slice(0, 20)] }],
    ['Doppel: „der Reihe nach“ mit gemischter Reihenfolge', { ...DOUBLES, sequence: [...DOUBLES_IN_ORDER].reverse() }],
    ['Check-in: falsches Doppel', { ...CHECK_IN, target: 21 }],
    ['Check-in: falsche Anzahl Versuche', { ...CHECK_IN, attempts: 7 }],
    ['Leiter: falsche Anzahl Versuche', { ...LADDER, rounds: 7 }],
    ['falsche Anzahl Aufnahmen', { type: 'scoring', target: 20, visits: 7 }],
  ])('lehnt ungültige Regeln ab: %s', (_, config) => {
    expect(newGame(config, 1)).toEqual({ ok: false, error: { code: 'INVALID_CONFIG' } });
  });

  it('übernimmt nur bekannte Felder der Regeln', () => {
    const r = newGame({ type: 'cricket', extra: 1 }, 2);
    expect(r.ok && r.value.config).toEqual({ type: 'cricket' });
  });
});

describe('addGameDart', () => {
  it('hängt einen Dart an, ohne das alte Spiel zu verändern', () => {
    const before = game(SCORING, 1, 'T20');
    const after = addGameDart(before, d('S5'));
    expect(after.ok && after.value.darts).toEqual(ds('T20 S5'));
    expect(before.darts).toHaveLength(1);
  });

  it('lehnt Darts nach dem Ende ab', () => {
    const done = game(SCORING, 1, Array.from({ length: 15 }, () => 'S20').join(' '));
    expect(addGameDart(done, d('S20'))).toEqual({ ok: false, error: { code: 'GAME_OVER' } });
  });
});

describe('gameState', () => {
  it('liefert den Zustand des jeweiligen Spiels', () => {
    expect(gameState(game(CLOCK, 1, 'S1'))).toMatchObject({ type: 'aroundTheClock', target: 2 });
    expect(gameState(game(SCORING, 1, 'T20'))).toMatchObject({ type: 'scoring', points: 60 });
    expect(gameState(game(DOUBLES, 1, 'D1'))).toMatchObject({ type: 'doubles', hits: 1 });
    expect(gameState(game(CHECK_IN, 1, 'D16'))).toMatchObject({ type: 'checkIn', checkIns: 1 });
    expect(gameState(game(BOBS27, 1, 'D1'))).toMatchObject({ type: 'bobs27', points: 29 });
    expect(gameState(game(LADDER, 1, 'T20'))).toMatchObject({ type: 'ladder', remaining: 61 });
    expect(gameState(game(CRICKET, 3, '0 0 0'))).toMatchObject({ type: 'cricket', currentPlayer: 1 });
  });
});

describe('attemptTarget', () => {
  it('nennt bei Übungen mit festem Ziel den Dart, der es trifft', () => {
    expect(attemptTarget(game(CLOCK, 1, 'S1'))).toEqual(d('S2'));
    expect(attemptTarget(game({ type: 'aroundTheClock', field: 'triple' }, 1))).toEqual(d('T1'));
    expect(attemptTarget(game(DOUBLES, 1, '0 0 0'))).toEqual(d('D2'));
    expect(attemptTarget(game(CHECK_IN, 1, 'D16'))).toEqual(d('D16'));
    expect(attemptTarget(game({ type: 'checkIn', target: 25, attempts: 10 }, 1))).toEqual(d('BULL'));
    expect(attemptTarget(game(BOBS27, 1, '0 0 0'))).toEqual(d('D2'));
  });

  it('ist null ohne festes Ziel und nach dem Ende', () => {
    expect(attemptTarget(game(SCORING, 1))).toBeNull();
    expect(attemptTarget(game(LADDER, 1))).toBeNull();
    expect(attemptTarget(game(CRICKET, 2))).toBeNull();
    const eliminated = { ...game(BOBS27, 1), darts: Array.from({ length: 15 }, () => MISS) };
    expect(attemptTarget(eliminated)).toBeNull();
    const over = { ...game(DOUBLES, 1), darts: Array.from({ length: 63 }, () => MISS) };
    expect(attemptTarget(over)).toBeNull();
  });
});

describe('replayGame', () => {
  it('meldet den ersten unbrauchbaren Dart mit seiner Stelle', () => {
    expect(replayGame(CLOCK, 1, [d('S1'), { kind: 'hit', number: 21, multiplier: 1 }, 'x'])).toEqual({
      ok: false,
      error: { code: 'INVALID_DART', index: 1 },
    });
    expect(replayGame(CLOCK, 1, ['x'])).toEqual({ ok: false, error: { code: 'INVALID_DART', index: 0 } });
  });

  it('meldet Darts nach dem Spielende', () => {
    const sixteen = ds(Array.from({ length: 16 }, () => 'S20').join(' '));
    expect(replayGame(SCORING, 1, sixteen)).toEqual({ ok: false, error: { code: 'DARTS_AFTER_END' } });
  });

  it('meldet ungültige Regeln und Teilnehmerzahl', () => {
    expect(replayGame({ type: 'x' }, 1, [])).toEqual({ ok: false, error: { code: 'INVALID_CONFIG' } });
    expect(replayGame(CRICKET, 1, [])).toEqual({ ok: false, error: { code: 'INVALID_PLAYER_COUNT' } });
  });
});
