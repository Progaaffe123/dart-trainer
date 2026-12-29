import { parseDart, type Dart } from '../dart';
import { err, ok, type Result } from '../result';
import { aroundTheClockState, type AroundTheClockConfig, type AroundTheClockState } from './aroundTheClock';
import { cricketState, type CricketConfig, type CricketState } from './cricket';
import { SCORING_TARGETS, SCORING_VISITS, scoringState, type ScoringConfig, type ScoringState } from './scoring';

/** Alle Spiele, die allein aus einer Liste von Darts entstehen (X01 hat zusätzlich Summeneingaben). */
export type TrainingConfig = AroundTheClockConfig | ScoringConfig;
export type GameConfig = TrainingConfig | CricketConfig;
export type GameState = AroundTheClockState | ScoringState | CricketState;

export interface Game {
  readonly config: GameConfig;
  readonly playerCount: number;
  readonly darts: readonly Dart[];
}

export type GameConfigError = { code: 'INVALID_CONFIG' } | { code: 'INVALID_PLAYER_COUNT' };
export interface GameOver {
  code: 'GAME_OVER';
}
export type GameReplayError = GameConfigError | { code: 'INVALID_DART'; index: number } | { code: 'DARTS_AFTER_END' };

const PLAYER_LIMITS: Readonly<Record<GameConfig['type'], { min: number; max: number }>> = {
  aroundTheClock: { min: 1, max: 1 },
  scoring: { min: 1, max: 1 },
  cricket: { min: 2, max: 4 },
};

/** Liest Spielregeln aus ungeprüften Daten; `null`, wenn sie ungültig sind. */
function parseConfig(raw: unknown): GameConfig | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { type, field, target, visits } = raw as Record<string, unknown>;
  switch (type) {
    case 'aroundTheClock':
      return field === 'any' || field === 'double' || field === 'triple' ? { type, field } : null;
    case 'scoring': {
      const validTarget = SCORING_TARGETS.find((t) => t === target);
      const validVisits = SCORING_VISITS.find((v) => v === visits);
      return validTarget === undefined || validVisits === undefined
        ? null
        : { type, target: validTarget, visits: validVisits };
    }
    case 'cricket':
      return { type };
    default:
      return null;
  }
}

export function newGame(rawConfig: unknown, playerCount: number): Result<Game, GameConfigError> {
  const config = parseConfig(rawConfig);
  if (config === null) return err({ code: 'INVALID_CONFIG' });
  const { min, max } = PLAYER_LIMITS[config.type];
  if (!Number.isInteger(playerCount) || playerCount < min || playerCount > max) {
    return err({ code: 'INVALID_PLAYER_COUNT' });
  }
  return ok({ config, playerCount, darts: [] });
}

function stateOf(config: GameConfig, playerCount: number, darts: readonly Dart[]): GameState {
  switch (config.type) {
    case 'aroundTheClock':
      return aroundTheClockState(config, darts);
    case 'scoring':
      return scoringState(config, darts);
    case 'cricket':
      return cricketState(playerCount, darts);
  }
}

export function gameState(game: Game): GameState {
  return stateOf(game.config, game.playerCount, game.darts);
}

export function addGameDart(game: Game, dart: Dart): Result<Game, GameOver> {
  if (gameState(game).over) return err({ code: 'GAME_OVER' });
  return ok({ ...game, darts: [...game.darts, dart] });
}

/** Stellt ein Spiel aus gespeicherten, ungeprüften Daten wieder her und prüft dabei alles. */
export function replayGame(
  rawConfig: unknown,
  playerCount: number,
  rawDarts: readonly unknown[],
): Result<Game, GameReplayError> {
  const fresh = newGame(rawConfig, playerCount);
  if (!fresh.ok) return fresh;
  const darts: Dart[] = [];
  for (const [index, raw] of rawDarts.entries()) {
    const dart = parseDart(raw);
    if (!dart.ok) return err({ code: 'INVALID_DART', index });
    darts.push(dart.value);
  }
  const game: Game = { ...fresh.value, darts };
  // Ein beendetes Spiel bleibt beendet: Es genügt, den Stand vor dem letzten Dart zu prüfen.
  if (darts.length > 0 && gameState({ ...game, darts: darts.slice(0, -1) }).over) {
    return err({ code: 'DARTS_AFTER_END' });
  }
  return ok(game);
}
