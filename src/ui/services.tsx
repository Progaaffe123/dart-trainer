import { createContext, useContext, type ReactNode } from 'react';
import type { BackupService } from '../app/backupService';
import type { GameService } from '../app/gameService';
import type { MatchService } from '../app/matchService';
import type { PlayerService } from '../app/playerService';
import type { SettingsService } from '../app/settingsService';
import type { StatsService } from '../app/statsService';

export interface Services {
  matchService: MatchService;
  gameService: GameService;
  playerService: PlayerService;
  settingsService: SettingsService;
  backupService: BackupService;
  statsService: StatsService;
}

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider({ services, children }: { services: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** Programmierfehler (kein Provider) ist eine Exception, kein Laufzeitfehler für Nutzer. */
export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (services === null) {
    throw new Error('useServices wurde außerhalb eines ServicesProvider aufgerufen.');
  }
  return services;
}
