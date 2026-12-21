import { err, ok, type Result } from '../core/result';
import type { AppError } from './appError';
import type { Player, PlayerRepository } from './ports';

export const MAX_PLAYER_NAME_LENGTH = 20;

/** Anwendungsfälle rund um Spielerprofile. */
export class PlayerService {
  constructor(
    private readonly players: PlayerRepository,
    private readonly clock: () => Date,
    private readonly idGen: () => string,
  ) {}

  async list(): Promise<Result<Player[], AppError>> {
    const r = await this.players.list();
    return r.ok ? r : err({ code: 'STORAGE', error: r.error });
  }

  async create(name: string): Promise<Result<Player, AppError>> {
    const trimmed = name.trim();
    if (trimmed === '') return err({ code: 'INVALID_PLAYER_NAME', reason: 'EMPTY' });
    if (trimmed.length > MAX_PLAYER_NAME_LENGTH) return err({ code: 'INVALID_PLAYER_NAME', reason: 'TOO_LONG' });

    const existing = await this.list();
    if (!existing.ok) return existing;
    const key = trimmed.toLocaleLowerCase('de');
    if (existing.value.some((p) => p.name.toLocaleLowerCase('de') === key)) {
      return err({ code: 'INVALID_PLAYER_NAME', reason: 'DUPLICATE' });
    }

    const player: Player = { id: this.idGen(), name: trimmed, createdAt: this.clock().toISOString() };
    const saved = await this.players.save(player);
    return saved.ok ? ok(player) : err({ code: 'STORAGE', error: saved.error });
  }
}
