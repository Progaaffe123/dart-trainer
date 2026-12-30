import type { BotSkill } from '../core/bot';
import type { PreferredDouble } from '../core/checkout';
import type { Game } from '../core/games/game';
import type { Result } from '../core/result';
import type { X01Match } from '../core/x01/match';

export interface Player {
  id: string;
  name: string;
  createdAt: string;
}

export type Participant = { kind: 'human'; playerId: string } | { kind: 'bot'; name: string; skill: BotSkill };

export type EventOrigin = 'human' | 'bot';

/** Aktuelle Datensatzversion. Version 1 (ohne `abortedAt`) wird beim Lesen migriert. */
export const MATCH_SCHEMA_VERSION = 2;

export interface StoredMatch {
  schemaVersion: typeof MATCH_SCHEMA_VERSION;
  id: string;
  createdAt: string;
  updatedAt: string;
  /** `null`, solange das Spiel läuft. */
  finishedAt: string | null;
  /**
   * Zeitpunkt, zu dem das Spiel abgebrochen wurde; `null`, wenn nicht. Abgebrochene Spiele
   * sind nicht fortsetzbar und werden nicht gewertet, ihre Darts bleiben gespeichert.
   */
  abortedAt: string | null;
  participants: Participant[];
  match: X01Match;
  /** Wer jedes Ereignis erzeugt hat; gleiche Länge wie `match.events`. */
  eventOrigins: EventOrigin[];
}

export const GAME_SCHEMA_VERSION = 1;

/** Ein Trainingsspiel oder Cricket; Zeitpunkte und Teilnehmer wie bei `StoredMatch`. */
export interface StoredGame {
  schemaVersion: typeof GAME_SCHEMA_VERSION;
  id: string;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  abortedAt: string | null;
  participants: Participant[];
  game: Game;
  /** Wer jeden Dart geworfen hat; gleiche Länge wie `game.darts`. */
  eventOrigins: EventOrigin[];
}

export interface StorageError {
  code: 'STORAGE_UNAVAILABLE' | 'QUOTA_EXCEEDED' | 'NOT_FOUND' | 'CORRUPT_DATA' | 'UNKNOWN';
  message: string;
}

/** Ein Datensatz, der beim Auflisten nicht geladen werden konnte; er blockiert die Liste nicht. */
export interface SkippedRecord {
  id: string;
  message: string;
}

export interface PlayerRepository {
  list(): Promise<Result<Player[], StorageError>>;
  save(p: Player): Promise<Result<void, StorageError>>;
}

export interface MatchRepository {
  save(m: StoredMatch): Promise<Result<void, StorageError>>;
  get(id: string): Promise<Result<StoredMatch, StorageError>>;
  /**
   * Das zuletzt aktualisierte ladbare unfertige, nicht abgebrochene Spiel, sonst `null`;
   * unladbare Datensätze stehen in `skipped`.
   */
  findUnfinished(): Promise<Result<{ match: StoredMatch | null; skipped: SkippedRecord[] }, StorageError>>;
  /** Ladbare beendete Spiele, zuletzt beendetes zuerst; unladbare Datensätze stehen in `skipped`. */
  listFinished(): Promise<Result<{ matches: StoredMatch[]; skipped: SkippedRecord[] }, StorageError>>;
}

/** Trainingsspiele und Cricket; verhält sich wie `MatchRepository`. */
export interface GameRepository {
  save(g: StoredGame): Promise<Result<void, StorageError>>;
  get(id: string): Promise<Result<StoredGame, StorageError>>;
  findUnfinished(): Promise<Result<{ game: StoredGame | null; skipped: SkippedRecord[] }, StorageError>>;
  listFinished(): Promise<Result<{ games: StoredGame[]; skipped: SkippedRecord[] }, StorageError>>;
}

/** Einstellungen der App (gelten für alle menschlichen Spieler). */
export interface Settings {
  /** Lieblingsdoppel für Checkout-Vorschläge; `null` = keins. Der Bot ist nicht betroffen. */
  preferredDouble: PreferredDouble | null;
}

export interface SettingsRepository {
  /** `null`, solange noch nichts gespeichert wurde. */
  load(): Promise<Result<Settings | null, StorageError>>;
  save(s: Settings): Promise<Result<void, StorageError>>;
}

/** Alle gespeicherten Daten der App; eine neue Datenart bekommt hier ihren eigenen Abschnitt. */
export interface DataSet {
  players: Player[];
  matches: StoredMatch[];
  games: StoredGame[];
  /** `null`, solange noch nichts gespeichert wurde. */
  settings: Settings | null;
}

/** Zugriff auf alle Daten zugleich, zum Sichern und Einspielen. */
export interface BackupRepository {
  /** Alle lesbaren Daten; unlesbare Datensätze stehen in `skipped`. */
  readAll(): Promise<Result<{ data: DataSet; skipped: SkippedRecord[] }, StorageError>>;
  /**
   * Gibt `plan` den aktuellen Stand und schreibt, was er zurückgibt, in einem Zug: alles oder
   * nichts. `unreadable` nennt die ids unlesbarer Datensätze. Nicht genannte Datensätze (und `settings: null`) bleiben unverändert.
   */
  update(plan: (current: DataSet, unreadable: ReadonlySet<string>) => DataSet): Promise<Result<void, StorageError>>;
}
