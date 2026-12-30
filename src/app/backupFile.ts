import { err, ok, type Result } from '../core/result';
import type { AppError, InvalidBackupReason } from './appError';
import { GAME_SCHEMA_VERSION, MATCH_SCHEMA_VERSION, type DataSet, type Settings, type StorageError } from './ports';
import { isNumber, isRecord, isString, type Raw } from './recordParsing';
import { SETTINGS_SCHEMA_VERSION, settingsRecord, validateSettings } from './validateSettings';
import { validateStoredGame } from './validateStoredGame';
import { validatePlayer, validateStoredMatch } from './validateStoredMatch';

export const BACKUP_FORMAT = 'andys-darts-backup';
/** Erhöhen, sobald ein Abschnitt oder eine Spielart in `games` dazukommt; ältere App-Versionen lehnen die Datei dann verständlich ab. */
export const BACKUP_FORMAT_VERSION = 3;

const KNOWN_KEYS: readonly string[] = [
  'format',
  'formatVersion',
  'createdAt',
  'players',
  'matches',
  'games',
  'settings',
];

export interface Backup {
  createdAt: string;
  data: DataSet;
  /** So viele Einträge der Datei waren nicht lesbar und fehlen in `data`. */
  unreadable: number;
}

/** Datensätze stehen in der Datei wie im Speicher, jeder mit seiner eigenen `schemaVersion`. */
export function serializeBackup(data: DataSet, createdAt: string): string {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt,
    players: data.players,
    matches: data.matches,
    games: data.games,
    settings: data.settings === null ? null : settingsRecord(data.settings),
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
}

function invalid(reason: InvalidBackupReason): Result<never, AppError> {
  return err({ code: 'INVALID_BACKUP', reason });
}

/** Prüft jeden Eintrag eines Abschnitts; `undefined`, wenn der Abschnitt selbst fehlt. */
function parseSection<T>(
  raw: unknown,
  validate: (entry: unknown) => Result<T, StorageError>,
): { records: T[]; unreadable: number } | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries: readonly unknown[] = raw;
  const records: T[] = [];
  for (const entry of entries) {
    const checked = validate(entry);
    if (checked.ok) records.push(checked.value);
  }
  return { records, unreadable: entries.length - records.length };
}

function parseSettings(raw: Raw): { value: Settings | null; unreadable: number } {
  if (raw.settings === null) return { value: null, unreadable: 0 };
  const checked = validateSettings(raw.settings);
  return checked.ok ? { value: checked.value, unreadable: 0 } : { value: null, unreadable: 1 };
}

function isNewerThan(version: number): (entry: unknown) => boolean {
  return (entry) => isRecord(entry) && isNumber(entry.schemaVersion) && entry.schemaVersion > version;
}

/** Datensätze aus einer neueren App sind nicht beschädigt; die App muss nur aktualisiert werden. */
function hasNewerRecords(raw: Raw): boolean {
  const some = (section: unknown, version: number): boolean =>
    Array.isArray(section) && section.some(isNewerThan(version));
  return (
    some(raw.matches, MATCH_SCHEMA_VERSION) ||
    some(raw.games, GAME_SCHEMA_VERSION) ||
    isNewerThan(SETTINGS_SCHEMA_VERSION)(raw.settings)
  );
}

/**
 * Prüft eine Sicherungsdatei vollständig. Stimmt der Aufbau nicht, wird sie ganz abgelehnt;
 * einzelne unlesbare Einträge werden ausgelassen und gezählt, damit der Rest rettbar bleibt.
 */
export function parseBackup(text: string): Result<Backup, AppError> {
  const raw = parseJson(text);
  if (!isRecord(raw) || raw.format !== BACKUP_FORMAT) return invalid('NOT_BACKUP');
  const { formatVersion, createdAt } = raw;
  if (!isNumber(formatVersion) || formatVersion < 1) return invalid('DAMAGED');
  const hasUnknownSection = Object.keys(raw).some((key) => !KNOWN_KEYS.includes(key));
  if (formatVersion > BACKUP_FORMAT_VERSION || hasUnknownSection || hasNewerRecords(raw)) {
    return invalid('NEWER_VERSION');
  }
  const players = parseSection(raw.players, validatePlayer);
  const matches = parseSection(raw.matches, (entry) => validateStoredMatch(entry));
  const games = parseSection(raw.games, (entry) => validateStoredGame(entry));
  if (
    !isString(createdAt) ||
    Number.isNaN(Date.parse(createdAt)) ||
    players === undefined ||
    matches === undefined ||
    games === undefined ||
    raw.settings === undefined
  ) {
    return invalid('DAMAGED');
  }
  const settings = parseSettings(raw);
  return ok({
    createdAt,
    data: { players: players.records, matches: matches.records, games: games.records, settings: settings.value },
    unreadable: players.unreadable + matches.unreadable + games.unreadable + settings.unreadable,
  });
}
