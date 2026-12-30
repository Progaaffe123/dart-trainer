import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { BackupService } from '../app/backupService';
import { MatchService } from '../app/matchService';
import { GameService } from '../app/gameService';
import { createInMemoryStore, type InMemoryStore } from '../app/inMemoryRepositories';
import { PlayerService } from '../app/playerService';
import { SettingsService } from '../app/settingsService';
import { StatsService } from '../app/statsService';
import { seededRng } from '../core/rng';
import { ServicesProvider } from './services';

/** Rendert mit Diensten über Repositories im Arbeitsspeicher; `store` darf Repositories ersetzen. */
export function renderWithServices(ui: ReactElement, store: InMemoryStore = createInMemoryStore()) {
  let n = 0;
  const idGen = () => `id-${String((n += 1))}`;
  const clock = () => new Date('2026-12-21T10:00:00.000Z');
  const matchService = new MatchService(store.matches, seededRng(1), clock, idGen);
  const gameService = new GameService(store.games, seededRng(1), clock, idGen);
  const playerService = new PlayerService(store.players, clock, idGen);
  const settingsService = new SettingsService(store.settings);
  const backupService = new BackupService(store.backup, clock);
  const statsService = new StatsService(store.matches, store.games);
  const services = { matchService, gameService, playerService, settingsService, backupService, statsService };
  return {
    store,
    ...services,
    ...render(<ServicesProvider services={services}>{ui}</ServicesProvider>),
  };
}
