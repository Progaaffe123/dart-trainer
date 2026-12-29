import { validateBotSkill } from '../core/bot';
import { err, ok, type Result } from '../core/result';
import type { EventOrigin, Participant, StorageError } from './ports';

/** Bausteine zum Prüfen gelesener Datensätze; X01 und die übrigen Spiele nutzen sie gemeinsam. */
export type Raw = Record<string, unknown>;

export function isRecord(v: unknown): v is Raw {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isString(v: unknown): v is string {
  return typeof v === 'string';
}

export function isNumber(v: unknown): v is number {
  return typeof v === 'number';
}

export function corrupt(id: string, reason: string): Result<never, StorageError> {
  return err({
    code: 'CORRUPT_DATA',
    message: `Das gespeicherte Spiel „${id}“ ist beschädigt (${reason}) und kann nicht geladen werden.`,
  });
}

function parseParticipant(raw: unknown): Participant | undefined {
  if (!isRecord(raw)) return undefined;
  if (raw.kind === 'human') {
    return isString(raw.playerId) ? { kind: 'human', playerId: raw.playerId } : undefined;
  }
  if (raw.kind === 'bot') {
    const skill = raw.skill;
    if (!isString(raw.name) || !isRecord(skill) || !isNumber(skill.targetAverage)) return undefined;
    const valid = validateBotSkill({ targetAverage: skill.targetAverage });
    return valid.ok ? { kind: 'bot', name: raw.name, skill: valid.value } : undefined;
  }
  return undefined;
}

/** `undefined`, wenn die Liste fehlt oder ein Eintrag ungültig ist. */
export function parseParticipants(raw: unknown): Participant[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: readonly unknown[] = raw;
  const participants: Participant[] = [];
  for (const p of list) {
    const parsed = parseParticipant(p);
    if (parsed === undefined) return undefined;
    participants.push(parsed);
  }
  return participants;
}

export function parseOrigins(raw: unknown): EventOrigin[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: readonly unknown[] = raw;
  const origins: EventOrigin[] = [];
  for (const o of list) {
    if (o !== 'human' && o !== 'bot') return undefined;
    origins.push(o);
  }
  return origins;
}

export interface RecordTimes {
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  abortedAt: string | null;
}

/** Prüft die Zeitpunkte eines Datensatzes; der Fehler nennt den Grund. */
export function parseTimes(raw: Raw): Result<RecordTimes, string> {
  const { createdAt, updatedAt, finishedAt, abortedAt } = raw;
  if (!isString(createdAt) || !isString(updatedAt)) return err('Pflichtfelder fehlen');
  if (finishedAt !== null && !isString(finishedAt)) return err('Beendet-Zeitpunkt ungültig');
  if (abortedAt !== null && !isString(abortedAt)) return err('Abbruch-Zeitpunkt ungültig');
  if (abortedAt !== null && finishedAt !== null) return err('zugleich beendet und abgebrochen');
  return ok({ createdAt, updatedAt, finishedAt, abortedAt });
}
