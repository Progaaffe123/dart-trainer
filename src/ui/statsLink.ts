import { createContext, useContext, type ReactNode } from 'react';

export interface StatsLink {
  /** Öffnet die Statistik; `current` ist die Auswertung des Spiels, aus dem heraus sie geöffnet wird. */
  open: (current?: ReactNode) => void;
  /** Solange offen, ist der Bildschirm darunter verborgen: Bot und Pausen warten. */
  isOpen: boolean;
}

export const StatsLinkContext = createContext<StatsLink | null>(null);

/** `null` außerhalb eines StatsHost: Dann gibt es keinen Statistik-Knopf. */
export function useStatsLink(): StatsLink | null {
  return useContext(StatsLinkContext);
}
