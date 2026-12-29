import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeRepositoryContract, storedGame, storedMatch } from '../testing/repositoryContract';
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

describe('Dexie-Repositories: Datensätze der Version 1', () => {
  /** So hat die bisherige App-Version gespeichert: ohne abortedAt. */
  function v1Record(id: string, finishedAt: string | null = null): Record<string, unknown> {
    const record: Record<string, unknown> = { ...storedMatch(id), schemaVersion: 1, finishedAt };
    delete record.abortedAt;
    return record;
  }

  it('get liest ein altes Spiel als nicht abgebrochenes Spiel der Version 2', async () => {
    const store = freshStore();
    await store.db.matches.put(v1Record('alt'));
    expect(await store.matches.get('alt')).toEqual({ ok: true, value: storedMatch('alt') });
  });

  it('ein altes laufendes Spiel bleibt fortsetzbar, ein altes beendetes bleibt beendet', async () => {
    const store = freshStore();
    await store.db.matches.put(v1Record('laufend'));
    await store.db.matches.put(v1Record('fertig', '2026-12-21T12:00:00.000Z'));
    const unfinished = await store.matches.findUnfinished();
    expect(unfinished.ok && unfinished.value.match?.id).toBe('laufend');
    const finished = await store.matches.listFinished();
    expect(finished.ok && finished.value.matches.map((m) => m.id)).toEqual(['fertig']);
  });

  it('beim nächsten Speichern wird das alte Spiel als Version 2 geschrieben', async () => {
    const store = freshStore();
    await store.db.matches.put(v1Record('alt'));
    const loaded = await store.matches.get('alt');
    if (!loaded.ok) throw new Error(loaded.error.message);
    await store.matches.save(loaded.value);
    expect(await store.db.matches.get('alt')).toMatchObject({ schemaVersion: 2, abortedAt: null });
  });
});

