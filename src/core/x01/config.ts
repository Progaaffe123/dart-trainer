import { err, ok, type Result } from '../result';

export type InMode = 'straight' | 'double';
export type OutMode = 'double' | 'single' | 'master';

export interface X01Config {
  readonly startScore: 301 | 501 | 701;
  readonly inMode: InMode;
  readonly outMode: OutMode;
  /** First-to: Legs, die zum Gewinn eines Sets nötig sind. */
  readonly legsToWinSet: number;
  /** First-to: Sets, die zum Matchgewinn nötig sind (1 = ohne Sets). */
  readonly setsToWinMatch: number;
}

export type ConfigError =
  | { code: 'INVALID_PLAYER_COUNT' }
  | { code: 'INVALID_LEGS' }
  | { code: 'INVALID_SETS' }
  | { code: 'INVALID_START_SCORE' };

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 4;

const START_SCORES: readonly number[] = [301, 501, 701];

function isPositiveInteger(n: number): boolean {
  return Number.isInteger(n) && n >= 1;
}

export function validateConfig(c: X01Config): Result<X01Config, ConfigError> {
  if (!START_SCORES.includes(c.startScore)) {
    return err({ code: 'INVALID_START_SCORE' });
  }
  if (!isPositiveInteger(c.legsToWinSet)) {
    return err({ code: 'INVALID_LEGS' });
  }
  if (!isPositiveInteger(c.setsToWinMatch)) {
    return err({ code: 'INVALID_SETS' });
  }
  return ok(c);
}
