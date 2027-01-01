import { suggestCheckout } from '../core/checkout';
import { dartLabel, type Dart } from '../core/dart';
import type { AroundTheClockState, ClockField } from '../core/games/aroundTheClock';
import type { Bobs27State } from '../core/games/bobs27';
import type { CheckInConfig, CheckInState } from '../core/games/checkIn';
import { CRICKET_NUMBERS, isClosed, type CricketState } from '../core/games/cricket';
import { DOUBLES_IN_ORDER, type DoublesConfig, type DoublesState, type DoubleTally } from '../core/games/doubles';
import { gameState, type GameConfig } from '../core/games/game';
import { LADDER_VISITS_PER_ROUND, type LadderConfig, type LadderState } from '../core/games/ladder';
import { compareToRecord, trainingResult, type RecordComparison, type TrainingType } from '../core/games/record';
import type { ScoringConfig, ScoringState } from '../core/games/scoring';
import { DARTS_PER_VISIT } from '../core/games/visits';
import { participantName } from './participants';
import type { Player, Settings, StoredGame } from './ports';

const NONE = '—';

export interface LabelledValue {
  label: string;
  value: string;
}

export interface TrainingView {
  type: TrainingType;
  playerName: string;
  /** Überschrift über dem Ergebnis. */
  heading: string;
  /** Das Wichtigste groß: die Zielzahl oder die Punkte, am Ende das Ergebnis. */
  headline: LabelledValue;
  values: LabelledValue[];
  /** Darts der zuletzt begonnenen Aufnahme; bei Übungen mit festem Ziel ✓ und ✗. */
  visit: string[];
  /** Warum der Rest gesprungen ist, bis zum nächsten Dart. */
  visitEnd: 'Bust' | 'Gecheckt!' | null;
  /** Checkout-Vorschlag, leer ohne möglichen Checkout; `null` bei Übungen ohne Vorschläge. */
  suggestion: string | null;
  /** Nach dem Doppel-Training und Bob's 27 Treffer je Doppel, sonst leer. */
  breakdown: LabelledValue[];
  isBotTurn: false;
  over: boolean;
  /** Ergebnis für den Rekordvergleich; `null`, solange das Training läuft. */
  result: number | null;
}

export interface CricketPlayerView {
  name: string;
  isBot: boolean;
  points: number;
  visit: string[];
  dartsThrown: number;
  /** Anzahl geschlossener Zahlen. */
  closed: number;
  /** Treffer pro Aufnahme, eine Nachkommastelle. */
  marksPerRound: string;
}

export interface CricketView {
  type: 'cricket';
  players: CricketPlayerView[];
  /** Je Zahl die Treffer (0 bis 3) aller Spieler; `dead`: alle haben sie zu. */
  rows: { label: string; marks: number[]; dead: boolean }[];
  currentPlayer: number;
  /** Die laufende Aufnahme; bis zum ersten Dart die des vorigen Spielers, damit man sie noch sieht. */
  shownVisit: { name: string; darts: string[] };
  isBotTurn: boolean;
  over: boolean;
  winnerName: string | null;
}

export type GameView = TrainingView | CricketView;

const TITLES: Readonly<Record<GameConfig['type'], string>> = {
  aroundTheClock: 'Around the Clock',
  doubles: 'Doppel-Training',
  checkIn: 'Check-in-Training',
  bobs27: "Bob's 27",
  ladder: '121er-Leiter',
  scoring: 'Punkte-Training',
  cricket: 'Cricket',
};

export const CLOCK_FIELD_NAMES: Readonly<Record<ClockField, string>> = {
  any: 'Jedes Feld zählt',
  double: 'Nur Double',
  triple: 'Nur Triple',
};

const CLOCK_PREFIX: Readonly<Record<ClockField, string>> = { any: '', double: 'D', triple: 'T' };

export const DOUBLES_ORDER_NAMES: Readonly<Record<DoublesConfig['order'], string>> = {
  sequence: 'Der Reihe nach',
  random: 'Zufällig',
};

const POINTS = { one: 'Punkt', many: 'Punkte', dative: 'Punkten' };

/** Einheit in Einzahl, Mehrzahl und Mehrzahl im Dativ („bei 5 Treffern“). */
const RESULT_UNITS: Readonly<Record<Exclude<TrainingType, 'ladder'>, { one: string; many: string; dative: string }>> = {
  aroundTheClock: { one: 'Dart', many: 'Darts', dative: 'Darts' },
  doubles: { one: 'Treffer', many: 'Treffer', dative: 'Treffern' },
  checkIn: { one: 'Check-in', many: 'Check-ins', dative: 'Check-ins' },
  bobs27: POINTS,
  scoring: POINTS,
};

