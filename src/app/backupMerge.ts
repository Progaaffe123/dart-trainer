import type { DataSet, Participant, Player } from './ports';

export interface MergeSummary {
  playersAdded: number;
  gamesAdded: number;
  /** Auf dem Gerät vorhanden, die Sicherung hat aber den neueren Stand. */
  gamesUpdated: number;
  /** Auf dem Gerät gleich alt oder neuer; bleibt unverändert. */
  gamesKept: number;
  settingsTaken: boolean;
}

export interface MergePlan {
  /** Nur die Datensätze, die geschrieben werden müssen; gelöscht wird nie etwas. */
  write: DataSet;
  summary: MergeSummary;
}

interface GameRecord {
  id: string;
  updatedAt: string;
  participants: Participant[];
}

const nameKey = (p: Player): string => p.name.trim().toLocaleLowerCase('de');

/**
 * Ordnet jedem Spieler der Sicherung eine id auf dem Gerät zu. Gleicher Name heißt gleiche Person:
 * iPhone und iPad haben je einen eigenen „Andy“, dessen Spiele zusammengehören.
 */
function mergePlayers(current: readonly Player[], incoming: readonly Player[]) {
  const ids = new Set(current.map((p) => p.id));
  const idByName = new Map(current.map((p) => [nameKey(p), p.id]));
  const idFor = new Map<string, string>();
  const added: Player[] = [];
  for (const player of incoming) {
    if (ids.has(player.id)) continue;
    const sameName = idByName.get(nameKey(player));
    if (sameName !== undefined) {
      idFor.set(player.id, sameName);
      continue;
    }
    added.push(player);
    ids.add(player.id);
    idByName.set(nameKey(player), player.id);
  }
  return { added, idFor };
}

/** `false` auch bei unlesbarem Datum: Im Zweifel bleibt der Stand des Geräts. */
function isNewer(a: GameRecord, b: GameRecord): boolean {
  return Date.parse(a.updatedAt) > Date.parse(b.updatedAt);
}

function mergeGames<T extends GameRecord>(
  current: readonly T[],
  incoming: readonly T[],
  idFor: ReadonlyMap<string, string>,
) {
  const existing = new Map(current.map((g) => [g.id, g]));
  const write = new Map<string, T>();
  const kept = new Set<string>();
  for (const game of incoming) {
    const known = write.get(game.id) ?? existing.get(game.id);
    if (known !== undefined && !isNewer(game, known)) {
      if (!write.has(game.id)) kept.add(game.id);
      continue;
    }
    kept.delete(game.id);
    write.set(game.id, {
      ...game,
      participants: game.participants.map((p) =>
        p.kind === 'human' ? { ...p, playerId: idFor.get(p.playerId) ?? p.playerId } : p,
      ),
    });
  }
  const updated = [...write.keys()].filter((id) => existing.has(id)).length;
  return { write: [...write.values()], added: write.size - updated, updated, kept: kept.size };
}

/** Führt eine Sicherung mit den Daten des Geräts zusammen. */
export function mergeData(current: DataSet, incoming: DataSet): MergePlan {
  const players = mergePlayers(current.players, incoming.players);
  const matches = mergeGames(current.matches, incoming.matches, players.idFor);
  const games = mergeGames(current.games, incoming.games, players.idFor);
  const settings = current.settings === null ? incoming.settings : null;
  return {
    write: { players: players.added, matches: matches.write, games: games.write, settings },
    summary: {
      playersAdded: players.added.length,
      gamesAdded: matches.added + games.added,
      gamesUpdated: matches.updated + games.updated,
      gamesKept: matches.kept + games.kept,
      settingsTaken: settings !== null,
    },
  };
}

export function changesNothing(s: MergeSummary): boolean {
  return s.playersAdded + s.gamesAdded + s.gamesUpdated === 0 && !s.settingsTaken;
}