describe('Dexie-Repositories: Fehlerfälle', () => {
  it('liefert CORRUPT_DATA bei falscher schemaVersion (get)', async () => {
    const store = freshStore();
    await store.db.matches.put({ ...storedMatch('m1'), schemaVersion: 3 });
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

describe('Datenbank-Upgrade von Version 1 (ohne Einstellungen)', () => {
  it('behält Spieler und Spiele und legt die Einstellungen an', async () => {
    const indexedDB = new IDBFactory();
    const name = 'upgrade-test';
    // So hat die bisherige App-Version die Datenbank angelegt.
    const old = new Dexie(name, { indexedDB, IDBKeyRange });
    old.version(1).stores({ players: 'id', matches: 'id, finishedAt, updatedAt' });
    const player = { id: 'a', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
    const oldMatch: Record<string, unknown> = { ...storedMatch('alt'), schemaVersion: 1 };
    delete oldMatch.abortedAt;
    await old.table('players').put(player);
    await old.table('matches').put(oldMatch);
    old.close();

    const store = createDexieStore({ indexedDB, IDBKeyRange, name });
    expect(await store.players.list()).toEqual({ ok: true, value: [player] });
    expect(await store.matches.get('alt')).toEqual({ ok: true, value: storedMatch('alt') });
    expect(await store.settings.load()).toEqual({ ok: true, value: null });
    expect((await store.settings.save({ preferredDouble: 20 })).ok).toBe(true);
    expect(await store.settings.load()).toEqual({ ok: true, value: { preferredDouble: 20 } });
    expect(store.db.verno).toBe(3);
    store.db.close();
  });
});

describe('Datenbank-Upgrade von Version 2 (ohne Trainingsspiele und Cricket)', () => {
  it('behält Spieler, Spiele und Einstellungen und legt die Tabelle für die neuen Spiele an', async () => {
    const indexedDB = new IDBFactory();
    const name = 'upgrade-test-2';
    const old = new Dexie(name, { indexedDB, IDBKeyRange });
    old.version(1).stores({ players: 'id', matches: 'id, finishedAt, updatedAt' });
    old.version(2).stores({ settings: 'id' });
    const player = { id: 'a', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
    const finished = storedMatch('fertig', { finishedAt: '2026-12-21T12:00:00.000Z' });
    await old.table('players').put(player);
    await old.table('matches').bulkPut([storedMatch('laufend'), finished]);
    await old.table('settings').put({ id: 'app', schemaVersion: 1, preferredDouble: 16 });
    old.close();

    const store = createDexieStore({ indexedDB, IDBKeyRange, name });
    expect(await store.players.list()).toEqual({ ok: true, value: [player] });
    expect(await store.matches.get('laufend')).toEqual({ ok: true, value: storedMatch('laufend') });
    expect(await store.matches.listFinished()).toEqual({ ok: true, value: { matches: [finished], skipped: [] } });
    expect(await store.settings.load()).toEqual({ ok: true, value: { preferredDouble: 16 } });
    expect(await store.games.listFinished()).toEqual({ ok: true, value: { games: [], skipped: [] } });
    expect((await store.games.save(storedGame('neu'))).ok).toBe(true);
    expect(await store.games.get('neu')).toEqual({ ok: true, value: storedGame('neu') });
    store.db.close();
  });
});

describe('Dexie-Trainingsspiele: Fehlerfälle', () => {
  it('überspringt beschädigte Datensätze und meldet sie', async () => {
    const store = freshStore();
    const end = '2026-12-29T12:00:00.000Z';
    await store.games.save(storedGame('ok'));
    await store.games.save(storedGame('ok-fertig', { finishedAt: end }));
    await store.db.games.put({ ...storedGame('kaputt'), schemaVersion: 9 });
    await store.db.games.put({ ...storedGame('kaputt-fertig', { finishedAt: end }), eventOrigins: [] });
    const open = await store.games.findUnfinished();
    expect(open.ok && open.value.game?.id).toBe('ok');
    expect(open.ok && open.value.skipped.map((s) => s.id)).toEqual(['kaputt']);
    const finished = await store.games.listFinished();
    expect(finished.ok && finished.value.games.map((g) => g.id)).toEqual(['ok-fertig']);
    expect(finished.ok && finished.value.skipped.map((s) => s.id)).toEqual(['kaputt-fertig']);
  });

  it('get meldet einen beschädigten Datensatz als CORRUPT_DATA', async () => {
    const store = freshStore();
    await store.db.games.put({ ...storedGame('g'), game: { config: { type: 'ufo' }, playerCount: 2, darts: [] } });
    const r = await store.games.get('g');
    expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
  });

  it('bildet vollen Speicher auf QUOTA_EXCEEDED ab', async () => {
    const store = freshStore();
    vi.spyOn(store.db.games, 'put').mockRejectedValue(namedError('QuotaExceededError'));
    const r = await store.games.save(storedGame('g'));
    expect(!r.ok && r.error.code).toBe('QUOTA_EXCEEDED');
  });
});

describe('Dexie-Einstellungen: Fehlerfälle', () => {
  it('meldet einen beschädigten Einstellungs-Datensatz als CORRUPT_DATA', async () => {
    const store = freshStore();
    await store.db.settings.put({ id: 'app', schemaVersion: 1, preferredDouble: 'D16' });
    const r = await store.settings.load();
    expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
  });

  it('bildet Speicherfehler beim Sichern der Einstellungen ab', async () => {
    const store = freshStore();
    vi.spyOn(store.db.settings, 'put').mockRejectedValue(namedError('QuotaExceededError'));
    const r = await store.settings.save({ preferredDouble: 16 });
    expect(!r.ok && r.error.code).toBe('QUOTA_EXCEEDED');
  });

  it('liefert STORAGE_UNAVAILABLE ohne IndexedDB', async () => {
    const store = createDexieStore({ name: 'ohne-idb-2' });
    const r = await store.settings.load();
    expect(!r.ok && r.error.code).toBe('STORAGE_UNAVAILABLE');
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