/** „D16“, für die 25 „Bull“. */
export function doubleName(number: number): string {
  return number === 25 ? 'Bull' : `D${String(number)}`;
}

export function gameTitle(type: GameConfig['type']): string {
  return TITLES[type];
}

export function summarizeGameConfig(config: GameConfig): string {
  switch (config.type) {
    case 'aroundTheClock':
      return CLOCK_FIELD_NAMES[config.field];
    case 'doubles':
      return `${DOUBLES_ORDER_NAMES[config.order]} · ${String(config.dartsPerDouble)} Darts pro Doppel`;
    case 'checkIn':
      return `${doubleName(config.target)} · ${String(config.attempts)} Versuche`;
    case 'bobs27':
      return 'D1 bis D20 und Bull';
    case 'ladder':
      return `${String(config.rounds)} Versuche`;
    case 'scoring':
      return `Triple ${String(config.target)} · ${String(config.visits)} Aufnahmen`;
    case 'cricket':
      return '15 bis 20 und Bull';
  }
}

/** Ergebnis mit Einheit, z. B. „45 Darts“, „550 Punkte“ oder „122er-Finish“. */
export function formatResult(type: TrainingType, result: number): string {
  if (type === 'ladder') return result === 0 ? 'Kein Checkout' : `${String(result)}er-Finish`;
  const { one, many } = RESULT_UNITS[type];
  return `${String(result)} ${result === 1 ? one : many}`;
}

function describeLadderRecord(comparison: RecordComparison, old: string, record: number): string {
  if (comparison === 'better') {
    return record === 0
      ? 'Neuer Rekord! Bisher hattest du noch keinen Checkout.'
      : `Neuer Rekord! Bisher war es ein ${old}.`;
  }
  if (record === 0) return 'Auch diesmal kein Checkout.';
  return comparison === 'equal' ? `Rekord eingestellt: ${old}.` : `Dein Rekord bleibt ein ${old}.`;
}

/** Einordnung eines Ergebnisses gegenüber dem bisherigen Rekord (`null` = noch keiner). */
export function describeRecord(type: TrainingType, result: number, record: number | null): string {
  if (record === null) {
    return result === 0
      ? 'Dein erstes Ergebnis mit diesen Regeln.'
      : 'Dein erstes Ergebnis. Das ist jetzt dein Rekord.';
  }
  const old = formatResult(type, record);
  const comparison = compareToRecord(type, result, record);
  if (type === 'ladder') return describeLadderRecord(comparison, old, record);
  if (comparison === 'better') return `Neuer Rekord! Bisher ${record === 1 ? 'war' : 'waren'} es ${old}.`;
  // Noch einmal gar nichts zu treffen ist kein eingestellter Rekord.
  if (comparison === 'equal' && result !== 0) return `Rekord eingestellt: ${old}.`;
  return `Dein Rekord bleibt bei ${record === 1 ? old : `${String(record)} ${RESULT_UNITS[type].dative}`}.`;
}

function percent(rate: number): string {
  return `${String(Math.round(rate * 100))} %`;
}

/** Anteil in Prozent, „—“ ohne Versuche. */
function rate(hits: number, of: number): string {
  return of === 0 ? NONE : percent(hits / of);
}

/** Eingegeben wird nur „Getroffen“ oder „Daneben“; ein Miss ist hier jeder Dart neben dem Ziel. */
function attemptMark(d: Dart): string {
  return d.kind === 'miss' ? '✗' : '✓';
}

function visitLabel(d: Dart): string {
  return d.kind === 'miss' ? '0' : dartLabel(d);
}

type TrainingDetails = Pick<TrainingView, 'headline' | 'values' | 'visit' | 'breakdown'> &
  Partial<Pick<TrainingView, 'heading' | 'suggestion' | 'visitEnd'>>;

function hitsPerDouble(tallies: readonly DoubleTally[]): LabelledValue[] {
  return tallies.map((d) => ({ label: doubleName(d.number), value: `${String(d.hits)}/${String(d.darts)}` }));
}

function clockDetails(state: AroundTheClockState, field: ClockField): TrainingDetails {
  const darts = String(state.dartsThrown);
  return {
    headline:
      state.target === null
        ? { label: 'Darts', value: darts }
        : { label: 'Ziel', value: `${CLOCK_PREFIX[field]}${String(state.target)}` },
    values: [
      { label: 'Geschafft', value: `${String(state.hits)}/20` },
      { label: 'Darts', value: darts },
      { label: 'Trefferquote', value: rate(state.hits, state.dartsThrown) },
    ],
    visit: state.currentVisit.map(attemptMark),
    breakdown: [],
  };
}

