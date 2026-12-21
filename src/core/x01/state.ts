import { createDart, dartScore, isDouble, isTriple, type Dart, type DartError, type Multiplier } from '../dart';
import { err, ok, type Result } from '../result';
import type { OutMode, X01Config } from './config';
import type { X01Error } from './errors';
import { validateVisitTotal, type VisitTotalError } from './visitTotal';

export type X01Event =
  | { readonly type: 'dart'; readonly dart: Dart }
  | {
      readonly type: 'visitTotal';
      readonly total: number;
      readonly dartsThrown: 1 | 2 | 3;
      readonly dartsAtDouble: 0 | 1 | 2 | 3;
    };

export interface VisitRecord {
  playerIndex: number;
  /** `null` bei Summeneingabe. */
  darts: Dart[] | null;
  /** Rohsumme der geworfenen Punkte. */
  total: number;
  /** Tatsächlich abgezogene Punkte (0 bei Bust, ohne Darts vor dem Double-In). */
  scored: number;
  bust: boolean;
  checkout: boolean;
  dartsThrown: number;
  dartsAtDouble: number;
  remainingBefore: number;
  /** 0-basierter Leg-Index innerhalb des Sets. */
  leg: number;
  /** 0-basierter Set-Index. */
  set: number;
}

export interface LegWinner {
  set: number;
  leg: number;
  playerIndex: number;
}

export interface X01State {
  remaining: number[];
  hasDoubledIn: boolean[];
  currentPlayer: number;
  currentVisitDarts: Dart[];
  legsWon: number[];
  setsWon: number[];
  /** 0-basierter Leg-Index innerhalb des aktuellen Sets. */
  legIndex: number;
  setIndex: number;
  visits: VisitRecord[];
  legWinners: LegWinner[];
  winner: number | null;
}

/** Zugriff auf Spielerlisten; der Index ist durch die Spielerzahl garantiert gültig. */
function at<T>(list: readonly T[], index: number): T {
  return list[index] as T;
}

const DART_PER_VISIT = 3;
const BULL_DOUBLE = 50;

interface Visit {
  remainingBefore: number;
  hasDoubledInBefore: boolean;
  total: number;
  scored: number;
  dartsAtDouble: number;
}

/** Interner Arbeitszustand: X01State plus die laufende Aufnahme. */
interface Working extends X01State {
  visit: Visit | null;
}

function isCheckable(remaining: number, outMode: OutMode): boolean {
  switch (outMode) {
    case 'single':
      return false;
    case 'double':
      return (remaining >= 2 && remaining <= 40 && remaining % 2 === 0) || remaining === BULL_DOUBLE;
    case 'master':
      return (
        (remaining >= 2 && remaining <= 40 && remaining % 2 === 0) ||
        (remaining >= 3 && remaining <= 60 && remaining % 3 === 0) ||
        remaining === BULL_DOUBLE
      );
  }
}

function isValidFinish(d: Dart, outMode: OutMode): boolean {
  switch (outMode) {
    case 'single':
      return true;
    case 'double':
      return isDouble(d);
    case 'master':
      return isDouble(d) || isTriple(d);
  }
}

function legStarter(w: X01State, playerCount: number): number {
  return (w.setIndex + w.legIndex) % playerCount;
}

export function initialState(config: X01Config, playerCount: number): X01State {
  return {
    remaining: Array.from({ length: playerCount }, () => config.startScore),
    hasDoubledIn: Array.from({ length: playerCount }, () => config.inMode === 'straight'),
    currentPlayer: 0,
    currentVisitDarts: [],
    legsWon: Array.from({ length: playerCount }, () => 0),
    setsWon: Array.from({ length: playerCount }, () => 0),
    legIndex: 0,
    setIndex: 0,
    visits: [],
    legWinners: [],
    winner: null,
  };
}

function beginVisit(w: Working): Visit {
  w.visit ??= {
    remainingBefore: at(w.remaining, w.currentPlayer),
    hasDoubledInBefore: at(w.hasDoubledIn, w.currentPlayer),
    total: 0,
    scored: 0,
    dartsAtDouble: 0,
  };
  return w.visit;
}

function nextPlayer(w: Working, playerCount: number): void {
  w.currentPlayer = (w.currentPlayer + 1) % playerCount;
}

