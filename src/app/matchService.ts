import { botDart, validateBotSkill } from '../core/bot';
import type { Dart } from '../core/dart';
import { err, ok, type Result } from '../core/result';
import type { Rng } from '../core/rng';
import {
  addEvent,
  computeState,
  newMatch,
  type ConfigError,
  type X01Config,
  type X01Event,
  type X01Match,
} from '../core/x01/match';
import type { AppError } from './appError';
import {
  MATCH_SCHEMA_VERSION,
  type EventOrigin,
  type MatchRepository,
  type Participant,
  type SkippedRecord,
  type StoredMatch,
} from './ports';

export type { AppError } from './appError';
export { describeAppError } from './appError';

type AppResult<T> = Promise<Result<T, AppError>>;

const MIN_PARTICIPANTS = 1;
const MAX_PARTICIPANTS = 4;

function describeConfigError(e: ConfigError): string {
  switch (e.code) {
    case 'INVALID_PLAYER_COUNT':
      return 'Es sind 1 bis 4 Spieler erlaubt.';
    case 'INVALID_LEGS':
      return 'Die Anzahl der Legs muss eine ganze Zahl ab 1 sein.';
    case 'INVALID_SETS':
      return 'Die Anzahl der Sets muss eine ganze Zahl ab 1 sein.';
    case 'INVALID_START_SCORE':
      return 'Die Startpunktzahl muss 301, 501 oder 701 sein.';
  }
}

function invalidSetup(reason: string): { ok: false; error: AppError } {
  return err({ code: 'INVALID_SETUP', reason });
}

function validateParticipants(participants: readonly Participant[]): string | null {
  if (participants.length < MIN_PARTICIPANTS || participants.length > MAX_PARTICIPANTS) {
    return 'Es sind 1 bis 4 Teilnehmer erlaubt.';
  }
  for (const p of participants) {
    if (p.kind === 'human' && p.playerId.trim() === '') {
      return 'Ein menschlicher Spieler hat keine Kennung.';
    }
    if (p.kind === 'bot' && !validateBotSkill(p.skill).ok) {
      return 'Die Stärke des Bots ist ungültig (Average 20 bis 110).';
    }
  }
  return null;
}

/**
 * Anwendungsfälle rund um ein X01-Spiel. Jede Änderung wird gespeichert, bevor Erfolg gemeldet wird;
 * Operationen laufen pro Instanz nacheinander, damit schnelle Eingaben nicht kollidieren.
 */
