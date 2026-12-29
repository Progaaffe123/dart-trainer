import { describe, expect, it, vi } from 'vitest';
import { storedGame, storedMatch } from '../testing/repositoryContract';
import { describeAppError } from './appError';
import { BackupService } from './backupService';
import { createInMemoryStore, type InMemoryStore } from './inMemoryRepositories';
import type { BackupRepository, StorageError } from './ports';

const NOW = new Date(2026, 11, 29, 18, 5);
const broken: StorageError = { code: 'UNKNOWN', message: 'Simulierter Fehler.' };
const service = (backup: BackupRepository) => new BackupService(backup, () => NOW);

async function filled(): Promise<InMemoryStore> {
  const store = createInMemoryStore();
  await store.players.save({ id: 'p1', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' });
  await store.matches.save(storedMatch('m1'));
  await store.games.save(storedGame('g1'));
  await store.settings.save({ preferredDouble: 16 });
  return store;
}

async function fileOf(store: InMemoryStore): Promise<string> {
  const r = await service(store.backup).create();
  if (!r.ok) throw new Error(describeAppError(r.error));
  return r.value.content;
}

describe('BackupService', () => {
  it('erstellt eine Datei mit Datum und Uhrzeit im Namen und nennt den Umfang', async () => {
    const r = await service((await filled()).backup).create();
    expect(r.ok && r.value).toMatchObject({
      fileName: 'andys-darts-2026-12-29-1805.json',
      games: 2,
      players: 1,
      skipped: 0,
    });
  });

  it('meldet, wie viele Einträge nicht gesichert werden konnten', async () => {
    const store = await filled();
    const read = await store.backup.readAll();
    if (!read.ok) throw new Error('Testaufbau');
    const skipped = [{ id: 'x', message: 'kaputt' }];
    const backup = { ...store.backup, readAll: () => Promise.resolve({ ok: true as const, value: { ...read.value, skipped } }) };
    const r = await service(backup).create();
    expect(r.ok && r.value.skipped).toBe(1);
  });

  it('meldet einen leeren Speicher statt eine leere Datei zu erzeugen', async () => {
    const r = await service(createInMemoryStore().backup).create();
    expect(r).toEqual({ ok: false, error: { code: 'NOTHING_TO_BACK_UP' } });
  });

  it('behauptet nicht „nichts zu sichern“, wenn nur Unlesbares da ist', async () => {
    const backup: BackupRepository = {
      ...createInMemoryStore().backup,
      readAll: () =>
        Promise.resolve({
          ok: true,
          value: {
            data: { players: [], matches: [], games: [], settings: null },
            skipped: [{ id: 'x', message: 'kaputt' }],
          },
        }),
    };
    const r = await service(backup).create();
    expect(r).toEqual({ ok: false, error: { code: 'STORAGE', error: expect.objectContaining({ code: 'CORRUPT_DATA' }) as StorageError } });
  });

  it('Vorschau schreibt nichts, Einspielen stellt alles auf einem leeren Gerät wieder her', async () => {
    const source = await filled();
    const target = createInMemoryStore();
    const s = service(target.backup);
    const preview = await s.preview(await fileOf(source));
    if (!preview.ok) throw new Error(describeAppError(preview.error));
    expect(preview.value.summary).toEqual({
      playersAdded: 1,
      gamesAdded: 2,
      gamesUpdated: 0,
      gamesRepaired: 0,
      gamesKept: 0,
      gamesDiverged: 0,
      gamesWithoutPlayer: 0,
      playersMatched: [],
      settingsTaken: true,
    });
    expect(await target.players.list()).toEqual({ ok: true, value: [] });

    expect(await s.restore(preview.value.backup)).toEqual({ ok: true, value: preview.value.summary });
    expect(await target.backup.readAll()).toEqual(await source.backup.readAll());
  });

  it('Einspielen rechnet mit dem aktuellen Stand, nicht mit dem der Vorschau', async () => {
    const target = createInMemoryStore();
    const s = service(target.backup);
    const preview = await s.preview(await fileOf(await filled()));
    if (!preview.ok) throw new Error('Testaufbau');
    const newer = storedMatch('m1', { updatedAt: '2027-01-01T00:00:00.000Z' });
    await target.matches.save(newer);
    const r = await s.restore(preview.value.backup);
    expect(r.ok && r.value).toMatchObject({ gamesAdded: 1, gamesKept: 1 });
    expect(await target.matches.get('m1')).toEqual({ ok: true, value: newer });
  });

  it('eine ungültige Datei wird gemeldet, ohne den Speicher anzufassen', async () => {
    const store = createInMemoryStore();
    const readAll = vi.spyOn(store.backup, 'readAll');
    const r = await service(store.backup).preview('x');
    expect(r).toEqual({ ok: false, error: { code: 'INVALID_BACKUP', reason: 'NOT_BACKUP' } });
    expect(readAll).not.toHaveBeenCalled();
  });

  it('gibt Speicherfehler weiter', async () => {
    const text = await fileOf(await filled());
    const fail = () => Promise.resolve({ ok: false as const, error: broken });
    const s = service({ readAll: fail, update: fail });
    const error = { code: 'STORAGE', error: broken };
    expect(await s.create()).toEqual({ ok: false, error });
    expect(await s.preview(text)).toEqual({ ok: false, error });
    const preview = await service(createInMemoryStore().backup).preview(text);
    if (!preview.ok) throw new Error('Testaufbau');
    expect(await s.restore(preview.value.backup)).toEqual({ ok: false, error });
  });

  it.each([
    ['NOT_BACKUP', 'keine Sicherung von Andys Darts'],
    ['NEWER_VERSION', 'neueren Version'],
    ['DAMAGED', 'beschädigt'],
  ] as const)('erklärt %s verständlich', (reason, text) => {
    const message = describeAppError({ code: 'INVALID_BACKUP', reason });
    expect(message).toContain(text);
    expect(message).toContain('nichts verändert');
  });

  it('erklärt, dass es nichts zu sichern gibt', () => {
    expect(describeAppError({ code: 'NOTHING_TO_BACK_UP' })).toBe('Es gibt noch nichts zu sichern.');
  });
});
