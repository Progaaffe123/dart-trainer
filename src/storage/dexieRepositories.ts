import { SETTINGS_ID, settingsRecord, validateSettings } from '../app/validateSettings';
import { validatePlayer, validateStoredMatch } from '../app/validateStoredMatch';
import type {
  MatchRepository,
  Player,
  PlayerRepository,
  Settings,
  SettingsRepository,
  SkippedRecord,
  StorageError,
  StoredMatch,
} from '../app/ports';
import { err, ok, type Result } from '../core/result';
import { DartDb, type DbOptions } from './db';
import { toStorageError } from './errors';

export interface DexieStore {
  players: PlayerRepository;
  matches: MatchRepository;
  settings: SettingsRepository;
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

function idOf(raw: unknown): string {
  if (!hasKey(raw, 'id')) return '?';
  return typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id) : '?';
}

/** Validiert alle Zeilen; unladbare werden übersprungen und gemeldet, nie fatal. */
function validateEach(rows: readonly unknown[]): { matches: StoredMatch[]; skipped: SkippedRecord[] } {
  const matches: StoredMatch[] = [];
  const skipped: SkippedRecord[] = [];
  for (const row of rows) {
    const v = validateStoredMatch(row);
    if (v.ok) matches.push(v.value);
    else skipped.push({ id: idOf(row), message: v.error.message });
  }
  return { matches, skipped };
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
        const { matches, skipped } = validateEach(rows);
        const latest = matches.filter((m) => m.abortedAt === null).reduce<StoredMatch | null>(
          (best, m) => (best === null || m.updatedAt > best.updatedAt ? m : best),
          null,
        );
        return ok({ match: latest, skipped });
      }),
    listFinished: () =>
      guard(async () => {
        const rows = (await db.matches.toArray()).filter((r) => finishedAtOf(r) !== null);
        const { matches, skipped } = validateEach(rows);
        const byFinished = (m: StoredMatch): string => m.finishedAt ?? '';
        return ok({ matches: matches.sort((a, b) => byFinished(b).localeCompare(byFinished(a))), skipped });
      }),
  };
}

function createSettings(db: DartDb): SettingsRepository {
  return {
    load: () =>
      guard<Settings | null>(async () => {
        const raw = await db.settings.get(SETTINGS_ID);
        return raw === undefined ? ok(null) : validateSettings(raw);
      }),
    save: (s) =>
      guard(async () => {
        const record = settingsRecord(s);
        const checked = validateSettings(record);
        if (!checked.ok) return checked;
        await db.settings.put(record);
        return ok(undefined);
      }),
  };
}

/** Erzeugt die Dexie-Repositories; `options` erlaubt Tests eine eigene IndexedDB-Instanz. */
export function createDexieStore(options: DbOptions = {}): DexieStore {
  const db = new DartDb(options);
  return { players: createPlayers(db), matches: createMatches(db), settings: createSettings(db), db };
}