export class MatchService {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly matches: MatchRepository,
    private readonly rng: Rng,
    private readonly clock: () => Date,
    private readonly idGen: () => string,
  ) {}

  start(config: X01Config, participants: Participant[]): AppResult<StoredMatch> {
    return this.enqueue(async () => {
      const problem = validateParticipants(participants);
      if (problem !== null) return invalidSetup(problem);
      const match = newMatch(config, participants.length);
      if (!match.ok) return invalidSetup(describeConfigError(match.error));
      const now = this.clock().toISOString();
      return this.persist({
        schemaVersion: MATCH_SCHEMA_VERSION,
        id: this.idGen(),
        createdAt: now,
        updatedAt: now,
        finishedAt: null,
        abortedAt: null,
        participants: participants.map((p) => ({ ...p })),
        match: match.value,
        eventOrigins: [],
      });
    });
  }

  throwDart(id: string, dart: Dart): AppResult<StoredMatch> {
    return this.humanEvent(id, { type: 'dart', dart });
  }

  enterVisitTotal(
    id: string,
    total: number,
    dartsThrown: 1 | 2 | 3,
    dartsAtDouble: 0 | 1 | 2 | 3,
  ): AppResult<StoredMatch> {
    return this.humanEvent(id, {
      type: 'visitTotal',
      total,
      dartsThrown,
      dartsAtDouble,
    });
  }

  /** Wirft genau einen Dart für den Bot am Zug und speichert ihn. */
  playBotDart(id: string): AppResult<StoredMatch> {
    return this.enqueue(async () => {
      const loaded = await this.loadRunning(id);
      if (!loaded.ok) return loaded;
      const stored = loaded.value;
      const state = computeState(stored.match);
      const participant = stored.participants[state.currentPlayer];
      if (state.winner !== null || participant?.kind !== 'bot') return err({ code: 'NOT_BOT_TURN' });
      const dart = botDart(state, state.currentPlayer, stored.match.config, participant.skill, this.rng);
      const added = addEvent(stored.match, { type: 'dart', dart });
      if (!added.ok) return err({ code: 'GAME', error: added.error });
      return this.persist(this.withMatch(stored, added.value, [...stored.eventOrigins, 'bot']));
    });
  }

  /** Nimmt die letzte menschliche Eingabe samt nachfolgender Bot-Darts zurück. */
  undo(id: string): AppResult<StoredMatch> {
    return this.enqueue(async () => {
      const loaded = await this.loadRunning(id);
      if (!loaded.ok) return loaded;
      const stored = loaded.value;
      if (!stored.eventOrigins.includes('human')) return ok(stored);

      const origins = [...stored.eventOrigins];
      while (origins[origins.length - 1] === 'bot') origins.pop();
      origins.pop();
      const match: X01Match = {
        ...stored.match,
        events: stored.match.events.slice(0, origins.length),
      };
      return this.persist(this.withMatch(stored, match, origins));
    });
  }

  /**
   * Bricht ein laufendes Spiel ab: Es wird nicht gewertet und nicht mehr zum Fortsetzen
   * angeboten, seine Darts bleiben gespeichert. Erneutes Abbrechen ändert nichts.
   */
  abort(id: string): AppResult<StoredMatch> {
    return this.enqueue(async () => {
      const loaded = await this.loadRaw(id);
      if (!loaded.ok) return loaded;
      const stored = loaded.value;
      if (stored.abortedAt !== null) return ok(stored);
      if (stored.finishedAt !== null) return err({ code: 'GAME', error: { code: 'MATCH_OVER' } });
      const now = this.clock().toISOString();
      return this.persist({ ...stored, updatedAt: now, abortedAt: now });
    });
  }

  /** Das zuletzt gespielte unfertige Spiel (oder `null`) und die Datensätze, die nicht geladen werden konnten. */
  resume(): AppResult<{ match: StoredMatch | null; skipped: SkippedRecord[] }> {
    return this.enqueue(async () => {
      const r = await this.matches.findUnfinished();
      return r.ok ? r : err({ code: 'STORAGE', error: r.error });
    });
  }

  private humanEvent(id: string, event: X01Event): AppResult<StoredMatch> {
    return this.enqueue(async () => {
      const loaded = await this.loadRunning(id);
      if (!loaded.ok) return loaded;
      const stored = loaded.value;
      // Die Sperre der Tastatur greift erst beim nächsten Rendern; hier gilt der gespeicherte Stand.
      const state = computeState(stored.match);
      if (state.winner === null && stored.participants[state.currentPlayer]?.kind === 'bot') {
        return err({ code: 'NOT_HUMAN_TURN' });
      }
      const added = addEvent(stored.match, event);
      if (!added.ok) return err({ code: 'GAME', error: added.error });
      return this.persist(this.withMatch(stored, added.value, [...stored.eventOrigins, 'human']));
    });
  }

  private withMatch(stored: StoredMatch, match: X01Match, eventOrigins: EventOrigin[]): StoredMatch {
    const now = this.clock().toISOString();
    const over = computeState(match).winner !== null;
    return {
      ...stored,
      match,
      eventOrigins,
      updatedAt: now,
      finishedAt: over ? (stored.finishedAt ?? now) : null,
    };
  }

  /** Lädt ein Spiel (in der Warteschlange, also nach allen laufenden Änderungen). */
  load(id: string): AppResult<StoredMatch> {
    return this.enqueue(() => this.loadRaw(id));
  }

  private async loadRaw(id: string): AppResult<StoredMatch> {
    const r = await this.matches.get(id);
    return r.ok ? r : err({ code: 'STORAGE', error: r.error });
  }

  /** Wie `loadRaw`, aber ein abgebrochenes Spiel nimmt keine Änderungen mehr an. */
  private async loadRunning(id: string): AppResult<StoredMatch> {
    const loaded = await this.loadRaw(id);
    return loaded.ok && loaded.value.abortedAt !== null ? err({ code: 'MATCH_ABORTED' }) : loaded;
  }

  private async persist(next: StoredMatch): AppResult<StoredMatch> {
    const saved = await this.matches.save(next);
    return saved.ok ? ok(next) : err({ code: 'STORAGE', error: saved.error });
  }

  private enqueue<T>(op: () => AppResult<T>): AppResult<T> {
    const run = this.tail.then(op);
    this.tail = run.catch(() => undefined);
    return run;
  }
}
