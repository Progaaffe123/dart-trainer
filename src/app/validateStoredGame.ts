import { replayGame, type GameReplayError } from '../core/games/game';
import { ok, type Result } from '../core/result';
import { GAME_SCHEMA_VERSION, type StorageError, type StoredGame } from './ports';
import { corrupt, isNumber, isRecord, isString, parseOrigins, parseParticipants, parseTimes } from './recordParsing';

function describeReplayError(e: GameReplayError): string {
  switch (e.code) {
    case 'INVALID_CONFIG':
      return 'Spielregeln ungültig';
    case 'INVALID_PLAYER_COUNT':
      return 'Teilnehmerzahl ungültig';
    case 'INVALID_DART':
      return `Dart ${String(e.index + 1)} ungültig`;
    case 'DARTS_AFTER_END':
      return 'Darts nach dem Spielende';
  }
}

/**
 * Prüft ein gelesenes (oder zu schreibendes) Trainings- oder Cricket-Spiel vollständig, auch durch
 * Abspielen aller Darts. `idHint` nennt das Spiel, falls der Datensatz selbst keine id hat.
 */
export function validateStoredGame(raw: unknown, idHint = 'unbekannt'): Result<StoredGame, StorageError> {
  const id = isRecord(raw) && isString(raw.id) ? raw.id : idHint;
  if (!isRecord(raw)) return corrupt(id, 'kein Datensatz');
  if (raw.schemaVersion !== GAME_SCHEMA_VERSION) return corrupt(id, 'unbekannte Datensatzversion');
  if (!isString(raw.id)) return corrupt(id, 'Pflichtfelder fehlen');
  const times = parseTimes(raw);
  if (!times.ok) return corrupt(id, times.error);
  const participants = parseParticipants(raw.participants);
  if (participants === undefined) return corrupt(id, 'Teilnehmer ungültig');

  const { game } = raw;
  if (!isRecord(game)) return corrupt(id, 'Spielstand fehlt');
  if (!isNumber(game.playerCount) || !Array.isArray(game.darts)) return corrupt(id, 'Spielstand unvollständig');
  if (participants.length !== game.playerCount) return corrupt(id, 'Teilnehmerzahl passt nicht zum Spiel');
  const darts: readonly unknown[] = game.darts;
  const eventOrigins = parseOrigins(raw.eventOrigins);
  if (eventOrigins?.length !== darts.length) return corrupt(id, 'Ereignisherkunft passt nicht zum Protokoll');
  const replayed = replayGame(game.config, game.playerCount, darts);
  if (!replayed.ok) return corrupt(id, describeReplayError(replayed.error));

  return ok({
    schemaVersion: GAME_SCHEMA_VERSION,
    id: raw.id,
    ...times.value,
    participants,
    game: replayed.value,
    eventOrigins,
  });
}
