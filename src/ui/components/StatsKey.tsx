import type { ReactNode } from 'react';
import { useStatsLink } from '../statsLink';

interface StatsKeyProps {
  /** Auswertung des laufenden Spiels. */
  current: () => ReactNode;
  disabled: boolean;
}

/** Kleine Taste im Spielbildschirm: öffnet die Statistik, ohne das Spiel zu verlassen. */
export function StatsKey({ current, disabled }: StatsKeyProps) {
  const stats = useStatsLink();
  if (stats === null) return null;
  return (
    <button
      type="button"
      className="key play__stats"
      aria-label="Statistik"
      disabled={disabled}
      onClick={() => {
        stats.open(current());
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 20v-7M12 20V4M19 20v-11" />
      </svg>
    </button>
  );
}
