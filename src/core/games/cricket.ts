import type { Dart } from '../dart';
import { DARTS_PER_VISIT } from './visits';

export const CRICKET_NUMBERS = [20, 19, 18, 17, 16, 15, 25] as const;
export type CricketNumber = (typeof CRICKET_NUMBERS)[number];

/** So viele Treffer schließen eine Zahl. */
export const MARKS_TO_CLOSE = 3;

export interface CricketConfig {
  readonly type: 'cricket';
}

export interface CricketPlayer {
  /** Treffer je Zahl, höchstens MARKS_TO_CLOSE. */
  marks: Record<CricketNumber, number>;
  points: number;
  dartsThrown: number;
  /** Treffer, die geschlossen oder gepunktet haben. */
  countedMarks: number;
  /** Zählende Treffer pro drei Darts; `null` vor dem ersten Dart. */
  marksPerRound: number | null;
  /** Die zuletzt begonnene Aufnahme dieses Spielers. */
  lastVisit: Dart[];
}

export interface CricketState {
  type: 'cricket';
  players: CricketPlayer[];
  currentPlayer: number;
  /** Darts der laufenden Aufnahme; leer, sobald der nächste Spieler dran ist. */
  currentVisit: Dart[];
  /** 1-basierte Runde. */
  round: number;
  winner: number | null;
  over: boolean;
}

/** Zugriff auf Spielerlisten; der Index ist durch die Spielerzahl garantiert gültig. */
function at<T>(list: readonly T[], index: number): T {
  return list[index] as T;
}

export function isCricketNumber(n: number): n is CricketNumber {
  return CRICKET_NUMBERS.some((c) => c === n);
}

export function isClosed(player: CricketPlayer, n: CricketNumber): boolean {
  return player.marks[n] >= MARKS_TO_CLOSE;
}

/** Kann `playerIndex` auf `n` punkten, sobald er sie zu hat? Ja, solange ein Gegner sie offen hat. */
export function isOpenForOpponent(players: readonly CricketPlayer[], playerIndex: number, n: CricketNumber): boolean {
  return players.some((p, i) => i !== playerIndex && !isClosed(p, n));
}

function newPlayer(): CricketPlayer {
  return {
    marks: { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 },
    points: 0,
    dartsThrown: 0,
    countedMarks: 0,
    marksPerRound: null,
    lastVisit: [],
  };
}

function scoreDart(players: readonly CricketPlayer[], playerIndex: number, dart: Dart): void {
  if (dart.kind === 'miss' || !isCricketNumber(dart.number)) return;
  const player = at(players, playerIndex);
  const n = dart.number;
  const closing = Math.min(dart.multiplier, MARKS_TO_CLOSE - player.marks[n]);
  const extra = isOpenForOpponent(players, playerIndex, n) ? dart.multiplier - closing : 0;
  player.marks[n] += closing;
  player.points += extra * n;
  player.countedMarks += closing + extra;
}

function hasWon(players: readonly CricketPlayer[], playerIndex: number): boolean {
  const player = at(players, playerIndex);
  return (
    CRICKET_NUMBERS.every((n) => isClosed(player, n)) && players.every((other) => player.points >= other.points)
  );
}

export function cricketState(playerCount: number, darts: readonly Dart[]): CricketState {
  const players = Array.from({ length: playerCount }, newPlayer);
  let currentPlayer = 0;
  let currentVisit: Dart[] = [];
  let round = 1;
  let winner: number | null = null;

  for (const dart of darts) {
    const player = at(players, currentPlayer);
    currentVisit = [...currentVisit, dart];
    player.lastVisit = currentVisit;
    player.dartsThrown += 1;
    scoreDart(players, currentPlayer, dart);
    player.marksPerRound = (player.countedMarks / player.dartsThrown) * DARTS_PER_VISIT;
    if (hasWon(players, currentPlayer)) {
      winner = currentPlayer;
      break;
    }
    if (currentVisit.length === DARTS_PER_VISIT) {
      currentVisit = [];
      currentPlayer = (currentPlayer + 1) % playerCount;
      if (currentPlayer === 0) round += 1;
    }
  }

  return { type: 'cricket', players, currentPlayer, currentVisit, round, winner, over: winner !== null };
}
