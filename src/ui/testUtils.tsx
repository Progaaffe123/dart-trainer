import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MatchService } from '../app/matchService';
import { createInMemoryStore, type InMemoryStore } from '../app/inMemoryRepositories';
import { PlayerService } from '../app/playerService';
import { seededRng } from '../core/rng';
import { ServicesProvider } from './services';

/** Rendert mit Diensten über Repositories im Arbeitsspeicher; `store` darf Repositories ersetzen. */
export function renderWithServices(ui: ReactElement, store: InMemoryStore = createInMemoryStore()) {
  let n = 0;
  const idGen = () => `id-${String((n += 1))}`;
  const clock = () => new Date('2026-12-21T10:00:00.000Z');
  const matchService = new MatchService(store.matches, seededRng(1), clock, idGen);
  const playerService = new PlayerService(store.players, clock, idGen);
  return {
    store,
    matchService,
    playerService,
    ...render(<ServicesProvider services={{ matchService, playerService }}>{ui}</ServicesProvider>),
  };
}
