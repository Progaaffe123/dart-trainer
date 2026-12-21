import type { EventOrigin, Participant, Player, StorageError, StoredMatch } from '../app/ports';
import { validateBotSkill } from '../core/bot';
import { err, ok, type Result } from '../core/result';
import { replayMatch, type X01Config, type X01Event } from '../core/x01/match';

type Raw = Record<string, unknown>;

function isRecord(v: unknown): v is Raw {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

function isNumber(v: unknown): v is number {
  return typeof v === 'number';
}

function corrupt(id: string, reason: string): Result<never, StorageError> {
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

function parseConfig(raw: unknown): X01Config | undefined {
  if (!isRecord(raw)) return undefined;
  const { startScore, inMode, outMode, legsToWinSet, setsToWinMatch } = raw;
  if (!isNumber(startScore) || !isNumber(legsToWinSet) || !isNumber(setsToWinMatch)) return undefined;
  if (inMode !== 'straight' && inMode !== 'double') return undefined;
  if (outMode !== 'double' && outMode !== 'single' && outMode !== 'master') return undefined;
  // Wertebereich (startScore, Legs, Sets) prüft replayMatch über validateConfig.
  return { startScore: startScore as X01Config['startScore'], inMode, outMode, legsToWinSet, setsToWinMatch };
}

function parseOrigins(raw: unknown): EventOrigin[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: readonly unknown[] = raw;
  const origins: EventOrigin[] = [];
  for (const o of list) {
    if (o !== 'human' && o !== 'bot') return undefined;
    origins.push(o);
  }
  return origins;
}

/**
 * Prüft einen aus dem Speicher gelesenen Datensatz vollständig (Format, Typen, Teilnehmer,
 * Ereignisprotokoll per Replay). `idHint` nennt das Spiel, falls der Datensatz selbst keine id hat.
 */
export function validateStoredMatch(raw: unknown, idHint?: string): Result<StoredMatch, StorageError> {
  const id = isRecord(raw) && isString(raw.id) ? raw.id : (idHint ?? 'unbekannt');
  if (!isRecord(raw)) return corrupt(id, 'kein Datensatz');
  if (raw.schemaVersion !== 1) return corrupt(id, 'unbekannte Datensatzversion');
  const { createdAt, updatedAt, finishedAt } = raw;
  if (!isString(raw.id) || !isString(createdAt) || !isString(updatedAt)) return corrupt(id, 'Pflichtfelder fehlen');
  if (finishedAt !== null && !isString(finishedAt)) return corrupt(id, 'Beendet-Zeitpunkt ungültig');

  if (!Array.isArray(raw.participants)) return corrupt(id, 'Teilnehmer fehlen');
  const rawParticipants: readonly unknown[] = raw.participants;
  const participants: Participant[] = [];
  for (const p of rawParticipants) {
    const parsed = parseParticipant(p);
    if (parsed === undefined) return corrupt(id, 'Teilnehmer ungültig');
    participants.push(parsed);
  }

  const rawMatch = raw.match;
  if (!isRecord(rawMatch)) return corrupt(id, 'Spielstand fehlt');
  const config = parseConfig(rawMatch.config);
  if (config === undefined) return corrupt(id, 'Spielregeln ungültig');
  if (!isNumber(rawMatch.playerCount) || !Array.isArray(rawMatch.events)) return corrupt(id, 'Spielstand unvollständig');
  const events: readonly unknown[] = rawMatch.events;
  if (participants.length !== rawMatch.playerCount) return corrupt(id, 'Teilnehmerzahl passt nicht zum Spiel');

  const origins = parseOrigins(raw.eventOrigins);
  if (origins?.length !== events.length) return corrupt(id, 'Ereignisherkunft passt nicht zum Protokoll');

  const replayed = replayMatch(config, rawMatch.playerCount, events as readonly X01Event[]);
  if (!replayed.ok) {
    const where = replayed.error.code === 'INVALID_EVENT' ? ` an Ereignis ${String(replayed.error.eventIndex + 1)}` : '';
    return corrupt(id, `Ereignisprotokoll nicht abspielbar${where}`);
  }

  return ok({
    schemaVersion: 1,
    id: raw.id,
    createdAt,
    updatedAt,
    finishedAt,
    participants,
    match: replayed.value,
    eventOrigins: origins,
  });
}

export function validatePlayer(raw: unknown): Result<Player, StorageError> {
  if (!isRecord(raw) || !isString(raw.id) || !isString(raw.name) || !isString(raw.createdAt)) {
    return err({ code: 'CORRUPT_DATA', message: 'Ein gespeicherter Spieler ist beschädigt und kann nicht geladen werden.' });
  }
  return ok({ id: raw.id, name: raw.name, createdAt: raw.createdAt });
}
