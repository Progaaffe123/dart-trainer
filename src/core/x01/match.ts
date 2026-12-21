import { err, ok, type Result } from '../result';
import { MAX_PLAYERS, MIN_PLAYERS, validateConfig, type ConfigError, type X01Config } from './config';
import type { X01Error } from './errors';
import type { DartError } from '../dart';
import { foldEvents, replayEvents, validateEvent, type X01Event, type X01State } from './state';

export type { ConfigError, InMode, OutMode, X01Config } from './config';
export { validateConfig } from './config';
export type { X01Error } from './errors';
export { IMPOSSIBLE_VISIT_TOTALS } from './visitTotal';
export type { VisitTotalError } from './visitTotal';
export type { EventError, LegWinner, VisitRecord, X01Event, X01State } from './state';

export interface X01Match {
  readonly config: X01Config;
  readonly playerCount: number;
  readonly events: readonly X01Event[];
}

export type ReplayError =
  | ConfigError
  | {
      code: 'INVALID_EVENT';
      eventIndex: number;
      reason: X01Error | DartError | { code: 'MALFORMED_EVENT' };
    };

export function newMatch(config: X01Config, playerCount: number): Result<X01Match, ConfigError> {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    return err({ code: 'INVALID_PLAYER_COUNT' });
  }
  const valid = validateConfig(config);
  if (!valid.ok) {
    return valid;
  }
  return ok({ config: valid.value, playerCount, events: [] });
}

/**
 * Stellt ein Match aus gespeicherten Ereignissen wieder her. Prüft Config, Spielerzahl und jedes
 * Ereignis in Reihenfolge (Struktur, Darts, Regeln); das erste Problem wird mit Index gemeldet.
 */
export function replayMatch(
  config: X01Config,
  playerCount: number,
  events: readonly X01Event[],
): Result<X01Match, ReplayError> {
  const fresh = newMatch(config, playerCount);
  if (!fresh.ok) {
    return fresh;
  }
  const replayed = replayEvents(fresh.value.config, playerCount, events);
  if (!replayed.ok) {
    return err({ code: 'INVALID_EVENT', ...replayed.error });
  }
  return ok({ ...fresh.value, events: [...events] });
}

/** Erwartet ein validiertes Match (über newMatch/addEvent/replayMatch aufgebaut); bleibt total. */
export function computeState(m: X01Match): X01State {
  return foldEvents(m.config, m.playerCount, m.events);
}

export function addEvent(m: X01Match, e: X01Event): Result<X01Match, X01Error> {
  const check = validateEvent(m.config, m.playerCount, m.events, e);
  if (!check.ok) {
    return check;
  }
  return ok({ ...m, events: [...m.events, e] });
}

export function undo(m: X01Match): X01Match {
  if (m.events.length === 0) {
    return m;
  }
  return { ...m, events: m.events.slice(0, -1) };
}