function doublesDetails(state: DoublesState, config: DoublesConfig): TrainingDetails {
  const { target, over } = state;
  const hits = { label: 'Treffer', value: String(state.hits) };
  const hitRate = { label: 'Trefferquote', value: rate(state.hits, state.dartsThrown) };
  return {
    headline: target === null ? hits : { label: 'Ziel', value: doubleName(target) },
    values: over
      ? [hits, hitRate, { label: 'Darts', value: String(state.dartsThrown) }]
      : [
          { label: 'Doppel', value: `${String(state.position)}/${String(config.sequence.length)}` },
          { label: 'Dart', value: `${String(state.dartsAtTarget + 1)}/${String(config.dartsPerDouble)}` },
          hits,
          hitRate,
        ],
    visit: state.currentVisit.map(attemptMark),
    breakdown: over ? hitsPerDouble(state.perDouble) : [],
  };
}

function checkInDetails(state: CheckInState, config: CheckInConfig): TrainingDetails {
  const { over, checkIns } = state;
  const attempts = String(config.attempts);
  const firstDart = { label: 'Mit dem 1. Dart', value: String(state.firstDartHits) };
  const hitRate = { label: 'Quote', value: rate(checkIns, over ? config.attempts : state.attempt - 1) };
  return {
    headline: over
      ? { label: 'Check-ins', value: String(checkIns) }
      : { label: 'Ziel', value: doubleName(config.target) },
    values: over
      ? [
          { label: 'Check-ins', value: `${String(checkIns)}/${attempts}` },
          firstDart,
          hitRate,
          { label: 'Darts', value: String(state.dartsThrown) },
        ]
      : [
          { label: 'Versuch', value: `${String(state.attempt)}/${attempts}` },
          { label: 'Check-ins', value: String(checkIns) },
          firstDart,
          hitRate,
        ],
    visit: state.currentVisit.map(attemptMark),
    breakdown: [],
  };
}

function bobs27Details(state: Bobs27State): TrainingDetails {
  const { target, over, eliminated } = state;
  const position = `${String(state.position)}/${String(DOUBLES_IN_ORDER.length)}`;
  const last = doubleName(state.perDouble.at(-1)?.number ?? 1);
  const hits = { label: 'Treffer', value: String(state.hits) };
  const hitRate = { label: 'Trefferquote', value: rate(state.hits, state.dartsThrown) };
  return {
    ...(eliminated ? { heading: `Ausgeschieden bei ${last}` } : {}),
    headline:
      target === null
        ? { label: 'Punkte', value: String(Math.max(0, state.points)) }
        : { label: 'Ziel', value: doubleName(target) },
    values: over
      ? [
          { label: 'Letztes Doppel', value: `${last} (${position})` },
          hits,
          hitRate,
          { label: 'Darts', value: String(state.dartsThrown) },
        ]
      : [{ label: 'Punkte', value: String(state.points) }, { label: 'Doppel', value: position }, hits, hitRate],
    visit: state.currentVisit.map(attemptMark),
    breakdown: over ? hitsPerDouble(state.perDouble) : [],
  };
}

const LADDER_VISIT_ENDS = { bust: 'Bust', checkout: 'Gecheckt!' } as const;

function ladderSuggestion({ remaining, dartsInVisit }: LadderState, preferredDouble: number | null): string {
  const dartsLeft = (DARTS_PER_VISIT - dartsInVisit) as 1 | 2 | 3;
  return suggestCheckout(remaining, dartsLeft, 'double', preferredDouble)?.map(dartLabel).join(' ') ?? '';
}

function ladderDetails(state: LadderState, config: LadderConfig, settings: GameViewSettings): TrainingDetails {
  const { checkouts, roundsPlayed, over } = state;
  const rounds = String(config.rounds);
  const visit = state.currentVisit.map(visitLabel);
  if (over) {
    const best = { label: 'Höchstes Finish', value: state.best === null ? NONE : String(state.best) };
    return {
      ...(state.best === null ? { heading: 'Kein Checkout' } : {}),
      headline: best,
      values: [
        best,
        { label: 'Gecheckt', value: `${String(checkouts)}/${rounds}` },
        { label: 'Quote', value: rate(checkouts, roundsPlayed) },
        { label: 'Darts', value: String(state.dartsThrown) },
      ],
      visit,
      breakdown: [],
    };
  }
  const checkoutRate = roundsPlayed === 0 ? '' : ` (${rate(checkouts, roundsPlayed)})`;
  return {
    headline: { label: 'Rest', value: String(state.remaining) },
    visitEnd: state.visitEnd === null ? null : LADDER_VISIT_ENDS[state.visitEnd],
    suggestion: ladderSuggestion(state, settings.preferredDouble),
    values: [
      { label: 'Finish', value: String(state.target) },
      { label: 'Versuch', value: `${String(state.round)}/${rounds}` },
      { label: 'Aufnahme', value: `${String(state.visit)}/${String(LADDER_VISITS_PER_ROUND)}` },
      { label: 'Gecheckt', value: `${String(checkouts)}${checkoutRate}` },
    ],
    visit,
    breakdown: [],
  };
}

