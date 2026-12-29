import { describe, expect, it } from 'vitest';
import { COUNTDOWN_MS, countdownValue } from './countdown';

describe('countdownValue', () => {
  it('beginnt beim alten und endet genau beim neuen Wert', () => {
    expect(countdownValue(501, 381, COUNTDOWN_MS, 0)).toBe(501);
    expect(countdownValue(501, 381, COUNTDOWN_MS, COUNTDOWN_MS)).toBe(381);
    expect(countdownValue(501, 381, COUNTDOWN_MS, COUNTDOWN_MS * 3)).toBe(381);
    expect(countdownValue(501, 381, COUNTDOWN_MS, -10)).toBe(501);
  });

  it('dauert zwischen 700 und 900 ms', () => {
    expect(COUNTDOWN_MS).toBeGreaterThanOrEqual(700);
    expect(COUNTDOWN_MS).toBeLessThanOrEqual(900);
  });

  it('zählt nur ganze Zahlen und nie rückwärts', () => {
    let previous = 501;
    for (let t = 0; t <= COUNTDOWN_MS; t += 16) {
      const value = countdownValue(501, 381, COUNTDOWN_MS, t);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeLessThanOrEqual(previous);
      expect(value).toBeGreaterThanOrEqual(381);
      previous = value;
    }
  });

  it('erst schnell, dann langsam: in der ersten Hälfte mehr als drei Viertel des Wegs', () => {
    const half = countdownValue(501, 381, COUNTDOWN_MS, COUNTDOWN_MS / 2);
    expect(501 - half).toBeGreaterThan(0.75 * 120);
    const firstTenth = 501 - countdownValue(501, 381, COUNTDOWN_MS, COUNTDOWN_MS / 10);
    const lastTenth = countdownValue(501, 381, COUNTDOWN_MS, (COUNTDOWN_MS * 9) / 10) - 381;
    expect(firstTenth).toBeGreaterThan(lastTenth);
  });

  it('springt bei Dauer 0 sofort', () => {
    expect(countdownValue(100, 40, 0, 0)).toBe(40);
  });
});