/** Beendet das Leg für `p`; aktualisiert Legs/Sets/Sieger und bereitet das nächste Leg vor. */
function finishLeg(w: Working, config: X01Config, playerCount: number, p: number): void {
  w.legWinners.push({ set: w.setIndex, leg: w.legIndex, playerIndex: p });
  w.legsWon[p] = at(w.legsWon, p) + 1;
  w.currentVisitDarts = [];
  w.visit = null;
  if (at(w.legsWon, p) >= config.legsToWinSet) {
    w.setsWon[p] = at(w.setsWon, p) + 1;
    w.legsWon = w.legsWon.map(() => 0);
    if (at(w.setsWon, p) >= config.setsToWinMatch) {
      w.winner = p;
      w.currentPlayer = p;
      return;
    }
    w.setIndex += 1;
    w.legIndex = 0;
  } else {
    w.legIndex += 1;
  }
  w.remaining = w.remaining.map(() => config.startScore);
  w.hasDoubledIn = w.hasDoubledIn.map(() => config.inMode === 'straight');
  w.currentPlayer = legStarter(w, playerCount);
}

function closeVisit(
  w: Working,
  config: X01Config,
  playerCount: number,
  record: Omit<VisitRecord, 'playerIndex' | 'remainingBefore' | 'leg' | 'set'>,
  remainingBefore: number,
): void {
  const p = w.currentPlayer;
  w.visits.push({
    playerIndex: p,
    remainingBefore,
    leg: w.legIndex,
    set: w.setIndex,
    ...record,
  });
  if (record.checkout) {
    finishLeg(w, config, playerCount, p);
    return;
  }
  w.currentVisitDarts = [];
  w.visit = null;
  nextPlayer(w, playerCount);
}

function applyDart(w: Working, config: X01Config, playerCount: number, dart: Dart): void {
  const p = w.currentPlayer;
  const visit = beginVisit(w);
  const before = at(w.remaining, p);
  const doubledIn = at(w.hasDoubledIn, p);
  const raw = dartScore(dart);
  const counts = doubledIn || isDouble(dart);
  const after = counts ? before - raw : before;

  if (isCheckable(before, config.outMode)) {
    visit.dartsAtDouble += 1;
  }
  visit.total += raw;
  w.currentVisitDarts.push(dart);

  const checkout = counts && after === 0 && isValidFinish(dart, config.outMode);
  const bust = counts && (after < 0 || (after === 0 && !checkout) || (after === 1 && config.outMode !== 'single'));

  if (bust) {
    w.remaining[p] = visit.remainingBefore;
    w.hasDoubledIn[p] = visit.hasDoubledInBefore;
    closeVisit(
      w,
      config,
      playerCount,
      {
        darts: w.currentVisitDarts,
        total: visit.total,
        scored: 0,
        bust: true,
        checkout: false,
        dartsThrown: w.currentVisitDarts.length,
        dartsAtDouble: visit.dartsAtDouble,
      },
      visit.remainingBefore,
    );
    return;
  }

  if (counts) {
    w.remaining[p] = after;
    w.hasDoubledIn[p] = true;
    visit.scored += raw;
  }
  if (checkout || w.currentVisitDarts.length === DART_PER_VISIT) {
    closeVisit(
      w,
      config,
      playerCount,
      {
        darts: w.currentVisitDarts,
        total: visit.total,
        scored: visit.scored,
        bust: false,
        checkout,
        dartsThrown: w.currentVisitDarts.length,
        dartsAtDouble: visit.dartsAtDouble,
      },
      visit.remainingBefore,
    );
  }
}

function applyVisitTotal(
  w: Working,
  config: X01Config,
  playerCount: number,
  e: Extract<X01Event, { type: 'visitTotal' }>,
): Result<null, VisitTotalError> {
  const p = w.currentPlayer;
  const before = at(w.remaining, p);
  const outcome = validateVisitTotal(
    e.total,
    e.dartsThrown,
    e.dartsAtDouble,
    before,
    config.outMode,
    config.inMode,
    at(w.hasDoubledIn, p),
  );
  if (!outcome.ok) {
    return outcome;
  }
  const { bust, checkout } = outcome.value;
  const base = { darts: null, total: e.total, dartsAtDouble: e.dartsAtDouble };
  if (bust) {
    closeVisit(w, config, playerCount, { ...base, dartsThrown: DART_PER_VISIT, scored: 0, bust, checkout }, before);
    return ok(null);
  }
  w.remaining[p] = before - e.total;
  if (e.total > 0) {
    w.hasDoubledIn[p] = true;
  }
  const dartsThrown = checkout ? e.dartsThrown : DART_PER_VISIT;
  closeVisit(w, config, playerCount, { ...base, dartsThrown, scored: e.total, bust, checkout }, before);
  return ok(null);
}

function apply(w: Working, config: X01Config, playerCount: number, e: X01Event): Result<null, X01Error> {
  if (w.winner !== null) {
    return err({ code: 'MATCH_OVER' });
  }
  if (e.type === 'dart') {
    applyDart(w, config, playerCount, e.dart);
  } else {
    if (w.currentVisitDarts.length > 0) {
      return err({ code: 'VISIT_IN_PROGRESS' });
    }
    return applyVisitTotal(w, config, playerCount, e);
  }
  return ok(null);
}

