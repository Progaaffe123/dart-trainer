import { dartLabel, dartScore, type Dart } from '../core/dart';
import { minCheckoutDarts, suggestCheckout } from '../core/checkout';
import { computeMatchStats, legScoringAverage, type PlayerMatchStats } from '../core/stats/matchStats';
import { computeState, type OutMode, type X01Config, type VisitRecord, type X01State } from '../core/x01/match';
import { participantName } from './participants';
import type { Player, Settings, StoredMatch } from './ports';

export interface ParticipantView {
  name: string;
  remaining: number;
  legsWon: number;
  setsWon: number;
  /** Ungerundeter 3-Dart-Average; die UI rundet nur für die Anzeige. */
  average: number;
  /** Ungerundeter Ø bis 100 des gezeigten Legs; `null` ohne Aufnahme über 100 Rest in diesem Leg. */
  scoringAverage: number | null;
  isBot: boolean;
  /**
   * Darts der gezeigten Aufnahme („0“ = Miss): beim aktiven Spieler die laufende, sonst die
   * letzte abgeschlossene. Leer bei Summeneingabe.
   */
  visitDarts: string[];
  /** Geworfene Punkte der gezeigten Aufnahme; `null`, wenn noch nichts geworfen wurde. */
  visitSum: number | null;
  visitBust: boolean;
  /** Geworfene Darts im laufenden Leg. */
  dartsInLeg: number;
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
  /**
   * Mindestanzahl Darts, mit der der Rest zu Beginn der laufenden Aufnahme beendbar ist;
   * `null`, wenn kein Checkout in dieser Aufnahme möglich ist (dann ist `canFinish` false).
   */
  minCheckoutDarts: 1 | 2 | 3 | null;
  outMode: OutMode;
  winnerIndex: number | null;
  configSummary: string;
  /** Sets nur anzeigen, wenn mehr als ein Set zum Sieg nötig ist. */
  showSets: boolean;
  stats: PlayerMatchStats[];
  /** Ø bis 100 je begonnenem Leg und Teilnehmer, erstes Leg zuerst. */
  legAverages: { label: string; averages: (number | null)[] }[];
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

/** Mindestanzahl Darts für einen Checkout vom Stand zu Beginn der laufenden Aufnahme; `null`, wenn keiner möglich ist. */
function minCheckoutDartsFromVisitStart(
  stored: StoredMatch,
  current: number,
  dartsInVisit: number,
): 1 | 2 | 3 | null {
  const { match } = stored;
  const start = computeState(
    dartsInVisit === 0 ? match : { ...match, events: match.events.slice(0, match.events.length - dartsInVisit) },
  );
  if (start.hasDoubledIn[current] !== true) return null;
  const remaining = start.remaining[current] ?? 0;
  return minCheckoutDarts(remaining, match.config.outMode);
}

function visitLabel(d: Dart): string {
  return d.kind === 'miss' ? '0' : dartLabel(d);
}

type VisitView = Pick<ParticipantView, 'visitDarts' | 'visitSum' | 'visitBust' | 'dartsInLeg'>;

function participantVisit(state: X01State, player: number): VisitView {
  const own = state.visits.filter((v) => v.playerIndex === player);
  const inLeg = own
    .filter((v) => v.set === state.setIndex && v.leg === state.legIndex)
    .reduce((sum, v) => sum + v.dartsThrown, 0);
  if (player === state.currentPlayer && state.winner === null) {
    const darts = state.currentVisitDarts;
    return {
      visitDarts: darts.map(visitLabel),
      visitSum: darts.length === 0 ? null : darts.reduce((sum, d) => sum + dartScore(d), 0),
      visitBust: false,
      dartsInLeg: inLeg + darts.length,
    };
  }
  const last = own[own.length - 1];
  return {
    visitDarts: last?.darts?.map(visitLabel) ?? [],
    visitSum: last?.total ?? null,
    visitBust: last?.bust ?? false,
    dartsInLeg: inLeg,
  };
}

function legAverages(state: X01State, config: X01Config): MatchView['legAverages'] {
  const legs = new Map(state.visits.map((v) => [`${String(v.set)}:${String(v.leg)}`, { set: v.set, leg: v.leg }]));
  return [...legs.values()].map(({ set, leg }) => ({
    label: `${config.setsToWinMatch > 1 ? `Set ${String(set + 1)}, ` : ''}Leg ${String(leg + 1)}`,
    averages: state.remaining.map((_, player) => legScoringAverage(state, player, set, leg)),
  }));
}

/** Was aus den Einstellungen in die Anzeige einfließt. */
export type ViewSettings = Pick<Settings, 'preferredDouble'>;

const NO_SETTINGS: ViewSettings = { preferredDouble: null };

/**
 * Bereitet ein gespeichertes Spiel für die Anzeige auf (rein, ohne Seiteneffekte).
 * Das Lieblingsdoppel gilt nur für Vorschläge an Menschen, nie für den Bot.
 */
export function buildMatchView(stored: StoredMatch, players: Player[], settings: ViewSettings = NO_SETTINGS): MatchView {
  const { config } = stored.match;
  const state = computeState(stored.match);
  const stats = computeMatchStats(state, config);
  const current = state.currentPlayer;
  const dartsLeft = (DARTS_PER_VISIT - state.currentVisitDarts.length) as 1 | 2 | 3;
  const over = state.winner !== null;
  const doubledIn = state.hasDoubledIn[current] === true;
  const isBotTurn = !over && stored.participants[current]?.kind === 'bot';
  const preferred = isBotTurn ? null : settings.preferredDouble;
  const suggestion =
    over || !doubledIn ? null : suggestCheckout(state.remaining[current] ?? 0, dartsLeft, config.outMode, preferred);
  const minCheckoutDarts = over ? null : minCheckoutDartsFromVisitStart(stored, current, state.currentVisitDarts.length);

  return {
    participants: stored.participants.map((p, i) => ({
      name: participantName(p, players),
      remaining: state.remaining[i] ?? 0,
      legsWon: state.legsWon[i] ?? 0,
      setsWon: state.setsWon[i] ?? 0,
      average: stats[i]?.threeDartAverage ?? 0,
      scoringAverage: legScoringAverage(state, i, state.setIndex, state.legIndex),
      isBot: p.kind === 'bot',
      ...participantVisit(state, i),
    })),
    currentPlayer: current,
    currentVisit: state.currentVisitDarts.map(dartLabel),
    dartsLeft,
    checkout: suggestion === null ? null : suggestion.map(dartLabel),
    canFinish: minCheckoutDarts !== null,
    minCheckoutDarts,
    outMode: config.outMode,
    isBotTurn,
    winnerIndex: state.winner,
    configSummary: summarizeConfig(config),
    showSets: config.setsToWinMatch > 1,
    stats,
    legAverages: legAverages(state, config),
  };
}

/** Die Aufnahme, mit der das letzte Ereignis ausgecheckt hat; sonst `null`. */
function justCheckedOut(state: X01State): VisitRecord | null {
  const last = state.visits[state.visits.length - 1];
  return last?.checkout === true && state.currentVisitDarts.length === 0 ? last : null;
}

/** Hat mit dem letzten Ereignis ein Bot ausgecheckt? */
export function isBotCheckout(stored: StoredMatch): boolean {
  const last = justCheckedOut(computeState(stored.match));
  return last !== null && stored.participants[last.playerIndex]?.kind === 'bot';
}

/**
 * Momentaufnahme direkt nach einem Checkout: die Gewinner-Aufnahme bleibt mit Rest 0 sichtbar,
 * obwohl der Spielzustand schon beim nächsten Leg bzw. beim Spielende ist. `null`, wenn das
 * letzte Ereignis kein Checkout war.
 */
export function buildCheckoutView(
  stored: StoredMatch,
  players: Player[],
  settings: ViewSettings = NO_SETTINGS,
): MatchView | null {
  const { match } = stored;
  const state = computeState(match);
  const last = justCheckedOut(state);
  if (last === null) return null;

  const winner = last.playerIndex;
  const before = buildMatchView({ ...stored, match: { ...match, events: match.events.slice(0, -1) } }, players, settings);
  const after = buildMatchView(stored, players, settings);
  const dartsInLeg = state.visits
    .filter((v) => v.playerIndex === winner && v.set === last.set && v.leg === last.leg)
    .reduce((sum, v) => sum + v.dartsThrown, 0);

  return {
    ...before,
    // Average, Legs, Sets und Statistik zählen den Checkout bereits mit.
    participants: after.participants.map((p, i) => {
      const earlier = before.participants[i] ?? p;
      const shown =
        i === winner
          ? {
              remaining: 0,
              visitDarts: last.darts?.map(visitLabel) ?? [],
              visitSum: last.total,
              visitBust: false,
              dartsInLeg,
            }
          : {
              remaining: earlier.remaining,
              visitDarts: earlier.visitDarts,
              visitSum: earlier.visitSum,
              visitBust: earlier.visitBust,
              dartsInLeg: earlier.dartsInLeg,
            };
      // Das nächste Leg hat schon begonnen; gezeigt wird noch das beendete.
      return { ...p, scoringAverage: legScoringAverage(state, i, last.set, last.leg), ...shown };
    }),
    currentVisit: [],
    checkout: null,
    canFinish: false,
    minCheckoutDarts: null,
    isBotTurn: false,
    winnerIndex: null,
    stats: after.stats,
    legAverages: after.legAverages,
  };
}
