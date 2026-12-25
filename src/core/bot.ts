import { BOARD_ORDER, createDart, MISS, type Dart, type Multiplier } from './dart';
import { suggestCheckout } from './checkout';
import { err, ok, type Result } from './result';
import type { Rng } from './rng';
import type { InMode, OutMode, X01Config } from './x01/config';
import type { X01State } from './x01/state';

export interface BotSkill {
  /** Ziel-Average pro 3 Darts, gültig von MIN_BOT_AVERAGE bis MAX_BOT_AVERAGE. */
  targetAverage: number;
}

export interface InvalidBotSkill {
  code: 'INVALID_BOT_SKILL';
}

export const MIN_BOT_AVERAGE = 20;
export const MAX_BOT_AVERAGE = 110;

export type BotLevel = 'leicht' | 'schwer' | 'profi';

export const BOT_LEVELS: readonly { level: BotLevel; label: string; targetAverage: number }[] = [
  { level: 'leicht', label: 'Leicht', targetAverage: 35 },
  { level: 'schwer', label: 'Schwer', targetAverage: 55 },
  { level: 'profi', label: 'Profi', targetAverage: 80 },
];

export function botSkillForLevel(level: BotLevel): BotSkill {
  const found = BOT_LEVELS.find((l) => l.level === level);
  if (found === undefined) throw new Error(`botSkillForLevel: unbekannte Stufe ${level}`);
  return { targetAverage: found.targetAverage };
}

export function validateBotSkill(s: BotSkill): Result<BotSkill, InvalidBotSkill> {
  const a = s.targetAverage;
  if (!Number.isFinite(a) || a < MIN_BOT_AVERAGE || a > MAX_BOT_AVERAGE) {
    return err({ code: 'INVALID_BOT_SKILL' });
  }
  return ok(s);
}

/** Zugriff mit garantiert gültigem Index. */
function at<T>(list: readonly T[], index: number): T {
  return list[index] as T;
}

type DartsLeft = 1 | 2 | 3;

const BULL = 25;
const MAX_DARTS = 3;
const TRIPLE_20: Dart = hit(20, 3);
const DOUBLE_20: Dart = hit(20, 2);
/** Ab diesem Rest ist T20 sicher (Rest danach >= 2). */
const SAFE_T20_ABOVE = 61;
const MAX_DOUBLE_REMAINDER = 40;
const BULL_FINISH = 50;
/** Doppel in Wunschreihenfolge für den Aufbau. */
const SETUP_DOUBLES: readonly number[] = [20, 16, 8, 10, 12, 18, 4, 2, 1];

function hit(number: number, multiplier: Multiplier): Dart {
  return { kind: 'hit', number, multiplier };
}

/** Rang eines Restwerts als Finish-Ausgangslage (kleiner = besser); -1 wenn kein Doppel. */
function doubleRank(rest: number): number {
  if (rest === BULL_FINISH) return SETUP_DOUBLES.length;
  if (rest < 2 || rest > MAX_DOUBLE_REMAINDER || rest % 2 !== 0) return -1;
  const rank = SETUP_DOUBLES.indexOf(rest / 2);
  return rank >= 0 ? rank : SETUP_DOUBLES.length + 1;
}

/**
 * Zielwahl:
 * 1. Double-In und noch nicht eingestiegen: D20 (jedes Doppel zählt).
 * 2. Gibt es einen Checkout-Vorschlag mit den verbleibenden Darts: dessen erster Dart.
 * 3. Rest > 61 ohne Finish: T20 (lässt immer mindestens 2 übrig).
 * 4. Sonst ein Single, das ein bevorzugtes Doppel (D20, D16, D8, ...) übrig lässt; gibt es keins,
 *    das größte Single, das nicht bustet (Rest danach >= 2).
 */
export function chooseTarget(
  remaining: number,
  dartsLeft: DartsLeft,
  outMode: OutMode,
  inMode: InMode,
  hasDoubledIn: boolean,
): Dart {
  if (inMode === 'double' && !hasDoubledIn) return DOUBLE_20;
  const checkout = suggestCheckout(remaining, dartsLeft, outMode);
  const first = checkout?.[0];
  if (first !== undefined) return first;
  if (remaining > SAFE_T20_ABOVE) return TRIPLE_20;
  return setupSingle(remaining);
}

function setupSingle(remaining: number): Dart {
  let best = 0;
  let bestRank = Number.POSITIVE_INFINITY;
  for (let s = 1; s <= 20 && s < remaining; s += 1) {
    const rank = doubleRank(remaining - s);
    if (rank >= 0 && rank < bestRank) {
      best = s;
      bestRank = rank;
    }
  }
  if (best === 0) best = Math.max(1, Math.min(20, remaining - 2));
  return hit(best, 1);
}

/** Position einer Zahl auf dem Board (Ringindex). */
function boardIndex(n: number): number {
  return BOARD_ORDER.indexOf(n);
}

