import { err, ok, type Result } from '../core/result';
import type {
  GameRepository,
  MatchRepository,
  Player,
  PlayerRepository,
  Settings,
  SettingsRepository,
  SkippedRecord,
  StorageError,
} from './ports';
import { settingsRecord, validateSettings } from './validateSettings';
import { validateStoredGame } from './validateStoredGame';
import { validateStoredMatch } from './validateStoredMatch';

export interface InMemoryStore {
  players: PlayerRepository;
  matches: MatchRepository;
  games: GameRepository;
  settings: SettingsRepository;
}

interface GameRecord {
  id: string;
  updatedAt: string;
  finishedAt: string | null;
  abortedAt: string | null;
}

/** Spiele einer Art; speichert und liefert Kopien. */
function createRecords<T extends GameRecord>(validate: (raw: unknown, id: string) => Result<T, StorageError>) {
  const records = new Map<string, T>();
  const clone = (record: T): Result<T, StorageError> => {
    try {
      return ok(structuredClone(record));
    } catch (e) {
      return err({
        code: 'UNKNOWN',
        message: `Das Spiel konnte nicht kopiert werden: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  };
  /** Kopien aller Spiele; nicht kopierbare werden übersprungen und gemeldet. */
  const all = (): { copies: T[]; skipped: SkippedRecord[] } => {
    const copies: T[] = [];
    const skipped: SkippedRecord[] = [];
    for (const record of records.values()) {
      const c = clone(record);
      if (c.ok) copies.push(c.value);
      else skipped.push({ id: record.id, message: c.error.message });
    }
    return { copies, skipped };
  };
  return {
    save: (record: T): Promise<Result<void, StorageError>> => {
      const copy = clone(record);
      if (!copy.ok) return Promise.resolve(copy);
      const checked = validate(copy.value, record.id);
      if (!checked.ok) return Promise.resolve(checked);
      records.set(record.id, checked.value);
      return Promise.resolve(ok(undefined));
    },
    get: (id: string): Promise<Result<T, StorageError>> => {
      const record = records.get(id);
      return Promise.resolve(
        record === undefined
          ? err({ code: 'NOT_FOUND', message: `Das Spiel „${id}“ wurde nicht gefunden.` })
          : clone(record),
      );
    },
    unfinished: (): { latest: T | null; skipped: SkippedRecord[] } => {
      const { copies, skipped } = all();
      const latest = copies
        .filter((r) => r.finishedAt === null && r.abortedAt === null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      return { latest: latest ?? null, skipped };
    },
    finished: (): { list: T[]; skipped: SkippedRecord[] } => {
      const { copies, skipped } = all();
      const list = copies
        .filter((r) => r.finishedAt !== null)
        .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? ''));
      return { list, skipped };
    },
  };
}

/** Repositories im Arbeitsspeicher für App-Tests; speichert und liefert Kopien wie ein echter Speicher. */
export function createInMemoryStore(): InMemoryStore {
  const players = new Map<string, Player>();
  const matches = createRecords(validateStoredMatch);
  const games = createRecords(validateStoredGame);
  let settings: Settings | null = null;

  return {
    settings: {
      load: () => Promise.resolve(ok(settings === null ? null : { ...settings })),
      save: (s) => {
        const checked = validateSettings(settingsRecord(s));
        if (checked.ok) settings = checked.value;
        return Promise.resolve(checked.ok ? ok(undefined) : checked);
      },
    },
    players: {
      list: () =>
        Promise.resolve(
          ok([...players.values()].map((p) => ({ ...p })).sort((a, b) => a.createdAt.localeCompare(b.createdAt))),
        ),
      save: (p) => {
        players.set(p.id, { ...p });
        return Promise.resolve(ok(undefined));
      },
    },
    matches: {
      save: matches.save,
      get: matches.get,
      findUnfinished: () => {
        const { latest, skipped } = matches.unfinished();
        return Promise.resolve(ok({ match: latest, skipped }));
      },
      listFinished: () => {
        const { list, skipped } = matches.finished();
        return Promise.resolve(ok({ matches: list, skipped }));
      },
    },
    games: {
      save: games.save,
      get: games.get,
      findUnfinished: () => {
        const { latest, skipped } = games.unfinished();
        return Promise.resolve(ok({ game: latest, skipped }));
      },
      listFinished: () => {
        const { list, skipped } = games.finished();
        return Promise.resolve(ok({ games: list, skipped }));
      },
    },
  };
}
