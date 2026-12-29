import type { DataSet, Participant, Player } from './ports';

export interface MergeSummary {
  playersAdded: number;
  gamesAdded: number;
  /** Auf dem Gerät vorhanden, die Sicherung hat aber den weiteren Stand. */
  gamesUpdated: number;
  /** Auf dem Gerät vorhanden, dort aber unlesbar; die Sicherung stellt sie wieder her. */
  gamesRepaired: number;
  /** Auf dem Gerät gleich weit oder weiter; bleibt unverändert. */
  gamesKept: number;
  /** Auf Gerät und in der Sicherung verschieden weitergespielt; der Stand des Geräts bleibt. */
  gamesDiverged: number;
  /** Übernommene Spiele, zu denen weder Sicherung noch Gerät den Spieler kennen. */
  gamesWithoutPlayer: number;
  /** Namen der Spieler, deren Spiele einem gleichnamigen Spieler des Geräts zugeordnet werden. */
  playersMatched: string[];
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
  finishedAt: string | null;
  abortedAt: string | null;
  participants: Participant[];
}

const nameKey = (p: Player): string => p.name.trim().toLocaleLowerCase('de');

/**
 * Ordnet jedem Spieler der Sicherung eine id auf dem Gerät zu. Gleicher Name heißt gleiche Person:
 * iPhone und iPad haben je einen eigenen „Andy“, dessen Spiele zusammengehören.
 */
function mergePlayers(current: readonly Player[], incoming: readonly Player[]) {
  const ids = new Set(current.map((p) => p.id));
  const byName = new Map(current.map((p) => [nameKey(p), p]));
  const idFor = new Map<string, string>();
  const added: Player[] = [];
  const matched: string[] = [];
  for (const player of incoming) {
    if (ids.has(player.id)) continue;
    const sameName = byName.get(nameKey(player));
    if (sameName !== undefined) {
      idFor.set(player.id, sameName.id);
      matched.push(sameName.name);
      continue;
    }
    added.push(player);
    ids.add(player.id);
    byName.set(nameKey(player), player);
  }
  return { added, matched, idFor, known: ids };
}

/** Ist `log` der Anfang von `longer` (oder gleich)? Dann geht beim Ersetzen kein Dart verloren. */
function isStartOf(log: readonly unknown[], longer: readonly unknown[]): boolean {
  return log.length <= longer.length && log.every((e, i) => JSON.stringify(e) === JSON.stringify(longer[i]));
}

type Verdict = 'replace' | 'keep' | 'diverged';

/**
 * Der Stand des Geräts weicht nur, wenn dabei kein Dart und kein Ergebnis verloren geht: Die
 * Sicherung muss sein Protokoll fortsetzen und neuer sein. Ein beendetes Spiel zählt mehr als ein
 * abgebrochenes, auch wenn später abgebrochen wurde. Im Zweifel (auch bei unlesbarem Datum) bleibt der Stand.
 */
function compare<T extends GameRecord>(known: T, incoming: T, logOf: (g: T) => readonly unknown[]): Verdict {
  if (!isStartOf(logOf(known), logOf(incoming))) {
    return isStartOf(logOf(incoming), logOf(known)) ? 'keep' : 'diverged';
  }
  if (known.finishedAt !== null && incoming.finishedAt === null) return 'keep';
  if (known.abortedAt !== null && incoming.finishedAt !== null) return 'replace';
  return Date.parse(incoming.updatedAt) > Date.parse(known.updatedAt) ? 'replace' : 'keep';
}

interface MergeContext {
  idFor: ReadonlyMap<string, string>;
  knownPlayers: ReadonlySet<string>;
  /** ids der Datensätze, die auf dem Gerät liegen, aber nicht lesbar sind. */
  unreadable: ReadonlySet<string>;
}

function mergeGames<T extends GameRecord>(
  current: readonly T[],
  incoming: readonly T[],
  logOf: (g: T) => readonly unknown[],
  { idFor, knownPlayers, unreadable }: MergeContext,
) {
  const existing = new Map(current.map((g) => [g.id, g]));
  const write = new Map<string, T>();
  const kept = new Set<string>();
  const diverged = new Set<string>();
  for (const game of incoming) {
    const known = write.get(game.id) ?? existing.get(game.id);
    const verdict = known === undefined ? 'replace' : compare(known, game, logOf);
    if (verdict === 'diverged') diverged.add(game.id);
    if (verdict === 'keep') kept.add(game.id);
    if (verdict !== 'replace') continue;
    write.set(game.id, {
      ...game,
      participants: game.participants.map((p) =>
        p.kind === 'human' ? { ...p, playerId: idFor.get(p.playerId) ?? p.playerId } : p,
      ),
    });
  }
  const written = [...write.values()];
  const updated = written.filter((g) => existing.has(g.id)).length;
  const repaired = written.filter((g) => !existing.has(g.id) && unreadable.has(g.id)).length;
  return {
    write: written,
    updated,
    repaired,
    added: written.length - updated - repaired,
    kept: [...kept].filter((id) => !write.has(id) && !diverged.has(id)).length,
    diverged: diverged.size,
    withoutPlayer: written.filter((g) => g.participants.some((p) => p.kind === 'human' && !knownPlayers.has(p.playerId)))
      .length,
  };
}

/**
 * Führt eine Sicherung mit den Daten des Geräts zusammen; `unreadable` nennt die ids der
 * Datensätze, die auf dem Gerät liegen, aber nicht lesbar sind.
 */
export function mergeData(
  current: DataSet,
  incoming: DataSet,
  unreadable: ReadonlySet<string> = new Set(),
): MergePlan {
  const players = mergePlayers(current.players, incoming.players);
  const context: MergeContext = { idFor: players.idFor, knownPlayers: players.known, unreadable };
  const matches = mergeGames(current.matches, incoming.matches, (m) => m.match.events, context);
  const games = mergeGames(current.games, incoming.games, (g) => g.game.darts, context);
  const settings = current.settings === null ? incoming.settings : null;
  return {
    write: { players: players.added, matches: matches.write, games: games.write, settings },
    summary: {
      playersAdded: players.added.length,
      gamesAdded: matches.added + games.added,
      gamesUpdated: matches.updated + games.updated,
      gamesRepaired: matches.repaired + games.repaired,
      gamesKept: matches.kept + games.kept,
      gamesDiverged: matches.diverged + games.diverged,
      gamesWithoutPlayer: matches.withoutPlayer + games.withoutPlayer,
      playersMatched: players.matched,
      settingsTaken: settings !== null,
    },
  };
}

export function changesNothing(s: MergeSummary): boolean {
  return s.playersAdded + s.gamesAdded + s.gamesUpdated + s.gamesRepaired === 0 && !s.settingsTaken;
}
