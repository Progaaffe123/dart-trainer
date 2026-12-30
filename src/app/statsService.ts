import { gameState, type GameConfig } from '../core/games/game';
import { bestResult, sameConfig, trainingResult, type TrainingType } from '../core/games/record';
import { err, ok, type Result } from '../core/result';
import { gameDoubleTallies, mergeTallies, x01DoubleTallies } from '../core/stats/doubles';
import { gameThrows, mergeThrows, x01Throws, type ThrownDarts } from '../core/stats/hits';
import { computeMatchStats, type PlayerMatchStats } from '../core/stats/matchStats';
import { computeState } from '../core/x01/match';
import type { AppError } from './appError';
import { doubleName, formatResult, gameTitle, summarizeGameConfig, type LabelledValue } from './gameView';
import { hitNotes, hitView, share, type HitView } from './hitView';
import type { GameRepository, MatchRepository, Participant, StoredGame, StoredMatch } from './ports';

/** So viele der letzten Spiele zeigt ein Verlauf. */
export const TREND_GAMES = 30;

export type HitFilter = 'all' | 'x01' | 'cricket' | 'training';

export interface Trend {
  /** Wert über alle Spiele; `null` ohne Daten. */
  overall: number | null;
  /** Je Spiel ein Wert, ältestes zuerst, höchstens TREND_GAMES. */
  points: { date: string; value: number }[];
}

export interface DoubleRate {
  label: string;
  hits: number;
  darts: number;
  /** 0 bis 1. */
  rate: number;
  share: string;
}

export interface PlayerOverview {
  /** Beendete Spiele aller Arten. */
  games: number;
  hits: Record<HitFilter, HitView>;
  average: Trend;
  checkoutRate: Trend;
  /** Bestwerte aus X01; leer ohne X01-Spiel. */
  bests: LabelledValue[];
  /** Geübte Doppel, von D1 bis Bull. */
  doubles: DoubleRate[];
  /** Bestes Ergebnis je Training und Regeln. */
  records: { title: string; rules: string; result: string }[];
  /** So viele beendete Spiele waren nicht lesbar und fehlen hier. */
  skipped: number;
}

/** Alles, was der Spieler in einem Spiel beigetragen hat. */
interface Played<T> {
  stored: T;
  player: number;
}

function playedBy<T extends { participants: Participant[] }>(list: readonly T[], playerId: string): Played<T>[] {
  return list.flatMap((stored) => {
    const player = stored.participants.findIndex((p) => p.kind === 'human' && p.playerId === playerId);
    return player < 0 ? [] : [{ stored, player }];
  });
}

const NONE = '—';
const START_SCORES = [301, 501, 701];
const NO_DARTS: ThrownDarts = { darts: [], unrecorded: 0 };

function x01Darts({ stored, player }: Played<StoredMatch>): ThrownDarts {
  return x01Throws(stored.match)[player] ?? NO_DARTS;
}

function gameDarts({ stored, player }: Played<StoredGame>): ThrownDarts {
  return gameThrows(stored.game)[player] ?? NO_DARTS;
}

function sum(stats: readonly PlayerMatchStats[], pick: (s: PlayerMatchStats) => number): number {
  return stats.reduce((total, s) => total + pick(s), 0);
}

interface MatchRow {
  date: string;
  startScore: number;
  stats: PlayerMatchStats;
}

/** Werte je X01-Spiel; Spiele ohne eigenen Dart fehlen. */
function matchRows(matches: readonly Played<StoredMatch>[]): MatchRow[] {
  return matches.flatMap(({ stored, player }) => {
    const { config } = stored.match;
    const stats = computeMatchStats(computeState(stored.match), config)[player];
    return stats === undefined || stats.dartsThrown === 0
      ? []
      : [{ date: stored.finishedAt ?? stored.updatedAt, startScore: config.startScore, stats }];
  });
}

/** Beide Verläufe; `rows` mit dem ältesten Spiel zuerst. */
function trends(rows: readonly MatchRow[]): Pick<PlayerOverview, 'average' | 'checkoutRate'> {
  const all = rows.map((r) => r.stats);
  const darts = sum(all, (s) => s.dartsThrown);
  // Mit Single-Out gibt es Checkouts ohne Versuche auf Doppel; sie gehören nicht in die Quote.
  const attempted = all.filter((s) => s.checkoutRate !== null);
  const attempts = sum(attempted, (s) => s.checkoutAttempts);
  return {
    average: {
      overall: darts === 0 ? null : (sum(all, (s) => s.pointsScored) / darts) * 3,
      points: rows.map(({ date, stats }) => ({ date, value: stats.threeDartAverage })).slice(-TREND_GAMES),
    },
    checkoutRate: {
      overall: attempts === 0 ? null : sum(attempted, (s) => s.checkoutHits) / attempts,
      points: rows
        .flatMap(({ date, stats }) => (stats.checkoutRate === null ? [] : [{ date, value: stats.checkoutRate }]))
        .slice(-TREND_GAMES),
    },
  };
}

