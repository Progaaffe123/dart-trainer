import { BOARD_ORDER, type Multiplier } from '../core/dart';
import type { Game, GameConfig } from '../core/games/game';
import { gameThrows, hitStats, x01Throws, type NumberHits, type ThrownDarts } from '../core/stats/hits';
import { participantName } from './participants';
import type { Participant, Player, StoredGame, StoredMatch } from './ports';

export interface HitRow {
  label: string;
  single: number;
  double: number;
  /** `null` bei Bull: Dort gibt es kein Triple. */
  triple: number | null;
  total: number;
  share: string;
}

/** Ein Feld der Dartscheibe. Inneres und äußeres Single sind ein Feld, weil die Eingabe sie nicht trennt. */
export interface BoardField {
  id: string;
  number: number;
  multiplier: Multiplier;
  name: string;
  hits: number;
  share: string;
  /** 0 (nie getroffen) bis 1 (meistgetroffenes Feld). */
  level: number;
}

/** Was die Eingabe offen lässt; die Anzeige weist darauf hin. */
export interface HitNotes {
  /** Enthält Treffer, die nur als „Zahl getroffen“ eingegeben wurden und als Single zählen. */
  singlesAssumed: boolean;
  /** Enthält Spiele, in denen „Daneben“ nur heißt: Ziel oder Cricket-Zahl verfehlt. */
  missesAreTargetOnly: boolean;
}

export interface HitView extends HitNotes {
  darts: number;
  /** Darts aus Summeneingaben; sie fehlen in allen anderen Zahlen. */
  unrecorded: number;
  misses: { count: number; share: string };
  /** Getroffene Zahlen, häufigste zuerst. */
  rows: HitRow[];
  fields: BoardField[];
}

export interface ParticipantHits {
  name: string;
  view: HitView;
}

const BULL = 25;
const NONE = '—';
const FIELD_NAMES: Readonly<Record<Multiplier, string>> = { 1: 'Single', 2: 'Double', 3: 'Triple' };
const NUMBER_FIELDS: readonly Multiplier[] = [1, 2, 3];
const BULL_FIELDS: readonly Multiplier[] = [1, 2];

/** Anteil in ganzen Prozent, ohne Seltenes auf 0 oder fast Alles auf 100 zu runden. */
export function share(hits: number, of: number): string {
  if (of === 0) return NONE;
  const percent = Math.round((hits / of) * 100);
  if (percent === 0 && hits > 0) return '< 1 %';
  if (percent === 100 && hits < of) return '> 99 %';
  return `${String(percent)} %`;
}

function fieldName(number: number, multiplier: Multiplier): string {
  if (number === BULL) return multiplier === 2 ? 'Bull' : 'Bull außen (25)';
  return `${FIELD_NAMES[multiplier]} ${String(number)}`;
}

function fieldHits(hits: NumberHits | undefined, multiplier: Multiplier): number {
  if (hits === undefined) return 0;
  return { 1: hits.single, 2: hits.double, 3: hits.triple }[multiplier];
}

const NO_NOTES: HitNotes = { singlesAssumed: false, missesAreTargetOnly: false };

export function hitView(throws: ThrownDarts, notes: HitNotes = NO_NOTES): HitView {
  const { darts, misses, unrecorded, highest, numbers } = hitStats(throws);
  return {
    darts,
    unrecorded,
    ...notes,
    misses: { count: misses, share: share(misses, darts) },
    rows: numbers.map(({ number, single, double, triple, total }) => ({
      label: number === BULL ? 'Bull' : String(number),
      single,
      double,
      triple: number === BULL ? null : triple,
      total,
      share: share(total, darts),
    })),
    fields: [...BOARD_ORDER, BULL].flatMap((number) =>
      (number === BULL ? BULL_FIELDS : NUMBER_FIELDS).map((multiplier) => {
        const hits = fieldHits(
          numbers.find((n) => n.number === number),
          multiplier,
        );
        return {
          id: `${String(number)}-${String(multiplier)}`,
          number,
          multiplier,
          name: fieldName(number, multiplier),
          hits,
          share: share(hits, darts),
          level: highest === 0 ? 0 : hits / highest,
        };
      }),
    ),
  };
}

/** Spiele mit voller Zahlentastatur: Dort heißt „0“ wirklich, dass kein Feld getroffen wurde. */
const FIELDS_ENTERED: readonly GameConfig['type'][] = ['scoring', 'ladder'];

export function hitNotes(games: readonly Game[]): HitNotes {
  return {
    singlesAssumed: games.some(({ config }) => config.type === 'aroundTheClock' && config.field === 'any'),
    missesAreTargetOnly: games.some(({ config }) => !FIELDS_ENTERED.includes(config.type)),
  };
}

/** Namen der Teilnehmer; gleiche (z. B. zwei Bots derselben Stärke) werden nummeriert. */
function distinctNames(participants: readonly Participant[], players: readonly Player[]): string[] {
  const names = participants.map((p) => participantName(p, players));
  return names.map((name, i) =>
    names.filter((n) => n === name).length === 1
      ? name
      : `${name} ${String(names.slice(0, i + 1).filter((n) => n === name).length)}`,
  );
}

export function matchHits(stored: StoredMatch, players: readonly Player[]): ParticipantHits[] {
  const throws = x01Throws(stored.match);
  return distinctNames(stored.participants, players).map((name, i) => ({
    name,
    view: hitView(throws[i] ?? { darts: [], unrecorded: 0 }),
  }));
}

export function gameHits(stored: StoredGame, players: readonly Player[]): ParticipantHits[] {
  const throws = gameThrows(stored.game);
  return distinctNames(stored.participants, players).map((name, i) => ({
    name,
    view: hitView(throws[i] ?? { darts: [], unrecorded: 0 }, hitNotes([stored.game])),
  }));
}
