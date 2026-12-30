import { cricketBotDart } from '../core/cricketBot';
import { MISS, type Dart } from '../core/dart';
import { shuffledDoubles } from '../core/games/doubles';
import {
  addGameDart,
  attemptTarget,
  gameState,
  newGame,
  type Game,
  type GameConfig,
  type TrainingConfig,
} from '../core/games/game';
import { bestResult, sameConfig, trainingResult } from '../core/games/record';
import { err, ok, type Result } from '../core/result';
import type { Rng } from '../core/rng';
import type { AppError } from './appError';
import { describeParticipantProblem, originsAfterUndo } from './participants';
import {
  GAME_SCHEMA_VERSION,
  type EventOrigin,
  type GameRepository,
  type Participant,
  type SkippedRecord,
  type StoredGame,
} from './ports';
import { SerialExecutor } from './serialExecutor';

type AppResult<T> = Promise<Result<T, AppError>>;

const GAME_ENDED: AppError = { code: 'GAME', error: { code: 'MATCH_OVER' } };

export interface TrainingRecord {
  /** Bestes Ergebnis (Darts oder Punkte); `null` ohne beendetes Training. */
  best: number | null;
  /** So viele beendete Spiele waren nicht lesbar; der Rekord kann dann unvollständig sein. */
  skipped: number;
}

function invalidSetup(reason: string): { ok: false; error: AppError } {
  return err({ code: 'INVALID_SETUP', reason });
}

function describePlayerCount(config: GameConfig): string {
  return config.type === 'cricket'
    ? 'Cricket braucht 2 bis 4 Teilnehmer.'
    : 'Ein Training spielt immer ein Spieler allein.';
}

/** Der Teilnehmer am Zug; beim Training immer der einzige. */
function participantOnTurn(stored: StoredGame): Participant | undefined {
  const state = gameState(stored.game);
  return stored.participants[state.type === 'cricket' ? state.currentPlayer : 0];
}

/**
 * Anwendungsfälle für Trainingsspiele und Cricket. Wie beim MatchService wird jede Änderung
 * gespeichert, bevor Erfolg gemeldet wird, und alle Operationen laufen nacheinander.
 */
export class GameService {
  private readonly serial = new SerialExecutor();

  constructor(
    private readonly games: GameRepository,
    private readonly rng: Rng,
    private readonly clock: () => Date,
    private readonly idGen: () => string,
  ) {}

  /** Beim Doppel-Training „zufällig“ wird die Reihenfolge hier jedes Mal neu ausgelost. */
  start(config: GameConfig, participants: readonly Participant[]): AppResult<StoredGame> {
    return this.serial.run(async () => {
      const game = newGame(this.withDrawnOrder(config), participants.length);
      if (!game.ok) {
        return invalidSetup(
          game.error.code === 'INVALID_PLAYER_COUNT' ? describePlayerCount(config) : 'Die Spielregeln sind ungültig.',
        );
      }
      const problem = describeParticipantProblem(participants);
      if (problem !== null) return invalidSetup(problem);
      if (!participants.some((p) => p.kind === 'human')) {
        return invalidSetup('Es muss mindestens ein menschlicher Spieler dabei sein.');
      }
      const now = this.clock().toISOString();
      return this.persist({
        schemaVersion: GAME_SCHEMA_VERSION,
        id: this.idGen(),
        createdAt: now,
        updatedAt: now,
        finishedAt: null,
        abortedAt: null,
        participants: participants.map((p) => ({ ...p })),
        game: game.value,
        eventOrigins: [],
      });
    });
  }

  throwDart(id: string, dart: Dart): AppResult<StoredGame> {
    return this.humanDart(id, () => ok(dart));
  }

  /**
   * Übungen mit festem Ziel: getroffen oder nicht. Das Ziel wird erst hier aus dem gespeicherten
   * Stand bestimmt, damit auch schnell getippte Treffer dem richtigen Feld gelten.
   */
  recordAttempt(id: string, hit: boolean): AppResult<StoredGame> {
    return this.humanDart(id, ({ game }) => {
      const target = attemptTarget(game);
      if (target === null) {
        return invalidSetup('„Getroffen“ und „Daneben“ gibt es nur bei Übungen mit festem Ziel.');
      }
      return ok(hit ? target : MISS);
    });
  }

  /** Wirft genau einen Dart für den Bot am Zug und speichert ihn. */
  playBotDart(id: string): AppResult<StoredGame> {
    return this.change(id, (stored) => {
      const state = gameState(stored.game);
      const participant = participantOnTurn(stored);
      if (state.type !== 'cricket' || state.over || participant?.kind !== 'bot') return err({ code: 'NOT_BOT_TURN' });
      return this.withDart(stored, cricketBotDart(state, participant.skill, this.rng), 'bot');
    });
  }