function neighbour(n: number, rng: Rng): number {
  const i = boardIndex(n);
  const step = rng() < 0.5 ? -1 : 1;
  return at(BOARD_ORDER, (i + step + BOARD_ORDER.length) % BOARD_ORDER.length);
}

function randomSingle(rng: Rng): Dart {
  return hit(1 + Math.floor(rng() * 20), 1);
}

function valid(number: number, multiplier: Multiplier): Dart {
  const r = createDart(number, multiplier);
  return r.ok ? r.value : MISS;
}

/**
 * Streumodell. Aus targetAverage ergibt sich eine Fertigkeit k in [0, 1]; daraus die
 * Trefferwahrscheinlichkeit des Zielsegments:
 *   Triple: P_T_MIN + (P_T_MAX - P_T_MIN) * k^SKILL_EXPONENT
 *   Doppel/Bull: DOUBLE_FACTOR * Triple-Wert
 *   Single: SINGLE_BONUS über dem Triple-Wert (größeres Segment)
 * Fehlwürfe: Triple -> meist Single derselben Zahl, sonst Nachbarzahl (Single/Triple);
 * Doppel -> Anteil OUTSIDE außerhalb des Boards, sonst Single derselben Zahl oder Nachbarzahl;
 * Bull -> S25 oder zufälliges Single.
 */
const P_T_MIN = 0.03;
const P_T_MAX = 0.64;
const DOUBLE_FACTOR = 0.8;
const SINGLE_BONUS = 0.3;
const P_CAP = 0.97;
const OUTSIDE_SHARE = 0.3;
const SKILL_EXPONENT = 1.2;

function skillLevel(skill: BotSkill): number {
  const k = (skill.targetAverage - MIN_BOT_AVERAGE) / (MAX_BOT_AVERAGE - MIN_BOT_AVERAGE);
  return Math.min(1, Math.max(0, k));
}

function tripleP(skill: BotSkill): number {
  return P_T_MIN + (P_T_MAX - P_T_MIN) * skillLevel(skill) ** SKILL_EXPONENT;
}

function missTriple(number: number, rng: Rng): Dart {
  const r = rng();
  if (r < 0.5) return valid(number, 1);
  if (r < 0.75) return valid(neighbour(number, rng), 1);
  if (r < 0.9) return valid(neighbour(number, rng), 3);
  return valid(number, 2);
}

function missDouble(number: number, rng: Rng): Dart {
  const r = rng();
  if (r < OUTSIDE_SHARE) return MISS;
  if (r < 0.6) return valid(number, 1);
  if (r < 0.8) return valid(neighbour(number, rng), 2);
  return valid(neighbour(number, rng), 1);
}

function missSingle(number: number, rng: Rng): Dart {
  const r = rng();
  if (r < 0.7) return valid(neighbour(number, rng), 1);
  if (r < 0.85) return valid(number, 3);
  return valid(number, 2);
}

function missBull(rng: Rng): Dart {
  return rng() < 0.5 ? hit(BULL, 1) : randomSingle(rng);
}

/** Wirft einen Dart auf `target`; liefert immer einen gültigen Dart. */
export function throwAt(target: Dart, skill: BotSkill, rng: Rng): Dart {
  if (target.kind === 'miss') return MISS;
  const p = tripleP(skill);
  const { number, multiplier } = target;
  if (number === BULL) {
    if (multiplier === 2) {
      return rng() < Math.min(P_CAP, p * DOUBLE_FACTOR * 0.8) ? target : missBullDouble(rng);
    }
    return rng() < Math.min(P_CAP, p * 1.1 + 0.1) ? target : missBull(rng);
  }
  if (multiplier === 3) {
    return rng() < p ? target : missTriple(number, rng);
  }
  if (multiplier === 2) {
    return rng() < Math.min(P_CAP, p * DOUBLE_FACTOR) ? target : missDouble(number, rng);
  }
  return rng() < Math.min(P_CAP, p + SINGLE_BONUS) ? target : missSingle(number, rng);
}

function missBullDouble(rng: Rng): Dart {
  const r = rng();
  if (r < 0.5) return hit(BULL, 1);
  if (r < 0.6) return MISS;
  return randomSingle(rng);
}

/**
 * Nächster Dart des Bots. Vorbedingung (Programmierfehler bei Verletzung, die App-Schicht
 * prüft den Zug vorher): Match läuft noch und `playerIndex` ist der aktuelle Spieler.
 */
export function botDart(state: X01State, playerIndex: number, config: X01Config, skill: BotSkill, rng: Rng): Dart {
  if (state.winner !== null) {
    throw new Error('botDart: Match ist bereits beendet');
  }
  if (playerIndex !== state.currentPlayer) {
    throw new Error(`botDart: Spieler ${String(playerIndex)} ist nicht am Zug`);
  }
  const dartsLeft = (MAX_DARTS - state.currentVisitDarts.length) as DartsLeft;
  const target = chooseTarget(
    at(state.remaining, playerIndex),
    dartsLeft,
    config.outMode,
    config.inMode,
    at(state.hasDoubledIn, playerIndex),
  );
  return throwAt(target, skill, rng);
}
