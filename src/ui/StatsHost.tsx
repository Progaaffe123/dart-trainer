import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StatsScreen } from './screens/StatsScreen';
import { StatsLinkContext } from './statsLink';

/**
 * Zeigt die Statistik anstelle des Bildschirms darunter. Der bleibt mit seinem ganzen Zustand bestehen
 * und ist nur verborgen, damit es nach dem Schließen an derselben Stelle weitergeht.
 */
export function StatsHost({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ current: ReactNode } | null>(null);
  const scrollBefore = useRef(0);
  const isOpen = shown !== null;

  const open = useCallback((current: ReactNode = null) => {
    scrollBefore.current = document.documentElement.scrollTop;
    setShown({ current });
  }, []);
  const link = useMemo(() => ({ open, isOpen }), [open, isOpen]);

  useLayoutEffect(() => {
    document.documentElement.scrollTop = isOpen ? 0 : scrollBefore.current;
  }, [isOpen]);

  return (
    <StatsLinkContext.Provider value={link}>
      <div className="app-screen" hidden={isOpen}>
        {children}
      </div>
      {shown !== null && (
        <StatsScreen
          current={shown.current}
          onBack={() => {
            setShown(null);
          }}
        />
      )}
    </StatsLinkContext.Provider>
  );
}
