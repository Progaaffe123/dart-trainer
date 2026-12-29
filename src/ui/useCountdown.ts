import { useEffect, useState } from 'react';
import { COUNTDOWN_MS, countdownValue } from './countdown';

/** Animation erlaubt? Ohne matchMedia (z. B. sehr alte Browser) oder bei reduzierter Bewegung nicht. */
function motionAllowed(): boolean {
  // Die Typen sehen matchMedia als immer vorhanden; jsdom und alte Browser haben es nicht.
  const available: unknown = Reflect.get(window, 'matchMedia');
  return typeof available === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface Countdown {
  /** Der echte Wert. */
  target: number;
  /** Startwert des laufenden Herunterzählens. */
  from: number;
  /** Gerade angezeigter Wert. */
  shown: number;
}

/**
 * Angezeigter Wert, der bei kleinerem `target` in `COUNTDOWN_MS` herunterzählt (erst schnell, dann
 * langsam). Größere Werte (Rückgängig, neues Leg) und reduzierte Bewegung springen sofort.
 */
export function useCountdown(target: number): number {
  const [state, setState] = useState<Countdown>({ target, from: target, shown: target });

  if (state.target !== target) {
    const animate = target < state.shown && motionAllowed();
    setState({ target, from: state.shown, shown: animate ? state.shown : target });
  }

  const { from, target: to } = state;
  const running = state.shown !== to;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const value = countdownValue(from, to, COUNTDOWN_MS, now - start);
      setState((s) => (s.target === to ? { ...s, shown: value } : s));
      if (value !== to) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [from, to, running]);

  return state.target === target ? state.shown : target;
}
