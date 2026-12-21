import { err, ok, type Result } from '../result';
import { MAX_PLAYERS, MIN_PLAYERS, validateConfig, type ConfigError, type X01Config } from './config';
import type { X01Error } from './errors';
import { foldEvents, validateEvent, type X01Event, type X01State } from './state';

export type { ConfigError, InMode, OutMode, X01Config } from './config';
export { validateConfig } from './config';
export type { X01Error } from './errors';
export type { LegWinner, VisitRecord, X01Event, X01State } from './state';

export interface X01Match {
  readonly config: X01Config;
  readonly playerCount: number;
  readonly events: readonly X01Event[];
}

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
