import { err, ok, type Result } from '../core/result';
import type { MatchRepository, PlayerRepository, StorageError, StoredMatch, Player } from './ports';
import { validateStoredMatch } from './validateStoredMatch';

export interface InMemoryStore {
  players: PlayerRepository;
  matches: MatchRepository;
}

/** Repositories im Arbeitsspeicher für App-Tests; speichert und liefert Kopien wie ein echter Speicher. */
export function createInMemoryStore(): InMemoryStore {
  const players = new Map<string, Player>();
  const matches = new Map<string, StoredMatch>();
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
  const allMatches = (): Result<StoredMatch[], StorageError> => {
    const out: StoredMatch[] = [];
    for (const m of matches.values()) {
      const c = clone(m);
      if (!c.ok) return c;
      out.push(c.value);
    }
    return ok(out);
  };

  return {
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
        if (!all.ok) return Promise.resolve(all);
        const latest = all.value
          .filter((m) => m.finishedAt === null)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        return Promise.resolve(ok(latest ?? null));
      },
      listFinished: () => {
        const all = allMatches();
        if (!all.ok) return Promise.resolve(all);
        return Promise.resolve(
          ok(
            all.value
              .filter((m) => m.finishedAt !== null)
              .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')),
          ),
        );
      },
    },
  };
}
