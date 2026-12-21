import { describe, expect, it } from 'vitest';
import { err, ok } from '../core/result';
import { describeAppError } from './appError';
import { createInMemoryStore } from './inMemoryRepositories';
import { PlayerService } from './playerService';
import type { PlayerRepository } from './ports';

function setup(repo?: PlayerRepository) {
  const store = createInMemoryStore();
  let n = 0;
  const service = new PlayerService(
    repo ?? store.players,
    () => new Date('2026-12-21T10:00:00.000Z'),
    () => `p${String((n += 1))}`,
  );
  return { service, store };
}

describe('PlayerService', () => {
  it('legt einen Spieler mit getrimmtem Namen an und speichert ihn', async () => {
    const { service, store } = setup();
    const r = await service.create('  Andy ');
    expect(r).toEqual({
      ok: true,
      value: { id: 'p1', name: 'Andy', createdAt: '2026-12-21T10:00:00.000Z' },
    });
    expect(await store.players.list()).toEqual(ok([{ id: 'p1', name: 'Andy', createdAt: '2026-12-21T10:00:00.000Z' }]));
  });

  it('lehnt leere und nur aus Leerzeichen bestehende Namen ab', async () => {
    const { service, store } = setup();
    for (const name of ['', '   ']) {
      expect(await service.create(name)).toEqual(err({ code: 'INVALID_PLAYER_NAME', reason: 'EMPTY' }));
    }
    expect(await store.players.list()).toEqual(ok([]));
  });

  it('lehnt Namen über 20 Zeichen ab, erlaubt genau 20', async () => {
    const { service } = setup();
    expect(await service.create('a'.repeat(21))).toEqual(err({ code: 'INVALID_PLAYER_NAME', reason: 'TOO_LONG' }));
    expect((await service.create('a'.repeat(20))).ok).toBe(true);
  });

  it('lehnt doppelte Namen unabhängig von Groß-/Kleinschreibung ab', async () => {
    const { service } = setup();
    await service.create('Andy');
    expect(await service.create(' andy ')).toEqual(err({ code: 'INVALID_PLAYER_NAME', reason: 'DUPLICATE' }));
  });

  it('listet gespeicherte Spieler', async () => {
    const { service } = setup();
    await service.create('Andy');
    await service.create('Ben');
    const r = await service.list();
    expect(r.ok && r.value.map((p) => p.name)).toEqual(['Andy', 'Ben']);
  });

  it('meldet Speicherfehler beim Laden als STORAGE', async () => {
    const storageError = { code: 'STORAGE_UNAVAILABLE', message: 'Kaputt.' } as const;
    const { service } = setup({ list: () => Promise.resolve(err(storageError)), save: () => Promise.resolve(ok(undefined)) });
    expect(await service.list()).toEqual(err({ code: 'STORAGE', error: storageError }));
    expect(await service.create('Andy')).toEqual(err({ code: 'STORAGE', error: storageError }));
  });

  it('meldet Speicherfehler beim Speichern als STORAGE', async () => {
    const storageError = { code: 'QUOTA_EXCEEDED', message: 'Voll.' } as const;
    const { service } = setup({ list: () => Promise.resolve(ok([])), save: () => Promise.resolve(err(storageError)) });
    expect(await service.create('Andy')).toEqual(err({ code: 'STORAGE', error: storageError }));
  });

  it('beschreibt Namensfehler auf Deutsch', () => {
    expect(describeAppError({ code: 'INVALID_PLAYER_NAME', reason: 'EMPTY' })).toBe('Bitte einen Namen eingeben.');
    expect(describeAppError({ code: 'INVALID_PLAYER_NAME', reason: 'TOO_LONG' })).toBe(
      'Der Name darf höchstens 20 Zeichen lang sein.',
    );
    expect(describeAppError({ code: 'INVALID_PLAYER_NAME', reason: 'DUPLICATE' })).toBe(
      'Einen Spieler mit diesem Namen gibt es schon.',
    );
  });
});
