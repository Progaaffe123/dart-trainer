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

/** Leicht ist ein Anfänger (Ø 24); bis Update 6 war es Ø 35. */
const TARGET_AVERAGES: Readonly<Record<BotLevel, number>> = { leicht: 24, schwer: 55, profi: 80 };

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
/** Höchstes Finish; darüber wird nur gescort und der Bot darf das Feld wechseln. */
const MAX_CHECKOUT = 170;
/** Ausweichfelder beim Scoren samt Nachbarn: Hier gelandet, bleibt die Aufnahme bei diesem Feld. */
const AREA_19: readonly number[] = [19, 3, 7];
const AREA_18: readonly number[] = [18, 4];
/** Chance, dass der nächste Dart wieder im selben falschen Feld steckt. */
const GROUPING = 0.15;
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

/** Zahl `distance` Felder links oder rechts von `n`. */
function neighbour(n: number, rng: Rng, distance = 1): number {
  const i = boardIndex(n);
  const step = rng() < 0.5 ? -distance : distance;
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
 *           Nachbar-Triple, gelegentlich zwei Felder daneben. Der Doppelring liegt weit außen (< 1 %);
 *           ganz neben die Scheibe geht es nur bei schwachen Stufen.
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
  /** Anteil Single zwei Felder daneben, wenn auf ein Triple gezielt wird. */
  wide: number;
  /** Anteil ganz neben die Scheibe, wenn auf ein Triple gezielt wird. */
  off: number;
  /**
   * Streuung: Anteil, der irgendwo auf der Scheibe landet (zufällige Zahl), beim Triple und bei
   * Fehlwürfen auf Single und Doppel. Beim Anfänger groß, bei Schwer und Profi klein, 0 erst bei Ø 110.
   */
  scatter: number;
  /** Chance je Dart in T20 der laufenden Aufnahme, wegen der blockierten T20 auf T19 zu wechseln. */
  block19: number;
  /** Chance je Aufnahme, beim Scoren auf T19 statt T20 zu gehen. */
  switch19: number;
  /** Ebenso für T18. */
  switch18: number;
}

/** Stützstellen nach Ziel-Average, aufsteigend; per Simulation von 501-Double-Out-Legs kalibriert. */
const CALIBRATION: readonly (Accuracy & { average: number })[] = [
  {
    average: 20, triple: 0.01, tripleToSingle: 0.23, double: 0.035, bull: 0.015, single: 0.3,
    wide: 0.13, off: 0.08, scatter: 0.3, block19: 0, switch19: 0.42, switch18: 0.16,
  },
  // Leicht: Anfänger. Trifft die angepeilte Zahl nur in gut einem Drittel der Würfe.
  {
    average: 24, triple: 0.012, tripleToSingle: 0.32, double: 0.07, bull: 0.025, single: 0.32,
    wide: 0.11, off: 0.06, scatter: 0.24, block19: 0, switch19: 0.4, switch18: 0.15,
  },
  {
    average: 35, triple: 0.05, tripleToSingle: 0.53, double: 0.105, bull: 0.035, single: 0.6,
    wide: 0.07, off: 0.015, scatter: 0.08, block19: 0, switch19: 0.3, switch18: 0.1,
  },
  {
    average: 55, triple: 0.12, tripleToSingle: 0.66, double: 0.22, bull: 0.08, single: 0.74,
    wide: 0.04, off: 0.005, scatter: 0.05, block19: 0.1, switch19: 0.24, switch18: 0.08,
  },
  {
    average: 80, triple: 0.3, tripleToSingle: 0.59, double: 0.38, bull: 0.15, single: 0.85,
    wide: 0.02, off: 0, scatter: 0.012, block19: 0.3, switch19: 0.08, switch18: 0.03,
  },
  {
    average: 110, triple: 0.6, tripleToSingle: 0.25, double: 0.55, bull: 0.25, single: 0.95,
    wide: 0, off: 0, scatter: 0, block19: 0.35, switch19: 0.04, switch18: 0,
  },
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
    wide: mix('wide'),
    off: mix('off'),
    scatter: mix('scatter'),
    block19: mix('block19'),
    switch19: mix('switch19'),
    switch18: mix('switch18'),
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
  limit += acc.off;
  if (r < limit) return MISS;
  limit += acc.scatter;
  if (r < limit) return randomSingle(rng);
  limit += acc.wide;
  if (r < limit) return valid(neighbour(number, rng, 2), 1);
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
  if (multiplier === 2) return rng() < acc.double ? target : (scattered(acc, rng) ?? missDouble(number, rng));
  return rng() < acc.single ? target : (scattered(acc, rng) ?? missSingle(number, rng));
}

/**
 * Fehlwurf irgendwohin auf die Scheibe; `null`, wenn nicht. Ohne Streuung (Ø 110) wird kein
 * Zufallswert verbraucht.
 */
function scattered(acc: Accuracy, rng: Rng): Dart | null {
  if (acc.scatter === 0) return null;
  return rng() < acc.scatter ? randomSingle(rng) : null;
}

/** Scoring-Feld der Aufnahme: ergibt sich aus dem ersten Dart, davor wird gewürfelt. */
function scoringNumber(first: Dart | undefined, acc: Accuracy, rng: Rng): number {
  if (first === undefined) {
    const r = rng();
    if (r < acc.switch19) return 19;
    return r < acc.switch19 + acc.switch18 ? 18 : 20;
  }
  if (first.kind !== 'hit') return 20;
  if (AREA_19.includes(first.number)) return 19;
  return AREA_18.includes(first.number) ? 18 : 20;
}

/**
 * Steckt schon ein Dart in T20, weicht der Bot je Dart mit `block19` auf T19 aus. Ist er schon
 * ausgewichen (letzter Dart im Bereich der 19), bleibt er dort. Ohne Wechselneigung (Leicht) wird
 * kein Zufallswert verbraucht.
 */
function blockedTo19(visit: readonly Dart[], acc: Accuracy, rng: Rng): boolean {
  if (acc.block19 === 0) return false;
  const inT20 = visit.filter((dart) => dart.kind === 'hit' && dart.number === 20 && dart.multiplier === 3).length;
  if (inT20 === 0) return false;
  const last = visit[visit.length - 1];
  if (last?.kind === 'hit' && AREA_19.includes(last.number)) return true;
  return rng() < Math.min(1, acc.block19 * inT20);
}

/**
 * Dart in der Scoring-Phase: wechselndes Feld, Ausweichen bei blockierter T20, und manchmal klebt
 * die Gruppe am selben Fehler.
 */
function scoringDart(visit: readonly Dart[], skill: BotSkill, rng: Rng): Dart {
  const acc = accuracy(skill);
  const chosen = scoringNumber(visit[0], acc, rng);
  const number = chosen === 20 && blockedTo19(visit, acc, rng) ? 19 : chosen;
  const last = visit[visit.length - 1];
  if (last?.kind === 'hit' && last.multiplier === 1 && last.number !== number && rng() < GROUPING) return last;
  return throwAt(hit(number, 3), skill, rng);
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
  const remaining = at(state.remaining, playerIndex);
  const hasDoubledIn = at(state.hasDoubledIn, playerIndex);
  if (hasDoubledIn && remaining > MAX_CHECKOUT) return scoringDart(state.currentVisitDarts, skill, rng);
  const target = chooseTarget(remaining, dartsLeft, config.outMode, config.inMode, hasDoubledIn);
  return throwAt(target, skill, rng);
}