function toState(w: Working): X01State {
  return {
    remaining: w.remaining,
    hasDoubledIn: w.hasDoubledIn,
    currentPlayer: w.currentPlayer,
    currentVisitDarts: w.currentVisitDarts,
    legsWon: w.legsWon,
    setsWon: w.setsWon,
    legIndex: w.legIndex,
    setIndex: w.setIndex,
    visits: w.visits,
    legWinners: w.legWinners,
    winner: w.winner,
  };
}

export interface MalformedEvent {
  code: 'MALFORMED_EVENT';
}

/** Fehler eines einzelnen Ereignisses: Regelverstoß, ungültiger Dart oder kaputte Struktur. */
export type EventError = X01Error | DartError | MalformedEvent;

const MALFORMED: MalformedEvent = { code: 'MALFORMED_EVENT' };
const MAX_DARTS_PER_VISIT = 3;

function isIntInRange(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}

function checkDart(value: unknown): Result<null, DartError | MalformedEvent> {
  const dart = asRecord(value);
  if (dart === null) {
    return err(MALFORMED);
  }
  if (dart.kind === 'miss') {
    return ok(null);
  }
  const { number, multiplier } = dart;
  if (dart.kind !== 'hit' || typeof number !== 'number' || !isIntInRange(multiplier, 1, MAX_DARTS_PER_VISIT)) {
    return err(MALFORMED);
  }
  const created = createDart(number, multiplier as Multiplier);
  return created.ok ? ok(null) : created;
}

/** Strukturprüfung eines Ereignisses (für gespeicherte Daten, die nicht über addEvent entstanden sind). */
export function checkEventShape(value: unknown): Result<null, DartError | MalformedEvent> {
  const e = asRecord(value);
  if (e === null) {
    return err(MALFORMED);
  }
  if (e.type === 'dart') {
    return checkDart(e.dart);
  }
  const valid =
    e.type === 'visitTotal' &&
    isIntInRange(e.total, 0, Number.MAX_SAFE_INTEGER) &&
    isIntInRange(e.dartsThrown, 1, MAX_DARTS_PER_VISIT) &&
    isIntInRange(e.dartsAtDouble, 0, MAX_DARTS_PER_VISIT);
  return valid ? ok(null) : err(MALFORMED);
}

export interface ReplayFailure {
  eventIndex: number;
  reason: EventError;
}

/**
 * Gemeinsame Anwendungsschleife: wendet `events` der Reihe nach an und bricht beim ersten
 * ungültigen Ereignis ab. Mit `strict` wird zusätzlich die Struktur jedes Ereignisses geprüft.
 */
function applyAll(
  w: Working,
  config: X01Config,
  playerCount: number,
  events: readonly X01Event[],
  strict: boolean,
): ReplayFailure | null {
  for (const [eventIndex, e] of events.entries()) {
    const shape = strict ? checkEventShape(e) : ok(null);
    if (!shape.ok) {
      return { eventIndex, reason: shape.error };
    }
    const applied = apply(w, config, playerCount, e);
    if (!applied.ok) {
      return { eventIndex, reason: applied.error };
    }
  }
  return null;
}

function freshWorking(config: X01Config, playerCount: number): Working {
  return { ...initialState(config, playerCount), visit: null };
}

/**
 * Faltet Ereignisse zu einem Zustand. Erwartet eine validierte Ereignisliste (aufgebaut über
 * newMatch/addEvent/replayMatch); bei einem ungültigen Ereignis endet die Faltung dort.
 */
export function foldEvents(config: X01Config, playerCount: number, events: readonly X01Event[]): X01State {
  const w = freshWorking(config, playerCount);
  applyAll(w, config, playerCount, events, false);
  return toState(w);
}

/** Prüft die gesamte Liste streng (Struktur und Regeln); liefert den Zustand oder das erste Problem. */
export function replayEvents(
  config: X01Config,
  playerCount: number,
  events: readonly X01Event[],
): Result<X01State, ReplayFailure> {
  const w = freshWorking(config, playerCount);
  const failure = applyAll(w, config, playerCount, events, true);
  return failure === null ? ok(toState(w)) : err(failure);
}

/** Prüft, ob `e` auf die bisherigen Ereignisse anwendbar ist. */
export function validateEvent(
  config: X01Config,
  playerCount: number,
  events: readonly X01Event[],
  e: X01Event,
): Result<null, X01Error> {
  const w = freshWorking(config, playerCount);
  applyAll(w, config, playerCount, events, false);
  return apply(w, config, playerCount, e);
}
