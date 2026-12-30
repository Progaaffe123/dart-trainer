import { SETTINGS_ID, settingsRecord, validateSettings } from '../app/validateSettings';
import { validateStoredGame } from '../app/validateStoredGame';
import { validatePlayer, validateStoredMatch } from '../app/validateStoredMatch';
import type {
  BackupRepository,
  GameRepository,
  MatchRepository,
  Player,
  PlayerRepository,
  Settings,
  SettingsRepository,
  SkippedRecord,
  StorageError,
} from '../app/ports';
import { err, ok, type Result } from '../core/result';
import type { Table } from 'dexie';
import { DartDb, type DbOptions } from './db';
import { createBackup } from './dexieBackup';
import { guard, hasKey, validateRows } from './rows';

export interface DexieStore {
  players: PlayerRepository;
  matches: MatchRepository;
  games: GameRepository;
  settings: SettingsRepository;
  backup: BackupRepository;
  /** Nur für Tests und Diagnose. */
  db: DartDb;
}

function finishedAtOf(raw: unknown): unknown {
  return hasKey(raw, 'finishedAt') ? raw.finishedAt : undefined;
}

interface GameRecord {
  id: string;
  updatedAt: string;
  finishedAt: string | null;
  abortedAt: string | null;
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

/** Lesen und Schreiben einer Tabelle mit Spielen einer Art; `validate` prüft jeden Datensatz. */
function createRecords<T extends GameRecord>(
  table: Table<unknown, string>,
  validate: (raw: unknown, idHint?: string) => Result<T, StorageError>,
) {
  return {
    save: (record: T) =>
      guard(async () => {
        const checked = validate(structuredClone(record), record.id);
        if (!checked.ok) return checked;
        await table.put(checked.value);
        return ok(undefined);
      }),
    get: (id: string) =>
      guard<T>(async () => {
        const raw = await table.get(id);
        if (raw === undefined) {
          return err({ code: 'NOT_FOUND', message: `Das Spiel „${id}“ wurde nicht gefunden.` });
        }
        return validate(raw, id);
      }),
    unfinished: async (): Promise<{ latest: T | null; skipped: SkippedRecord[] }> => {
      const rows = (await table.toArray()).filter((r) => typeof finishedAtOf(r) !== 'string');
      const { records, skipped } = validateRows(rows, validate);
      const latest = records
        .filter((r) => r.abortedAt === null)
        .reduce<T | null>((best, r) => (best === null || r.updatedAt > best.updatedAt ? r : best), null);
      return { latest, skipped };
    },
    finished: async (): Promise<{ list: T[]; skipped: SkippedRecord[] }> => {
      const rows = (await table.toArray()).filter((r) => finishedAtOf(r) !== null);
      const { records, skipped } = validateRows(rows, validate);
      const byFinished = (r: T): string => r.finishedAt ?? '';
      return { list: records.sort((a, b) => byFinished(b).localeCompare(byFinished(a))), skipped };
    },
  };
}

function createMatches(db: DartDb): MatchRepository {
  const records = createRecords(db.matches, validateStoredMatch);
  return {
    save: records.save,
    get: records.get,
    findUnfinished: () =>
      guard(async () => {
        const { latest, skipped } = await records.unfinished();
        return ok({ match: latest, skipped });
      }),
    listFinished: () =>
      guard(async () => {
        const { list, skipped } = await records.finished();
        return ok({ matches: list, skipped });
      }),
  };
}

function createGames(db: DartDb): GameRepository {
  const records = createRecords(db.games, validateStoredGame);
  return {
    save: records.save,
    get: records.get,
    findUnfinished: () =>
      guard(async () => {
        const { latest, skipped } = await records.unfinished();
        return ok({ game: latest, skipped });
      }),
    listFinished: () =>
      guard(async () => {
        const { list, skipped } = await records.finished();
        return ok({ games: list, skipped });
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
  return {
    players: createPlayers(db),
    matches: createMatches(db),
    games: createGames(db),
    settings: createSettings(db),
    backup: createBackup(db),
    db,
  };
}