  /** Nimmt den letzten menschlichen Dart samt nachfolgender Bot-Darts zurück. */
  undo(id: string): AppResult<StoredGame> {
    return this.change(id, (stored) => {
      const origins = originsAfterUndo(stored.eventOrigins);
      if (origins === null) return ok(stored);
      return ok(this.withGame(stored, { ...stored.game, darts: stored.game.darts.slice(0, origins.length) }, origins));
    });
  }

  /** Bricht ein laufendes Spiel ab: nicht gewertet, nicht fortsetzbar, die Darts bleiben gespeichert. */
  abort(id: string): AppResult<StoredGame> {
    return this.serial.run(async () => {
      const loaded = await this.fetch(id);
      if (!loaded.ok || loaded.value.abortedAt !== null) return loaded;
      if (loaded.value.finishedAt !== null) return err(GAME_ENDED);
      const now = this.clock().toISOString();
      return this.persist({ ...loaded.value, updatedAt: now, abortedAt: now });
    });
  }

  load(id: string): AppResult<StoredGame> {
    return this.serial.run(() => this.fetch(id));
  }

  /** Das zuletzt gespielte unfertige Spiel (oder `null`) und die nicht lesbaren Datensätze. */
  resume(): AppResult<{ game: StoredGame | null; skipped: SkippedRecord[] }> {
    return this.serial.run(async () => {
      const r = await this.games.findUnfinished();
      return r.ok ? r : err({ code: 'STORAGE', error: r.error });
    });
  }

  /** Bestes beendetes Ergebnis des Spielers mit genau diesen Regeln; `exceptId` bleibt außen vor. */
  record(config: TrainingConfig, playerId: string, exceptId?: string): AppResult<TrainingRecord> {
    return this.serial.run(async () => {
      const r = await this.games.listFinished();
      if (!r.ok) return err({ code: 'STORAGE', error: r.error });
      const results = r.value.games
        .filter(
          (g) =>
            g.id !== exceptId &&
            sameConfig(g.game.config, config) &&
            g.participants.some((p) => p.kind === 'human' && p.playerId === playerId),
        )
        .map((g) => trainingResult(gameState(g.game)))
        .filter((n) => n !== null);
      return ok({ best: bestResult(config.type, results), skipped: r.value.skipped.length });
    });
  }

  private withDrawnOrder(config: GameConfig): GameConfig {
    return config.type === 'doubles' && config.order === 'random'
      ? { ...config, sequence: shuffledDoubles(this.rng) }
      : config;
  }

  private humanDart(id: string, dartFor: (stored: StoredGame) => Result<Dart, AppError>): AppResult<StoredGame> {
    return this.change(id, (stored) => {
      if (gameState(stored.game).over) return err(GAME_ENDED);
      // Die Sperre der Tastatur greift erst beim nächsten Rendern; hier gilt der gespeicherte Stand.
      if (participantOnTurn(stored)?.kind === 'bot') return err({ code: 'NOT_HUMAN_TURN' });
      const dart = dartFor(stored);
      return dart.ok ? this.withDart(stored, dart.value, 'human') : dart;
    });
  }

  private withDart(stored: StoredGame, dart: Dart, origin: EventOrigin): Result<StoredGame, AppError> {
    const added = addGameDart(stored.game, dart);
    return added.ok ? ok(this.withGame(stored, added.value, [...stored.eventOrigins, origin])) : err(GAME_ENDED);
  }

  private withGame(stored: StoredGame, game: Game, eventOrigins: EventOrigin[]): StoredGame {
    const now = this.clock().toISOString();
    return { ...stored, game, eventOrigins, updatedAt: now, finishedAt: gameState(game).over ? now : null };
  }

  /** Laden, ändern, speichern als ein Schritt; abgebrochene Spiele nehmen keine Änderungen an. */
  private change(id: string, op: (stored: StoredGame) => Result<StoredGame, AppError>): AppResult<StoredGame> {
    return this.serial.run(async () => {
      const loaded = await this.fetch(id);
      if (!loaded.ok) return loaded;
      if (loaded.value.abortedAt !== null) return err({ code: 'MATCH_ABORTED' });
      const next = op(loaded.value);
      return next.ok && next.value !== loaded.value ? this.persist(next.value) : next;
    });
  }

  private async fetch(id: string): AppResult<StoredGame> {
    const r = await this.games.get(id);
    return r.ok ? r : err({ code: 'STORAGE', error: r.error });
  }

  private async persist(next: StoredGame): AppResult<StoredGame> {
    const saved = await this.games.save(next);
    return saved.ok ? ok(next) : err({ code: 'STORAGE', error: saved.error });
  }
}
