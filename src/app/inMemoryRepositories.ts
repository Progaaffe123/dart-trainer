import { err, ok, type Result } from '../core/result';
import type {
  MatchRepository,
  Player,
  PlayerRepository,
  Settings,
  SettingsRepository,
  SkippedRecord,
  StorageError,
  StoredMatch,
} from './ports';
import { settingsRecord, validateSettings } from './validateSettings';
import { validateStoredMatch } from './validateStoredMatch';

export interface InMemoryStore {
  players: PlayerRepository;
  matches: MatchRepository;
  settings: SettingsRepository;
}

/** Repositories im Arbeitsspeicher für App-Tests; speichert und liefert Kopien wie ein echter Speicher. */
export function createInMemoryStore(): InMemoryStore {
  const players = new Map<string, Player>();
  const matches = new Map<string, StoredMatch>();
  let settings: Settings | null = null;
  const clone = (m: StoredMatch): Result<StoredMatch, StorageError> => {
    try {
      return ok(structuredClone(m));
    } catch (e) {
      return err({
        code: 'UNKNOWN',
        message: `Das Spiel konnte nicht kopiert werden: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  };
  /** Kopien aller Spiele; nicht kopierbare werden übersprungen und gemeldet. */
  const allMatches = (): { matches: StoredMatch[]; skipped: SkippedRecord[] } => {
    const copies: StoredMatch[] = [];
    const skipped: SkippedRecord[] = [];
    for (const m of matches.values()) {
      const c = clone(m);
      if (c.ok) copies.push(c.value);
      else skipped.push({ id: m.id, message: c.error.message });
    }
    return { matches: copies, skipped };
  };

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
      save: (m) => {
        const copy = clone(m);
        if (!copy.ok) return Promise.resolve(copy);
        const checked = validateStoredMatch(copy.value, m.id);
        if (!checked.ok) return Promise.resolve(checked);
        matches.set(m.id, checked.value);
        return Promise.resolve(ok(undefined));
      },
      get: (id) => {
        const m = matches.get(id);
        return Promise.resolve(
          m === undefined ? err({ code: 'NOT_FOUND', message: `Das Spiel „${id}“ wurde nicht gefunden.` }) : clone(m),
        );
      },
      findUnfinished: () => {
        const all = allMatches();
        const latest = all.matches
          .filter((m) => m.finishedAt === null && m.abortedAt === null)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        return Promise.resolve(ok({ match: latest ?? null, skipped: all.skipped }));
      },
      listFinished: () => {
        const all = allMatches();
        return Promise.resolve(
          ok({
            matches: all.matches
              .filter((m) => m.finishedAt !== null)
              .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')),
            skipped: all.skipped,
          }),
        );
      },
    },
  };
}
