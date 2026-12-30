import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StatsScreen } from './screens/StatsScreen';
import { StatsLinkContext } from './statsLink';

/**
 * Zeigt die Statistik anstelle des Bildschirms darunter. Der bleibt mit seinem ganzen Zustand bestehen
 * und ist nur verborgen, damit es nach dem Schließen an derselben Stelle weitergeht.
 */
export function StatsHost({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ current: ReactNode } | null>(null);
  const before = useRef<{ scroll: number; focus: Element | null }>({ scroll: 0, focus: null });
  const isOpen = shown !== null;

  const open = useCallback((current: ReactNode = null) => {
    before.current = { scroll: document.documentElement.scrollTop, focus: document.activeElement };
    setShown({ current });
  }, []);
  const link = useMemo(() => ({ open, isOpen }), [open, isOpen]);

  useLayoutEffect(() => {
    if (isOpen) {
      document.documentElement.scrollTop = 0;
      return;
    }
    const { scroll, focus } = before.current;
    if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
    document.documentElement.scrollTop = scroll;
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
