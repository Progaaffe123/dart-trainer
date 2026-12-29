import { throwAt, type BotSkill } from './bot';
import type { Dart } from './dart';
import {
  CRICKET_NUMBERS,
  isClosed,
  isOpenForOpponent,
  type CricketNumber,
  type CricketPlayer,
  type CricketState,
} from './games/cricket';
import type { Rng } from './rng';

const BULL = 25;

/** Auf das Triple; beim Bull auf die 25, weil sie das größere Feld ist. */
function aimAt(n: CricketNumber): Dart {
  return { kind: 'hit', number: n, multiplier: n === BULL ? 1 : 3 };
}

/**
 * Zielwahl (Zahlen immer von 20 abwärts, zuletzt Bull):
 * 1. Liegt der Bot zurück und kann punkten: auf die höchste Zahl, die er zu und ein Gegner offen hat.
 * 2. Sonst die höchste Zahl schließen, die ihm noch fehlt.
 */
export function chooseCricketTarget(players: readonly CricketPlayer[], playerIndex: number): Dart {
  const me = players[playerIndex];
  if (me === undefined) throw new Error(`chooseCricketTarget: Spieler ${String(playerIndex)} gibt es nicht`);
  const behind = players.some((p) => p.points > me.points);
  const scorable = CRICKET_NUMBERS.find((n) => isClosed(me, n) && isOpenForOpponent(players, playerIndex, n));
  if (behind && scorable !== undefined) return aimAt(scorable);
  // Hat er alles zu und liegt nicht zurück, ist das Spiel schon gewonnen; die 20 ist nur der Rückfall.
  return aimAt(CRICKET_NUMBERS.find((n) => !isClosed(me, n)) ?? 20);
}

/** Nächster Dart des Bots am Zug. Vorbedingung: Das Spiel läuft (die App-Schicht prüft das vorher). */
export function cricketBotDart(state: CricketState, skill: BotSkill, rng: Rng): Dart {
  if (state.over) throw new Error('cricketBotDart: Spiel ist bereits beendet');
  return throwAt(chooseCricketTarget(state.players, state.currentPlayer), skill, rng);
}
