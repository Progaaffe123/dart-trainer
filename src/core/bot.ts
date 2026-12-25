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

const TARGET_AVERAGES: Readonly<Record<BotLevel, number>> = { leicht: 35, schwer: 55, profi: 80 };

export const BOT_LEVELS: readonly { level: BotLevel; label: string; targetAverage: number }[] = [
  { level: 'leicht', label: 'Leicht', targetAverage: TARGET_AVERAGES.leicht },
  { level: 'schwer', label: 'Schwer', targetAverage: TARGET_AVERAGES.schwer },
  { level: 'profi', label: 'Profi', targetAverage: TARGET_AVERAGES.profi },
];

export function botSkillForLevel(level: BotLevel): BotSkill {
  return { targetAverage: TARGET_AVERAGES[level] };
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
 * Streumodell. Aus targetAverage ergeben sich (linear zwischen den Stützstellen) die
 * Wahrscheinlichkeiten je nach Ziel; die Fehlwürfe folgen der Lage auf der Scheibe:
 *   Triple: Triple, Single derselben Zahl (häufigster Fehler), Nachbarzahl im Single, selten im
 *           Nachbar-Triple. Der Doppelring liegt weit außen (< 1 %), das Board wird nie verfehlt.
 *   Doppel: Doppel, Single derselben Zahl (innen), außerhalb (Miss), Nachbarzahl (Doppel/Single).
 *   Bull:   Bull, 25 oder ein zufälliges Single.
 *   Single: Single, sonst meist die Nachbarzahl, selten Triple/Doppel derselben Zahl.
 */
interface Accuracy {
  /** Trefferquote, wenn auf ein Triple gezielt wird. */
  triple: number;
  /** Anteil Single derselben Zahl, wenn auf ein Triple gezielt wird. */
  tripleToSingle: number;
  /** Trefferquote aufs Doppel. */
  double: number;
  /** Trefferquote aufs Bull (Doppel-Bull), unabhängig von den Doppelfeldern. */
  bull: number;
  /** Trefferquote auf ein Single. */
  single: number;
}

/** Stützstellen nach Ziel-Average, aufsteigend; per Simulation von 501-Double-Out-Legs kalibriert. */
const CALIBRATION: readonly (Accuracy & { average: number })[] = [
  { average: 20, triple: 0.02, tripleToSingle: 0.25, double: 0.06, bull: 0.02, single: 0.45 },
  { average: 35, triple: 0.05, tripleToSingle: 0.53, double: 0.105, bull: 0.035, single: 0.6 },
  { average: 55, triple: 0.12, tripleToSingle: 0.68, double: 0.22, bull: 0.08, single: 0.74 },
  { average: 80, triple: 0.3, tripleToSingle: 0.62, double: 0.38, bull: 0.15, single: 0.85 },
  { average: 110, triple: 0.6, tripleToSingle: 0.25, double: 0.55, bull: 0.25, single: 0.95 },
];

/** Sehr seltener Ausreißer vom Triple in den Doppelring derselben Zahl. */
const TRIPLE_TO_DOUBLE = 0.004;
/** Nachbar-Triple, relativ zur eigenen Triple-Quote. */
const NEIGHBOUR_TRIPLE_FACTOR = 0.15;
/** Die 25 ist größer als ein Doppelfeld, aber rund statt Segment. */
const OUTER_BULL_FACTOR = 0.6;

function accuracy({ targetAverage }: BotSkill): Accuracy {
  const first = at(CALIBRATION, 0);
  const last = at(CALIBRATION, CALIBRATION.length - 1);
  const average = Math.min(last.average, Math.max(first.average, targetAverage));
  const upper = Math.max(1, CALIBRATION.findIndex((c) => c.average >= average));
  const lo = at(CALIBRATION, upper - 1);
  const hi = at(CALIBRATION, upper);
  const share = (average - lo.average) / (hi.average - lo.average);
  const mix = (key: keyof Accuracy): number => lo[key] + (hi[key] - lo[key]) * share;
  return {
    triple: mix('triple'),
    tripleToSingle: mix('tripleToSingle'),
    double: mix('double'),
    bull: mix('bull'),
    single: mix('single'),
  };
}

function throwAtTriple(number: number, acc: Accuracy, rng: Rng): Dart {
  const r = rng();
  let limit = acc.triple;
  if (r < limit) return valid(number, 3);
  limit += acc.tripleToSingle;
  if (r < limit) return valid(number, 1);
  limit += TRIPLE_TO_DOUBLE;
  if (r < limit) return valid(number, 2);
  limit += acc.triple * NEIGHBOUR_TRIPLE_FACTOR;
  if (r < limit) return valid(neighbour(number, rng), 3);
  return valid(neighbour(number, rng), 1);
}

function missDouble(number: number, rng: Rng): Dart {
  const r = rng();
  if (r < 0.4) return valid(number, 1);
  if (r < 0.75) return MISS;
  if (r < 0.85) return valid(neighbour(number, rng), 2);
  return valid(neighbour(number, rng), 1);
}

function missSingle(number: number, rng: Rng): Dart {
  const r = rng();
  if (r < 0.85) return valid(neighbour(number, rng), 1);
  if (r < 0.95) return valid(number, 3);
  return valid(number, 2);
}

function throwAtBull(multiplier: Multiplier, acc: Accuracy, rng: Rng): Dart {
  if (multiplier === 2) {
    if (rng() < acc.bull) return hit(BULL, 2);
    return rng() < 0.35 ? hit(BULL, 1) : randomSingle(rng);
  }
  if (rng() < acc.single * OUTER_BULL_FACTOR) return hit(BULL, 1);
  return rng() < 0.1 ? hit(BULL, 2) : randomSingle(rng);
}

/** Wirft einen Dart auf `target`; liefert immer einen gültigen Dart. */
export function throwAt(target: Dart, skill: BotSkill, rng: Rng): Dart {
  if (target.kind === 'miss') return MISS;
  const acc = accuracy(skill);
  const { number, multiplier } = target;
  if (number === BULL) return throwAtBull(multiplier, acc, rng);
  if (multiplier === 3) return throwAtTriple(number, acc, rng);
  if (multiplier === 2) return rng() < acc.double ? target : missDouble(number, rng);
  return rng() < acc.single ? target : missSingle(number, rng);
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