function scoringDetails(state: ScoringState, config: ScoringConfig): TrainingDetails {
  return {
    headline: { label: 'Punkte', value: String(state.points) },
    values: [
      { label: 'Aufnahme', value: `${String(state.visit)}/${String(config.visits)}` },
      { label: 'Ø pro Aufnahme', value: state.average === null ? NONE : state.average.toFixed(1) },
      {
        label: `T${String(config.target)} getroffen`,
        value: state.tripleRate === null ? NONE : `${String(state.tripleHits)} (${percent(state.tripleRate)})`,
      },
      { label: 'Beste Aufnahme', value: state.bestVisit === null ? NONE : String(state.bestVisit) },
    ],
    visit: state.currentVisit.map(visitLabel),
    breakdown: [],
  };
}

/** Index des Spielers, dessen Aufnahme gezeigt wird. */
function shownPlayer({ players, currentPlayer, currentVisit }: CricketState): number {
  const previous = (currentPlayer + players.length - 1) % players.length;
  const nothingYet = currentVisit.length === 0 && (players[previous]?.dartsThrown ?? 0) > 0;
  return nothingYet ? previous : currentPlayer;
}

function cricketView(stored: StoredGame, state: CricketState, players: readonly Player[]): CricketView {
  const names = stored.participants.map((p) => participantName(p, players));
  const shown = shownPlayer(state);
  return {
    type: 'cricket',
    players: state.players.map((p, i) => ({
      name: names[i] ?? '',
      isBot: stored.participants[i]?.kind === 'bot',
      points: p.points,
      visit: p.lastVisit.map(visitLabel),
      dartsThrown: p.dartsThrown,
      closed: CRICKET_NUMBERS.filter((n) => isClosed(p, n)).length,
      marksPerRound: p.marksPerRound === null ? NONE : p.marksPerRound.toFixed(1),
    })),
    rows: CRICKET_NUMBERS.map((n) => ({
      label: n === 25 ? 'Bull' : String(n),
      marks: state.players.map((p) => p.marks[n]),
      dead: state.players.every((p) => isClosed(p, n)),
    })),
    currentPlayer: state.currentPlayer,
    shownVisit: { name: names[shown] ?? '', darts: (state.players[shown]?.lastVisit ?? []).map(visitLabel) },
    isBotTurn: !state.over && stored.participants[state.currentPlayer]?.kind === 'bot',
    over: state.over,
    winnerName: state.winner === null ? null : (names[state.winner] ?? null),
  };
}

/** Das Lieblingsdoppel gilt für die Checkout-Vorschläge der 121er-Leiter. */
export type GameViewSettings = Pick<Settings, 'preferredDouble'>;

const NO_SETTINGS: GameViewSettings = { preferredDouble: null };

export function buildGameView(
  stored: StoredGame,
  players: readonly Player[],
  settings: GameViewSettings = NO_SETTINGS,
): GameView {
  const state = gameState(stored.game);
  if (state.type === 'cricket') return cricketView(stored, state, players);
  const { config } = stored.game;
  const [participant] = stored.participants;
  const common = {
    playerName: participant === undefined ? '' : participantName(participant, players),
    heading: 'Geschafft!',
    suggestion: null,
    visitEnd: null,
    isBotTurn: false as const,
    over: state.over,
    result: trainingResult(state),
  };
  if (state.type === 'aroundTheClock' && config.type === 'aroundTheClock') {
    return { type: state.type, ...common, ...clockDetails(state, config.field) };
  }
  if (state.type === 'doubles' && config.type === 'doubles') {
    return { type: state.type, ...common, ...doublesDetails(state, config) };
  }
  if (state.type === 'checkIn' && config.type === 'checkIn') {
    return { type: state.type, ...common, ...checkInDetails(state, config) };
  }
  if (state.type === 'bobs27') {
    return { type: state.type, ...common, ...bobs27Details(state) };
  }
  if (state.type === 'ladder' && config.type === 'ladder') {
    return { type: state.type, ...common, ...ladderDetails(state, config, settings) };
  }
  if (state.type === 'scoring' && config.type === 'scoring') {
    return { type: state.type, ...common, ...scoringDetails(state, config) };
  }
  // gameState liefert immer den zum Spiel passenden Zustand.
  throw new Error(`buildGameView: Zustand ${state.type} passt nicht zum Spiel ${config.type}`);
}
