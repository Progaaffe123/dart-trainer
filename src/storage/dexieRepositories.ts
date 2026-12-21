import { validatePlayer, validateStoredMatch } from '../app/validateStoredMatch';
import type { MatchRepository, Player, PlayerRepository, StorageError, StoredMatch } from '../app/ports';
import { err, ok, type Result } from '../core/result';
import { DartDb, type DbOptions } from './db';
import { toStorageError } from './errors';

export interface DexieStore {
  players: PlayerRepository;
  matches: MatchRepository;
  /** Nur für Tests und Diagnose. */
  db: DartDb;
}

function hasKey(raw: unknown, key: string): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && key in raw;
}

function finishedAtOf(raw: unknown): unknown {
  return hasKey(raw, 'finishedAt') ? raw.finishedAt : undefined;
}

async function guard<T>(op: () => Promise<Result<T, StorageError>>): Promise<Result<T, StorageError>> {
  try {
    return await op();
  } catch (e) {
    return err(toStorageError(e));
  }
}

function validateAll(rows: readonly unknown[]): Result<StoredMatch[], StorageError> {
  const out: StoredMatch[] = [];
  for (const row of rows) {
    const v = validateStoredMatch(row);
    if (!v.ok) return v;
    out.push(v.value);
  }
  return ok(out);
}

function createPlayers(db: DartDb): PlayerRepository {
  return {
    list: () =>
      guard(async () => {
        const rows = await db.players.toArray();
        const players: Player[] = [];
        for (const row of rows) {
          const v = validatePlayer(row);
          if (!v.ok) return v;
          players.push(v.value);
        }
        return ok(players.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
      }),
    save: (p) =>
      guard(async () => {
        await db.players.put({ ...p });
        return ok(undefined);
      }),
  };
}

function createMatches(db: DartDb): MatchRepository {
  return {
    save: (m) =>
      guard(async () => {
        const checked = validateStoredMatch(structuredClone(m), m.id);
        if (!checked.ok) return checked;
        await db.matches.put(checked.value);
        return ok(undefined);
      }),
    get: (id) =>
      guard(async () => {
        const raw = await db.matches.get(id);
        if (raw === undefined) {
          return err({ code: 'NOT_FOUND', message: `Das Spiel „${id}“ wurde nicht gefunden.` });
        }
        return validateStoredMatch(raw, id);
      }),
    findUnfinished: () =>
      guard(async () => {
        const rows = (await db.matches.toArray()).filter((r) => typeof finishedAtOf(r) !== 'string');
        const all = validateAll(rows);
        if (!all.ok) return all;
        const latest = all.value.reduce<StoredMatch | null>(
          (best, m) => (best === null || m.updatedAt > best.updatedAt ? m : best),
          null,
        );
        return ok(latest);
      }),
    listFinished: () =>
      guard(async () => {
        const rows = (await db.matches.toArray()).filter((r) => finishedAtOf(r) !== null);
        const all = validateAll(rows);
        if (!all.ok) return all;
        const byFinished = (m: StoredMatch): string => m.finishedAt ?? '';
        return ok(all.value.sort((a, b) => byFinished(b).localeCompare(byFinished(a))));
      }),
  };
}

/** Erzeugt die Dexie-Repositories; `options` erlaubt Tests eine eigene IndexedDB-Instanz. */
export function createDexieStore(options: DbOptions = {}): DexieStore {
  const db = new DartDb(options);
  return { players: createPlayers(db), matches: createMatches(db), db };
}
