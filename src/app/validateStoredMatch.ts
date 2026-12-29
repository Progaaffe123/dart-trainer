import { MATCH_SCHEMA_VERSION, type Player, type StorageError, type StoredMatch } from './ports';
import { corrupt, isNumber, isRecord, isString, parseOrigins, parseParticipants, parseTimes, type Raw } from './recordParsing';
import { err, ok, type Result } from '../core/result';
import { replayMatch, type X01Config, type X01Event } from '../core/x01/match';

function parseConfig(raw: unknown): X01Config | undefined {
  if (!isRecord(raw)) return undefined;
  const { startScore, inMode, outMode, legsToWinSet, setsToWinMatch } = raw;
  if (!isNumber(startScore) || !isNumber(legsToWinSet) || !isNumber(setsToWinMatch)) return undefined;
  if (inMode !== 'straight' && inMode !== 'double') return undefined;
  if (outMode !== 'double' && outMode !== 'single' && outMode !== 'master') return undefined;
  // Wertebereich (startScore, Legs, Sets) prüft replayMatch über validateConfig.
  return { startScore: startScore as X01Config['startScore'], inMode, outMode, legsToWinSet, setsToWinMatch };
}

/** Migration von Version 1: Sie kannte kein Abbrechen, `abortedAt` ist also `null`. */
function migrate(raw: Raw): Raw {
  return raw.schemaVersion === 1 ? { ...raw, abortedAt: null } : raw;
}

/**
 * Prüft einen aus dem Speicher gelesenen Datensatz vollständig (Format, Typen, Teilnehmer,
 * Ereignisprotokoll per Replay) und migriert ältere Versionen auf die aktuelle.
 * `idHint` nennt das Spiel, falls der Datensatz selbst keine id hat.
 */
export function validateStoredMatch(raw: unknown, idHint?: string): Result<StoredMatch, StorageError> {
  const id = isRecord(raw) && isString(raw.id) ? raw.id : (idHint ?? 'unbekannt');
  if (!isRecord(raw)) return corrupt(id, 'kein Datensatz');
  if (raw.schemaVersion !== 1 && raw.schemaVersion !== MATCH_SCHEMA_VERSION) {
    return corrupt(id, 'unbekannte Datensatzversion');
  }
  if (!isString(raw.id)) return corrupt(id, 'Pflichtfelder fehlen');
  const times = parseTimes(migrate(raw));
  if (!times.ok) return corrupt(id, times.error);

  if (!Array.isArray(raw.participants)) return corrupt(id, 'Teilnehmer fehlen');
  const participants = parseParticipants(raw.participants);
  if (participants === undefined) return corrupt(id, 'Teilnehmer ungültig');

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
    schemaVersion: MATCH_SCHEMA_VERSION,
    id: raw.id,
    ...times.value,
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
