import { createContext, useContext, type ReactNode } from 'react';
import type { MatchService } from '../app/matchService';
import type { PlayerService } from '../app/playerService';

export interface Services {
  matchService: MatchService;
  playerService: PlayerService;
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
