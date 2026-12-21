import type { BotSkill } from '../core/bot';
import type { Result } from '../core/result';
import type { X01Match } from '../core/x01/match';

export interface Player {
  id: string;
  name: string;
  createdAt: string;
}

export type Participant = { kind: 'human'; playerId: string } | { kind: 'bot'; name: string; skill: BotSkill };

export type EventOrigin = 'human' | 'bot';

export interface StoredMatch {
  schemaVersion: 1;
  id: string;
  createdAt: string;
  updatedAt: string;
  /** `null`, solange das Spiel läuft. */
  finishedAt: string | null;
  participants: Participant[];
  match: X01Match;
  /** Wer jedes Ereignis erzeugt hat; gleiche Länge wie `match.events`. */
  eventOrigins: EventOrigin[];
}

export interface StorageError {
  code: 'STORAGE_UNAVAILABLE' | 'QUOTA_EXCEEDED' | 'NOT_FOUND' | 'CORRUPT_DATA' | 'UNKNOWN';
  message: string;
}

export interface PlayerRepository {
  list(): Promise<Result<Player[], StorageError>>;
  save(p: Player): Promise<Result<void, StorageError>>;
}

export interface MatchRepository {
  save(m: StoredMatch): Promise<Result<void, StorageError>>;
  get(id: string): Promise<Result<StoredMatch, StorageError>>;
  /** Das zuletzt aktualisierte unfertige Spiel, sonst `null`. */
  findUnfinished(): Promise<Result<StoredMatch | null, StorageError>>;
  /** Beendete Spiele, zuletzt beendetes zuerst. */
  listFinished(): Promise<Result<StoredMatch[], StorageError>>;
}
