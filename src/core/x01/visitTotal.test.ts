import { describe, expect, it } from 'vitest';
import { err, ok } from '../result';
import { IMPOSSIBLE_VISIT_TOTALS, validateVisitTotal } from './visitTotal';

const dbl = (total: number, thrown: number, atDouble: number, remaining: number) =>
  validateVisitTotal(total, thrown, atDouble, remaining, 'double', 'straight', true);

describe('validateVisitTotal', () => {
  it('exportiert die unmöglichen Summen', () => {
    expect(IMPOSSIBLE_VISIT_TOTALS).toEqual([163, 166, 169, 172, 173, 175, 176, 178, 179]);
  });

  it.each([181, -1, 1.5, Number.NaN])('Total %s: TOTAL_OUT_OF_RANGE', (t) => {
    const r = dbl(t, 3, 0, 501);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe('TOTAL_OUT_OF_RANGE');
  });

  it.each(IMPOSSIBLE_VISIT_TOTALS)('Total %s: TOTAL_IMPOSSIBLE', (t) => {
    expect(dbl(t, 3, 0, 501)).toEqual(err({ code: 'TOTAL_IMPOSSIBLE', total: t }));
  });

  it('180 ist möglich', () => {
    expect(dbl(180, 3, 0, 501)).toEqual(ok({ bust: false, checkout: false }));
  });

  it('dartsAtDouble > dartsThrown: INVALID_DART_COUNTS', () => {
    expect(dbl(20, 1, 2, 501)).toEqual(err({ code: 'INVALID_DART_COUNTS' }));
  });

  it('Fehlerreihenfolge: Dart-Zahlen vor Bereich', () => {
    expect(dbl(181, 1, 2, 501)).toEqual(err({ code: 'INVALID_DART_COUNTS' }));
  });

  it('Rest 100, Total 100: Checkout', () => {
    expect(dbl(100, 2, 1, 100)).toEqual(ok({ bust: false, checkout: true }));
  });

  it('Total über Rest: Bust ohne Fehler', () => {
    expect(dbl(120, 3, 0, 100)).toEqual(ok({ bust: true, checkout: false }));
  });

  it('Rest 1 nach Summe bei double-out: Bust', () => {
    expect(dbl(99, 3, 0, 100)).toEqual(ok({ bust: true, checkout: false }));
  });

  it('Rest 1 nach Summe bei single-out: kein Bust', () => {
    expect(validateVisitTotal(99, 3, 0, 100, 'single', 'straight', true)).toEqual(
      ok({ bust: false, checkout: false }),
    );
  });

  it('Rest 1 nach Summe bei master-out: Bust', () => {
    expect(validateVisitTotal(99, 3, 0, 100, 'master', 'straight', true)).toEqual(ok({ bust: true, checkout: false }));
  });

  it.each([159, 162, 165, 168])('Rest = Total %s: CHECKOUT_IMPOSSIBLE', (r) => {
    expect(dbl(r, 3, 1, r)).toEqual(err({ code: 'CHECKOUT_IMPOSSIBLE', remaining: r }));
  });

  it('Rest 171 mit Total 171 bei double-out: CHECKOUT_IMPOSSIBLE', () => {
    expect(dbl(171, 3, 1, 171)).toEqual(err({ code: 'CHECKOUT_IMPOSSIBLE', remaining: 171 }));
  });

  it('Rest 170 Checkout möglich', () => {
    expect(dbl(170, 3, 1, 170)).toEqual(ok({ bust: false, checkout: true }));
  });

  it('Double-Out-Checkout mit dartsAtDouble 0: INVALID_DART_COUNTS', () => {
    expect(dbl(100, 3, 0, 100)).toEqual(err({ code: 'INVALID_DART_COUNTS' }));
  });

  it('single-out: Checkout ohne Doppelwurf erlaubt', () => {
    expect(validateVisitTotal(159, 3, 0, 159, 'single', 'straight', true)).toEqual(ok({ bust: false, checkout: true }));
  });

  it('master-out: Checkout 159 erlaubt (keine Double-Out-Sperre)', () => {
    expect(validateVisitTotal(159, 3, 1, 159, 'master', 'straight', true)).toEqual(ok({ bust: false, checkout: true }));
  });

  it('master-out: Checkout mit dartsAtDouble 0: INVALID_DART_COUNTS', () => {
    expect(validateVisitTotal(100, 3, 0, 100, 'master', 'straight', true)).toEqual(err({ code: 'INVALID_DART_COUNTS' }));
  });

  it.each([0, 4, 1.5, Number.NaN])('dartsThrown %s: INVALID_DART_COUNTS', (n) => {
    expect(dbl(20, n, 0, 501)).toEqual(err({ code: 'INVALID_DART_COUNTS' }));
  });

  it.each([-1, 1.5, Number.NaN])('dartsAtDouble %s: INVALID_DART_COUNTS', (n) => {
    expect(dbl(20, 3, n, 501)).toEqual(err({ code: 'INVALID_DART_COUNTS' }));
  });

  it('Rest 100 mit 1 Dart: TOO_FEW_DARTS (min 2)', () => {
    expect(dbl(100, 1, 1, 100)).toEqual(err({ code: 'TOO_FEW_DARTS', remaining: 100, minDarts: 2 }));
  });

  it('Rest 170 mit 2 Darts: TOO_FEW_DARTS (min 3)', () => {
    expect(dbl(170, 2, 1, 170)).toEqual(err({ code: 'TOO_FEW_DARTS', remaining: 170, minDarts: 3 }));
  });

  it('Rest 40 mit 1 Dart: Checkout', () => {
    expect(dbl(40, 1, 1, 40)).toEqual(ok({ bust: false, checkout: true }));
  });

  it('single-out: Rest 60 mit 1 Dart (T20) erlaubt, Rest 100 mit 1 Dart nicht', () => {
    expect(validateVisitTotal(60, 1, 0, 60, 'single', 'straight', true)).toEqual(ok({ bust: false, checkout: true }));
    expect(validateVisitTotal(100, 1, 0, 100, 'single', 'straight', true)).toEqual(
      err({ code: 'TOO_FEW_DARTS', remaining: 100, minDarts: 2 }),
    );
  });

  it('Bust bleibt mit wenigen Darts ein Bust ohne Fehler', () => {
    expect(dbl(120, 1, 1, 100)).toEqual(ok({ bust: true, checkout: false }));
  });

  it('Double-In: erste Summe 0 ist weder Bust noch Checkout', () => {
    expect(validateVisitTotal(0, 3, 0, 501, 'double', 'double', false)).toEqual(ok({ bust: false, checkout: false }));
  });

  it('Double-In: erste Summe > 0 zählt als eingecheckt', () => {
    expect(validateVisitTotal(60, 3, 0, 501, 'double', 'double', false)).toEqual(ok({ bust: false, checkout: false }));
  });
});
