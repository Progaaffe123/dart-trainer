import { err, ok } from '../core/result';
import type { MatchRepository, PlayerRepository, StoredMatch, Player } from './ports';

export interface InMemoryStore {
  players: PlayerRepository;
  matches: MatchRepository;
}

/** Repositories im Arbeitsspeicher für App-Tests; speichert und liefert Kopien wie ein echter Speicher. */
export function createInMemoryStore(): InMemoryStore {
  const players = new Map<string, Player>();
  const matches = new Map<string, StoredMatch>();
  const allMatches = (): StoredMatch[] => [...matches.values()].map((m) => structuredClone(m));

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
        matches.set(m.id, structuredClone(m));
        return Promise.resolve(ok(undefined));
      },
      get: (id) => {
        const m = matches.get(id);
        return Promise.resolve(
          m === undefined ? err({ code: 'NOT_FOUND', message: `Das Spiel „${id}“ wurde nicht gefunden.` }) : ok(structuredClone(m)),
        );
      },
      findUnfinished: () => {
        const latest = allMatches()
          .filter((m) => m.finishedAt === null)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        return Promise.resolve(ok(latest ?? null));
      },
      listFinished: () =>
        Promise.resolve(
          ok(
            allMatches()
              .filter((m) => m.finishedAt !== null)
              .sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')),
          ),
        ),
    },
  };
}