function bests(rows: readonly MatchRow[]): LabelledValue[] {
  if (rows.length === 0) return [];
  const all = rows.map((r) => r.stats);
  const known = (pick: (s: PlayerMatchStats) => number | null, from = all) => from.map(pick).filter((n) => n !== null);
  const highest = (values: number[]) => (values.length === 0 ? NONE : String(Math.max(...values)));
  const times = (pick: (s: PlayerMatchStats) => number) => `${String(sum(all, pick))}×`;
  const bestScoring = known((s) => s.bestLegScoringAverage);
  // Legs sind nur bei gleicher Startpunktzahl vergleichbar.
  const legs = START_SCORES.flatMap((score) => {
    const darts = known(
      (s) => s.bestLegDarts,
      rows.filter((r) => r.startScore === score).map((r) => r.stats),
    );
    return darts.length === 0 ? [] : [{ label: `Bestes Leg ${String(score)}`, value: `${String(Math.min(...darts))} Darts` }];
  });
  return [
    { label: 'Höchste Aufnahme', value: highest(known((s) => s.highestVisit)) },
    { label: 'Höchstes Finish', value: highest(known((s) => s.highestFinish)) },
    { label: 'Bester 3-Dart-Ø', value: Math.max(...all.map((s) => s.threeDartAverage)).toFixed(1) },
    { label: 'Höchster Ø bis 100 (Leg)', value: bestScoring.length === 0 ? NONE : Math.max(...bestScoring).toFixed(1) },
    ...legs,
    { label: '180', value: times((s) => s.count180) },
    { label: '140–179', value: times((s) => s.count140plus) },
    { label: '100–139', value: times((s) => s.count100plus) },
    { label: '60–99', value: times((s) => s.count60plus) },
  ];
}

function records(games: readonly Played<StoredGame>[]): PlayerOverview['records'] {
  const groups: { config: GameConfig; type: TrainingType; results: number[] }[] = [];
  for (const { stored } of games) {
    const { config } = stored.game;
    const result = trainingResult(gameState(stored.game));
    if (config.type === 'cricket' || result === null) continue;
    const group = groups.find((g) => sameConfig(g.config, config));
    if (group === undefined) groups.push({ config, type: config.type, results: [result] });
    else group.results.push(result);
  }
  return groups
    .flatMap(({ config, type, results }) => {
      const best = bestResult(type, results);
      return best === null
        ? []
        : [{ title: gameTitle(type), rules: summarizeGameConfig(config), result: formatResult(type, best) }];
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'de') || a.rules.localeCompare(b.rules, 'de', { numeric: true }));
}

/** Auswertung aller beendeten Spiele eines Spielers. Liest nur, ändert nie etwas. */
export class StatsService {
  constructor(
    private readonly matches: MatchRepository,
    private readonly games: GameRepository,
  ) {}

  async overview(playerId: string): Promise<Result<PlayerOverview, AppError>> {
    const [matchList, gameList] = await Promise.all([this.matches.listFinished(), this.games.listFinished()]);
    if (!matchList.ok) return err({ code: 'STORAGE', error: matchList.error });
    if (!gameList.ok) return err({ code: 'STORAGE', error: gameList.error });

    // Die Listen kommen mit dem neuesten Spiel zuerst.
    const matches = playedBy(matchList.value.matches, playerId).reverse();
    const games = playedBy(gameList.value.games, playerId);
    const cricket = games.filter(({ stored }) => stored.game.config.type === 'cricket');
    const training = games.filter(({ stored }) => stored.game.config.type !== 'cricket');

    const rows = matchRows(matches);
    const x01 = matches.map(x01Darts);
    const other = games.map(gameDarts);
    const notes = (list: readonly Played<StoredGame>[]) => hitNotes(list.map(({ stored }) => stored.game));
    const tallies = mergeTallies([
      ...matches.flatMap(({ stored, player }) => x01DoubleTallies(stored.match, player)),
      ...games.flatMap(({ stored }) => gameDoubleTallies(stored.game)),
    ]);

    return ok({
      games: matches.length + games.length,
      hits: {
        all: hitView(mergeThrows([...x01, ...other]), notes(games)),
        x01: hitView(mergeThrows(x01)),
        cricket: hitView(mergeThrows(cricket.map(gameDarts)), notes(cricket)),
        training: hitView(mergeThrows(training.map(gameDarts)), notes(training)),
      },
      ...trends(rows),
      bests: bests(rows),
      doubles: tallies.map(({ number, hits, darts }) => ({
        label: doubleName(number),
        hits,
        darts,
        rate: hits / darts,
        share: share(hits, darts),
      })),
      records: records(training),
      skipped: matchList.value.skipped.length + gameList.value.skipped.length,
    });
  }
}
