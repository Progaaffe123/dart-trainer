import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeRepositoryContract, storedMatch } from '../testing/repositoryContract';
import { DartDb, requestPersistentStorage } from './db';
import { createDexieStore, type DexieStore } from './dexieRepositories';

let counter = 0;
function freshStore(): DexieStore {
  counter += 1;
  return createDexieStore({ indexedDB: new IDBFactory(), IDBKeyRange, name: `test-db-${String(counter)}` });
}

describeRepositoryContract('Dexie', () => freshStore());

function namedError(name: string): Error {
  const e = new Error('simuliert');
  e.name = name;
  return e;
}

describe('Dexie-Repositories: Fehlerfälle', () => {
  it('liefert CORRUPT_DATA bei falscher schemaVersion (get)', async () => {
    const store = freshStore();
    await store.db.matches.put({ ...storedMatch('m1'), schemaVersion: 2 });
    const r = await store.matches.get('m1');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('CORRUPT_DATA');
      expect(r.error.message).toContain('m1');
    }
  });

  it('liefert CORRUPT_DATA, wenn das Ereignisprotokoll nicht abspielbar ist', async () => {
    const store = freshStore();
    const m = storedMatch('m1');
    await store.db.matches.put({ ...m, match: { ...m.match, events: [{ type: 'ufo' }, { type: 'ufo' }] } });
    const r = await store.matches.get('m1');
    expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
  });

  it('findUnfinished überspringt einen beschädigten Datensatz und meldet ihn, das gültige Spiel bleibt ladbar', async () => {
    const store = freshStore();
    await store.matches.save(storedMatch('ok'));
    await store.db.matches.put({ ...storedMatch('kaputt'), schemaVersion: 7 });
    const r = await store.matches.findUnfinished();
    expect(r.ok && r.value.match?.id).toBe('ok');
    expect(r.ok && r.value.skipped.map((s) => s.id)).toEqual(['kaputt']);
    expect(r.ok && r.value.skipped[0]?.message.length).toBeGreaterThan(0);
  });

  it('findUnfinished liefert match null und skipped, wenn nur beschädigte Datensätze da sind', async () => {
    const store = freshStore();
    await store.db.matches.put({ ...storedMatch('kaputt'), schemaVersion: 7 });
    const r = await store.matches.findUnfinished();
    expect(r.ok && r.value.match).toBeNull();
    expect(r.ok && r.value.skipped).toHaveLength(1);
  });

  it('listFinished überspringt beschädigte beendete Datensätze und meldet sie', async () => {
    const store = freshStore();
    await store.matches.save(storedMatch('ok', { finishedAt: '2026-12-21T11:00:00.000Z' }));
    await store.db.matches.put({ ...storedMatch('kaputt', { finishedAt: '2026-12-21T12:00:00.000Z' }), eventOrigins: [] });
    const r = await store.matches.listFinished();
    expect(r.ok && r.value.matches.map((m) => m.id)).toEqual(['ok']);
    expect(r.ok && r.value.skipped.map((s) => s.id)).toEqual(['kaputt']);
  });

  it('meldet einen Datensatz ohne gültige id mit Platzhalter-id', async () => {
    const store = freshStore();
    await store.db.matches.put({ id: 42, finishedAt: null });
    const r = await store.matches.findUnfinished();
    expect(r.ok && r.value.skipped.map((x) => x.id)).toEqual(['42']);
  });

  it('players.list meldet beschädigte Spieler', async () => {
    const store = freshStore();
    await store.db.players.put({ id: 'a' });
    const r = await store.players.list();
    expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
  });

  it('bildet QuotaExceededError beim Speichern auf QUOTA_EXCEEDED ab', async () => {
    const store = freshStore();
    vi.spyOn(store.db.matches, 'put').mockRejectedValue(namedError('QuotaExceededError'));
    const r = await store.matches.save(storedMatch('m1'));
    expect(r).toEqual({
      ok: false,
      error: {
        code: 'QUOTA_EXCEEDED',
        message: 'Der Speicher des Geräts ist voll. Bitte Backup exportieren und Platz schaffen.',
      },
    });
  });

  it('bildet QuotaExceededError beim Speichern von Spielern ab', async () => {
    const store = freshStore();
    vi.spyOn(store.db.players, 'put').mockRejectedValue(namedError('QuotaExceededError'));
    const r = await store.players.save({ id: 'a', name: 'A', createdAt: 'x' });
    expect(!r.ok && r.error.code).toBe('QUOTA_EXCEEDED');
  });

  it('bildet unerwartete Lesefehler auf UNKNOWN mit Originalmeldung ab', async () => {
    const store = freshStore();
    vi.spyOn(store.db.matches, 'get').mockRejectedValue(new Error('kaputt'));
    const r = await store.matches.get('m1');
    expect(r).toEqual({ ok: false, error: { code: 'UNKNOWN', message: 'Unbekannter Speicherfehler: kaputt' } });
  });

  it('liefert STORAGE_UNAVAILABLE, wenn keine IndexedDB vorhanden ist', async () => {
    const store = createDexieStore({ name: 'ohne-idb' });
    const expected = {
      code: 'STORAGE_UNAVAILABLE',
      message: 'Speicher nicht verfügbar – im privaten Modus werden Spiele nicht gespeichert.',
    };
    expect(await store.matches.save(storedMatch('m1'))).toEqual({ ok: false, error: expected });
    expect(await store.matches.get('m1')).toEqual({ ok: false, error: expected });
    expect(await store.matches.findUnfinished()).toEqual({ ok: false, error: expected });
    expect(await store.matches.listFinished()).toEqual({ ok: false, error: expected });
    expect(await store.players.list()).toEqual({ ok: false, error: expected });
    expect(await store.players.save({ id: 'a', name: 'A', createdAt: 'x' })).toEqual({ ok: false, error: expected });
  });
});

describe('Datenbankname', () => {
  // Andys Spiele und Spieler liegen unter genau diesem IndexedDB-Namen auf seinen Geräten. Ein neuer
  // Name (etwa beim Umbenennen der App) öffnet eine leere Datenbank: alle Daten wären scheinbar weg.
  it('bleibt „dart-app“', () => {
    expect(new DartDb({ indexedDB: new IDBFactory(), IDBKeyRange }).name).toBe('dart-app');
  });
});

describe('requestPersistentStorage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('liefert false, wenn navigator.storage.persist fehlt', async () => {
    vi.stubGlobal('navigator', {});
    expect(await requestPersistentStorage()).toBe(false);
  });

  it('liefert false, wenn navigator nicht existiert', async () => {
    vi.stubGlobal('navigator', undefined);
    expect(await requestPersistentStorage()).toBe(false);
  });

  it('liefert das Ergebnis von persist()', async () => {
    vi.stubGlobal('navigator', { storage: { persist: () => Promise.resolve(true) } });
    expect(await requestPersistentStorage()).toBe(true);
  });

  it('wirft nie, auch wenn persist() ablehnt', async () => {
    vi.stubGlobal('navigator', { storage: { persist: () => Promise.reject(new Error('nein')) } });
    expect(await requestPersistentStorage()).toBe(false);
  });
});
