import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COUNTDOWN_MS } from './countdown';
import { useCountdown } from './useCountdown';

function Shown({ value }: { value: number }) {
  return <span data-testid="shown">{useCountdown(value)}</span>;
}

const shown = () => Number(screen.getByTestId('shown').textContent);
const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

function stubMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: reduce && query === '(prefers-reduced-motion: reduce)', media: query }),
  );
}

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('zählt einen kleineren Rest sichtbar herunter: erst schnell, dann langsam', () => {
    stubMotion(false);
    const { rerender } = render(<Shown value={501} />);
    rerender(<Shown value={381} />);
    expect(shown()).toBe(501);
    advance(COUNTDOWN_MS / 4);
    const quarter = shown();
    expect(quarter).toBeLessThan(501);
    expect(quarter).toBeGreaterThan(381);
    advance(COUNTDOWN_MS / 4);
    const half = shown();
    expect(501 - quarter).toBeGreaterThan(quarter - half);
    advance(COUNTDOWN_MS);
    expect(shown()).toBe(381);
  });

  it('springt bei größerem Rest (Rückgängig, neues Leg) sofort', () => {
    stubMotion(false);
    const { rerender } = render(<Shown value={381} />);
    rerender(<Shown value={501} />);
    expect(shown()).toBe(501);
  });

  it('springt bei reduzierter Bewegung sofort', () => {
    stubMotion(true);
    const { rerender } = render(<Shown value={501} />);
    rerender(<Shown value={381} />);
    expect(shown()).toBe(381);
  });

  it('springt ohne matchMedia sofort', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { rerender } = render(<Shown value={501} />);
    rerender(<Shown value={381} />);
    expect(shown()).toBe(381);
  });

  it('ein neuer Wert mitten im Zählen zählt vom gerade gezeigten Wert weiter', () => {
    stubMotion(false);
    const { rerender } = render(<Shown value={501} />);
    rerender(<Shown value={441} />);
    advance(COUNTDOWN_MS / 2);
    const middle = shown();
    expect(middle).toBeGreaterThan(441);
    rerender(<Shown value={381} />);
    expect(shown()).toBe(middle);
    advance(COUNTDOWN_MS * 2);
    expect(shown()).toBe(381);
  });

  it('Rückgängig mitten im Zählen springt sofort auf den neuen Wert', () => {
    stubMotion(false);
    const { rerender } = render(<Shown value={501} />);
    rerender(<Shown value={381} />);
    advance(COUNTDOWN_MS / 2);
    rerender(<Shown value={501} />);
    expect(shown()).toBe(501);
    advance(COUNTDOWN_MS);
    expect(shown()).toBe(501);
  });

  it('hält beim Entfernen keine Animation am Laufen', () => {
    stubMotion(false);
    const { rerender, unmount } = render(<Shown value={501} />);
    rerender(<Shown value={381} />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
