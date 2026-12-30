import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import type { DataSet } from '../app/ports';
import { storedGame, storedMatch } from '../testing/repositoryContract';
import { createDexieStore } from './dexieRepositories';

const andy = { id: 'p1', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
const full: DataSet = { players: [andy], matches: [storedMatch('m1')], games: [storedGame('g1')], settings: { preferredDouble: 16 } };

let n = 0;
function freshStore() {
  n += 1;
  return createDexieStore({ indexedDB: new IDBFactory(), IDBKeyRange, name: `backup-${String(n)}` });
}

describe('Dexie-Sicherung', () => {
  it('überspringt unlesbare Datensätze jeder Art und meldet sie', async () => {
    const store = freshStore();
    await store.backup.update(() => full);
    await store.db.players.put({ id: 'x' });
    await store.db.matches.put({ id: 'kaputt' });
    await store.db.games.put({ id: 'auch' });
    await store.db.settings.put({ id: 'app', preferredDouble: 99 });
    const r = await store.backup.readAll();
    expect(r.ok && r.value.data).toEqual({ ...full, settings: null });
    expect(r.ok && r.value.skipped.map((s) => s.id)).toEqual(['x', 'kaputt', 'auch', 'app']);
  });

  it('nennt dem Plan die unlesbaren Datensätze, damit ihr Ersetzen nicht unbemerkt bleibt', async () => {
    const store = freshStore();
    await store.db.matches.put({ id: 'm1' });
    const seen: string[] = [];
    await store.backup.update((_, unreadable) => {
      seen.push(...unreadable);
      return full;
    });
    expect(seen).toEqual(['m1']);
    expect(await store.matches.get('m1')).toEqual({ ok: true, value: storedMatch('m1') });
  });

  it('nimmt beim Schreibfehler alles zurück: ganz oder gar nicht', async () => {
    const store = freshStore();
    const quota = new Error('voll');
    quota.name = 'QuotaExceededError';
    vi.spyOn(store.db.settings, 'put').mockRejectedValue(quota);
    const r = await store.backup.update(() => full);
    expect(!r.ok && r.error.code).toBe('QUOTA_EXCEEDED');
    expect(await store.db.players.count()).toBe(0);
    expect(await store.db.matches.count()).toBe(0);
    expect(await store.db.games.count()).toBe(0);
  });

  it('meldet einen nicht verfügbaren Speicher', async () => {
    const store = createDexieStore({ name: 'ohne-idb-backup' });
    const read = await store.backup.readAll();
    expect(!read.ok && read.error.code).toBe('STORAGE_UNAVAILABLE');
    const written = await store.backup.update(() => full);
    expect(!written.ok && written.error.code).toBe('STORAGE_UNAVAILABLE');
  });
});
