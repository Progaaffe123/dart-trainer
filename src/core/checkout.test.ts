import { describe, expect, it } from 'vitest';
import { minCheckoutDarts, suggestCheckout } from './checkout';
import { dartLabel, dartScore, isDouble, isTriple, type Dart } from './dart';
import type { OutMode } from './x01/config';

const labels = (darts: Dart[] | null): string[] | null => (darts ? darts.map(dartLabel) : null);
const last = (darts: Dart[]): Dart => {
  const d = darts[darts.length - 1];
  if (d === undefined) throw new Error('empty checkout');
  return d;
};
const sum = (darts: Dart[]): number => darts.reduce((s, d) => s + dartScore(d), 0);

describe('suggestCheckout double-out', () => {
  it.each([
    [170, 3, ['T20', 'T20', 'BULL']],
    [167, 3, ['T20', 'T19', 'BULL']],
    [100, 3, ['T20', 'D20']],
    [40, 3, ['D20']],
    [32, 3, ['D16']],
    [50, 1, ['BULL']],
    [2, 3, ['D1']],
    [3, 3, ['S1', 'D1']],
  ] as const)('%i with %i darts', (remaining, darts, expected) => {
    expect(labels(suggestCheckout(remaining, darts, 'double'))).toEqual(expected);
  });

  it.each([1, 159, 162, 163, 165, 166, 168, 169, 171])('%i is not finishable', (remaining) => {
    expect(suggestCheckout(remaining, 3, 'double')).toBeNull();
  });

  it('returns null for 100 with one dart', () => {
    expect(suggestCheckout(100, 1, 'double')).toBeNull();
  });

  it('finds a three dart checkout for 121 ending in a double', () => {
    const result = suggestCheckout(121, 3, 'double');
    expect(result).not.toBeNull();
    expect(result).toHaveLength(3);
    expect(sum(result ?? [])).toBe(121);
    expect(isDouble(last(result ?? []))).toBe(true);
  });

  it.each([0, -5, 2.5, Number.NaN, Number.POSITIVE_INFINITY, 1000])('rejects %s', (remaining) => {
    expect(suggestCheckout(remaining, 3, 'double')).toBeNull();
  });

  it('sums to the remaining score and ends on a double for every finishable score', () => {
    for (let r = 2; r <= 170; r += 1) {
      const result = suggestCheckout(r, 3, 'double');
      if (result === null) continue;
      expect(sum(result)).toBe(r);
      expect(isDouble(last(result))).toBe(true);
      expect(result.length).toBeLessThanOrEqual(3);
    }
  });

  it('uses no more darts than allowed', () => {
    for (const darts of [1, 2, 3] as const) {
      for (let r = 2; r <= 170; r += 1) {
        const result = suggestCheckout(r, darts, 'double');
        if (result !== null) expect(result.length).toBeLessThanOrEqual(darts);
      }
    }
  });
});

describe('suggestCheckout natural routes', () => {
  it.each([
    [170, ['T20', 'T20', 'BULL']],
    [167, ['T20', 'T19', 'BULL']],
    [164, ['T20', 'T18', 'BULL']],
    [161, ['T20', 'T17', 'BULL']],
    [141, ['T20', 'T19', 'D12']],
    [100, ['T20', 'D20']],
    [98, ['T20', 'D19']],
    [95, ['T19', 'D19']],
    [81, ['T19', 'D12']],
    [60, ['S20', 'D20']],
    [36, ['D18']],
    [32, ['D16']],
    [40, ['D20']],
  ] as const)('%i with 3 darts', (remaining, expected) => {
    expect(labels(suggestCheckout(remaining, 3, 'double'))).toEqual(expected);
  });

  it('121 uses no bull and no setup double', () => {
    const setup = (suggestCheckout(121, 3, 'double') ?? []).slice(0, -1);
    expect(setup.some((d) => d.kind === 'hit' && d.number === 25)).toBe(false);
    expect(setup.some(isDouble)).toBe(false);
  });

  it('never uses bull as a setup dart for 2..158', () => {
    for (let r = 2; r <= 158; r += 1) {
      const setup = (suggestCheckout(r, 3, 'double') ?? []).slice(0, -1);
      expect(
        setup.some((d) => d.kind === 'hit' && d.number === 25 && d.multiplier === 2),
        `bull as setup for ${String(r)}`,
      ).toBe(false);
    }
  });
});

describe('suggestCheckout other out modes', () => {
  it('single-out finishes 3 with one dart on S3', () => {
    expect(labels(suggestCheckout(3, 1, 'single'))).toEqual(['S3']);
  });

  it('single-out accepts 1', () => {
    expect(labels(suggestCheckout(1, 1, 'single'))).toEqual(['S1']);
  });

  it('single-out rejects 0 and 181', () => {
    expect(suggestCheckout(0, 3, 'single')).toBeNull();
    expect(suggestCheckout(181, 3, 'single')).toBeNull();
  });

  it('master-out finishes 60 with one dart on T20', () => {
    expect(labels(suggestCheckout(60, 1, 'master'))).toEqual(['T20']);
  });

  it('master-out never ends on a single', () => {
    for (let r = 2; r <= 180; r += 1) {
      const result = suggestCheckout(r, 3, 'master');
      if (result === null) continue;
      const finish = last(result);
      expect(isDouble(finish) || isTriple(finish)).toBe(true);
      expect(sum(result)).toBe(r);
    }
  });

  it('master-out cannot finish 1', () => {
    expect(suggestCheckout(1, 3, 'master' satisfies OutMode)).toBeNull();
  });
});

describe('suggestCheckout result ownership', () => {
  it('returns a fresh array so callers cannot corrupt the cache', () => {
    const first = suggestCheckout(100, 3, 'double');
    first?.pop();
    first?.push({ kind: 'miss' });
    expect(labels(suggestCheckout(100, 3, 'double'))).toEqual(['T20', 'D20']);
  });

});

describe('minCheckoutDarts', () => {
  it.each<[number, 'double' | 'single' | 'master', number | null]>([
    [40, 'double', 1],
    [100, 'double', 2],
    [170, 'double', 3],
    [171, 'double', null],
    [159, 'double', null],
    [60, 'single', 1],
    [0, 'double', null],
  ])('Rest %s (%s) -> %s', (rest, mode, expected) => {
    expect(minCheckoutDarts(rest, mode)).toBe(expected);
  });
});
