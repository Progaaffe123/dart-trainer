import { describe, expect, it } from 'vitest';
import { seededRng } from './rng';

describe('seededRng', () => {
  it('liefert für denselben Seed dieselbe Folge', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('liefert für verschiedene Seeds verschiedene Folgen', () => {
    const a = seededRng(1);
    const b = seededRng(2);
    expect(Array.from({ length: 5 }, () => a())).not.toEqual(Array.from({ length: 5 }, () => b()));
  });

  it('liefert nur Werte in [0, 1) und streut über den Bereich', () => {
    const rng = seededRng(42);
    const values = Array.from({ length: 10_000 }, () => rng());
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
  });
});
