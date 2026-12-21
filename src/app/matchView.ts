import { dartLabel } from '../core/dart';
import { suggestCheckout } from '../core/checkout';
import { computeMatchStats, type PlayerMatchStats } from '../core/stats/matchStats';
import { computeState, type X01Config } from '../core/x01/match';
import type { Participant, Player, StoredMatch } from './ports';

export const UNKNOWN_PLAYER_NAME = 'Unbekannter Spieler';

export interface ParticipantView {
  name: string;
  remaining: number;
  legsWon: number;
  setsWon: number;
  /** Ungerundeter 3-Dart-Average; die UI rundet nur für die Anzeige. */
  average: number;
  isBot: boolean;
}

export interface LastVisitView {
  playerIndex: number;
  /** `null` bei Summeneingabe. */
  labels: string[] | null;
  total: number;
  bust: boolean;
}

export interface MatchView {
  participants: ParticipantView[];
  currentPlayer: number;
  /** Darts der laufenden Aufnahme. */
  currentVisit: string[];
  dartsLeft: 1 | 2 | 3;
  /** Vorschlag für den aktiven Spieler; `null`, wenn keiner möglich ist. */
  checkout: string[] | null;
  isBotTurn: boolean;
  /**
   * Kann der aktive Spieler mit dem Rest zu Beginn seiner Aufnahme in dieser Aufnahme beenden
   * (Out-Modus und Double-In berücksichtigt)? `false`, wenn das Spiel vorbei ist.
   */
  canFinish: boolean;
  winnerIndex: number | null;
  lastVisit: LastVisitView | null;
  configSummary: string;
  /** Sets nur anzeigen, wenn mehr als ein Set zum Sieg nötig ist. */
  showSets: boolean;
  stats: PlayerMatchStats[];
}

const OUT_NAMES = { double: 'Double-Out', single: 'Single-Out', master: 'Master-Out' } as const;
const DARTS_PER_VISIT = 3;

function plural(n: number, singular: string, pluralForm: string): string {
  return `${String(n)} ${n === 1 ? singular : pluralForm}`;
}

export function summarizeConfig(c: X01Config): string {
  const parts: string[] = [String(c.startScore)];
  if (c.inMode === 'double') parts.push('Double-In');
  parts.push(OUT_NAMES[c.outMode]);
  const legs = plural(c.legsToWinSet, 'Leg', 'Legs');
  parts.push(
    c.setsToWinMatch > 1
      ? `First to ${plural(c.setsToWinMatch, 'Set', 'Sets')} (je ${legs})`
      : `First to ${legs}`,
  );
  return parts.join(' · ');
}

function participantName(p: Participant, players: readonly Player[]): string {
  if (p.kind === 'bot') return p.name;
  return players.find((x) => x.id === p.playerId)?.name ?? UNKNOWN_PLAYER_NAME;
}

/** Kann der aktive Spieler vom Stand zu Beginn seiner laufenden Aufnahme aus beenden? */
function canFinishFromVisitStart(stored: StoredMatch, current: number, dartsInVisit: number): boolean {
  const { match } = stored;
  const start = computeState(
    dartsInVisit === 0 ? match : { ...match, events: match.events.slice(0, match.events.length - dartsInVisit) },
  );
  return (
    start.hasDoubledIn[current] === true &&
    suggestCheckout(start.remaining[current] ?? 0, DARTS_PER_VISIT, match.config.outMode) !== null
  );
}

/** Bereitet ein gespeichertes Spiel für die Anzeige auf (rein, ohne Seiteneffekte). */
export function buildMatchView(stored: StoredMatch, players: Player[]): MatchView {
  const { config } = stored.match;
  const state = computeState(stored.match);
  const stats = computeMatchStats(state, config);
  const current = state.currentPlayer;
  const dartsLeft = (DARTS_PER_VISIT - state.currentVisitDarts.length) as 1 | 2 | 3;
  const over = state.winner !== null;
  const doubledIn = state.hasDoubledIn[current] === true;
  const suggestion =
    over || !doubledIn ? null : suggestCheckout(state.remaining[current] ?? 0, dartsLeft, config.outMode);
  const canFinish = !over && canFinishFromVisitStart(stored, current, state.currentVisitDarts.length);
  const last = state.visits[state.visits.length - 1];

  return {
    participants: stored.participants.map((p, i) => ({
      name: participantName(p, players),
      remaining: state.remaining[i] ?? 0,
      legsWon: state.legsWon[i] ?? 0,
      setsWon: state.setsWon[i] ?? 0,
      average: stats[i]?.threeDartAverage ?? 0,
      isBot: p.kind === 'bot',
    })),
    currentPlayer: current,
    currentVisit: state.currentVisitDarts.map(dartLabel),
    dartsLeft,
    checkout: suggestion === null ? null : suggestion.map(dartLabel),
    canFinish,
    isBotTurn: !over && stored.participants[current]?.kind === 'bot',
    winnerIndex: state.winner,
    lastVisit:
      last === undefined
        ? null
        : {
            playerIndex: last.playerIndex,
            labels: last.darts === null ? null : last.darts.map(dartLabel),
            total: last.total,
            bust: last.bust,
          },
    configSummary: summarizeConfig(config),
    showSets: config.setsToWinMatch > 1,
    stats,
  };
}
