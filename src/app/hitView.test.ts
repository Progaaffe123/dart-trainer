import { describe, expect, it } from 'vitest';
import type { Game } from '../core/games/game';
import { ds } from '../core/games/testDarts';
import { gameHits, hitNotes, hitView, matchHits, share } from './hitView';
import type { Player, StoredGame, StoredMatch } from './ports';

const PLAYERS: Player[] = [{ id: 'andy', name: 'Andy', createdAt: '1' }];
const TIMES = { id: 'x', createdAt: '1', updatedAt: '1', finishedAt: '1', abortedAt: null };

describe('share', () => {
  it.each<[number, number, string]>([
    [1, 3, '33 %'],
    [3, 3, '100 %'],
    [0, 3, '0 %'],
    [1, 500, '< 1 %'],
    [499, 500, '> 99 %'],
    [0, 0, '—'],
  ])('%s von %s ist %s', (hits, of, text) => {
    expect(share(hits, of)).toBe(text);
  });
});

describe('hitView', () => {
  const view = hitView({ darts: ds('T20 T20 S20 BULL 0'), unrecorded: 3 });

  it('zeigt je Zahl die Treffer und den Anteil an allen Darts', () => {
    expect(view.rows).toEqual([
      { label: '20', single: 1, double: 0, triple: 2, total: 3, share: '60 %' },
      { label: 'Bull', single: 0, double: 1, triple: null, total: 1, share: '20 %' },
    ]);
    expect(view.misses).toEqual({ count: 1, share: '20 %' });
    expect(view.darts).toBe(5);
    expect(view.unrecorded).toBe(3);
  });

  it('kennt alle 62 Felder; die Helligkeit richtet sich nach dem meistgetroffenen', () => {
    expect(view.fields).toHaveLength(62);
    const field = (id: string) => view.fields.find((f) => f.id === id);
    expect(field('20-3')).toMatchObject({ name: 'Triple 20', hits: 2, share: '40 %', level: 1 });
    expect(field('20-1')).toMatchObject({ name: 'Single 20', hits: 1, level: 0.5 });
    expect(field('25-2')).toMatchObject({ name: 'Bull', hits: 1, level: 0.5 });
    expect(field('25-1')).toMatchObject({ name: 'Bull außen (25)', hits: 0, level: 0 });
    expect(field('5-2')).toMatchObject({ name: 'Double 5', hits: 0, level: 0 });
  });

  it('kommt ohne Darts aus', () => {
    const empty = hitView({ darts: [], unrecorded: 0 });
    expect(empty.rows).toEqual([]);
    expect(empty.fields.every((f) => f.level === 0)).toBe(true);
  });
});

describe('matchHits und gameHits', () => {
  it('nennt jeden Teilnehmer mit seinen eigenen Treffern', () => {
    const stored: StoredMatch = {
      ...TIMES,
      schemaVersion: 2,
      participants: [
        { kind: 'human', playerId: 'andy' },
        { kind: 'bot', name: 'Bot', skill: { targetAverage: 50 } },
      ],
      match: {
        config: { startScore: 501, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 },
        playerCount: 2,
        events: ds('S20 S20 S20 S1').map((dart) => ({ type: 'dart', dart })),
      },
      eventOrigins: ['human', 'human', 'human', 'bot'],
    };
    const hits = matchHits(stored, PLAYERS);
    expect(hits.map((h) => [h.name, h.view.darts])).toEqual([
      ['Andy', 3],
      ['Bot', 1],
    ]);
  });

  it('unterscheidet Teilnehmer mit gleichem Namen', () => {
    const bot = { kind: 'bot', name: 'Bot', skill: { targetAverage: 50 } } as const;
    const stored: StoredGame = {
      ...TIMES,
      schemaVersion: 1,
      participants: [{ kind: 'human', playerId: 'andy' }, bot, bot],
      game: { config: { type: 'cricket' }, playerCount: 3, darts: [] },
      eventOrigins: [],
    };
    expect(gameHits(stored, PLAYERS).map((h) => h.name)).toEqual(['Andy', 'Bot 1', 'Bot 2']);
  });

  it.each<[Game['config'], boolean]>([
    [{ type: 'aroundTheClock', field: 'triple' }, true],
    [{ type: 'checkIn', target: 16, attempts: 10 }, true],
    [{ type: 'cricket' }, true],
    [{ type: 'bobs27' }, true],
    [{ type: 'ladder', rounds: 5 }, false],
    [{ type: 'scoring', target: 20, visits: 5 }, false],
  ])('merkt sich bei %j, ob „Daneben“ nur das Ziel meint: %s', (config, expected) => {
    expect(hitNotes([{ config, playerCount: 1, darts: ds('0') }]).missesAreTargetOnly).toBe(expected);
  });

  it('weist bei Around the Clock mit allen Feldern darauf hin, dass Treffer als Single zählen', () => {
    const stored = (field: 'any' | 'double'): StoredGame => ({
      ...TIMES,
      schemaVersion: 1,
      participants: [{ kind: 'human', playerId: 'andy' }],
      game: { config: { type: 'aroundTheClock', field }, playerCount: 1, darts: ds('0') },
      eventOrigins: ['human'],
    });
    expect(gameHits(stored('any'), PLAYERS)[0]?.view.singlesAssumed).toBe(true);
    expect(gameHits(stored('double'), PLAYERS)[0]?.view.singlesAssumed).toBe(false);
  });
});
