import { describe, expect, it } from 'vitest';
import {
  BOARD_ORDER,
  MISS,
  createDart,
  dartLabel,
  dartScore,
  isDouble,
  isTriple,
  parseDart,
  type Dart,
  type Multiplier,
} from './dart';

function hit(number: number, multiplier: Multiplier): Dart {
  const result = createDart(number, multiplier);
  if (!result.ok) {
    throw new Error(`Testaufbau fehlgeschlagen: ${result.error.code}`);
  }
  return result.value;
}

describe('createDart', () => {
  it('erzeugt gültige Darts', () => {
    expect(createDart(20, 3)).toEqual({
      ok: true,
      value: { kind: 'hit', number: 20, multiplier: 3 },
    });
    expect(createDart(25, 2).ok).toBe(true);
    expect(createDart(25, 1).ok).toBe(true);
  });

  it('lehnt Triple-Bull ab', () => {
    expect(createDart(25, 3)).toEqual({ ok: false, error: { code: 'TRIPLE_BULL' } });
  });

  it.each([0, 21, -1, 24, 26, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'lehnt ungültige Zahl %s ab',
    (n) => {
      const result = createDart(n, 1);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_NUMBER');
      }
    },
  );

  it('meldet die ungültige Zahl im Fehler', () => {
    expect(createDart(21, 1)).toEqual({ ok: false, error: { code: 'INVALID_NUMBER', number: 21 } });
    expect(createDart(0, 1)).toEqual({ ok: false, error: { code: 'INVALID_NUMBER', number: 0 } });
  });

  it('prüft die Zahl vor Triple-Bull', () => {
    expect(createDart(26, 3)).toEqual({ ok: false, error: { code: 'INVALID_NUMBER', number: 26 } });
  });
});

describe('dartScore', () => {
  it('berechnet Punkte', () => {
    expect(dartScore(hit(20, 3))).toBe(60);
    expect(dartScore(hit(25, 2))).toBe(50);
    expect(dartScore(hit(25, 1))).toBe(25);
    expect(dartScore(hit(5, 1))).toBe(5);
    expect(dartScore(MISS)).toBe(0);
  });
});

describe('isDouble / isTriple', () => {
  it('erkennt Doppel inklusive Bull', () => {
    expect(isDouble(hit(16, 2))).toBe(true);
    expect(isDouble(hit(25, 2))).toBe(true);
    expect(isDouble(hit(25, 1))).toBe(false);
    expect(isDouble(hit(16, 1))).toBe(false);
    expect(isDouble(MISS)).toBe(false);
  });

  it('erkennt Triple', () => {
    expect(isTriple(hit(20, 3))).toBe(true);
    expect(isTriple(hit(20, 2))).toBe(false);
    expect(isTriple(MISS)).toBe(false);
  });
});

describe('dartLabel', () => {
  it('liefert Kurzbezeichnungen', () => {
    expect(dartLabel(hit(20, 3))).toBe('T20');
    expect(dartLabel(hit(16, 2))).toBe('D16');
    expect(dartLabel(hit(5, 1))).toBe('S5');
    expect(dartLabel(hit(25, 1))).toBe('25');
    expect(dartLabel(hit(25, 2))).toBe('BULL');
    expect(dartLabel(MISS)).toBe('MISS');
  });
});

describe('MISS', () => {
  it('ist ein eingefrorener Fehlwurf', () => {
    expect(MISS).toEqual({ kind: 'miss' });
    expect(Object.isFrozen(MISS)).toBe(true);
  });
});

describe('BOARD_ORDER', () => {
  it('enthält die 20 Felder in Scheibenreihenfolge', () => {
    expect(BOARD_ORDER).toEqual([20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5]);
    expect([...BOARD_ORDER].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});

describe('parseDart', () => {
  it.each<[unknown, Dart]>([
    [{ kind: 'miss' }, MISS],
    [{ kind: 'hit', number: 20, multiplier: 3, extra: 1 }, { kind: 'hit', number: 20, multiplier: 3 }],
  ])('liest %o', (raw, dart) => {
    expect(parseDart(raw)).toEqual({ ok: true, value: dart });
  });

  it.each<[unknown]>([[null], ['T20'], [{}], [{ kind: 'hit', number: '20', multiplier: 1 }], [{ kind: 'hit', number: 20, multiplier: 4 }]])(
    'meldet kaputte Struktur: %o',
    (raw) => {
      expect(parseDart(raw)).toEqual({ ok: false, error: { code: 'MALFORMED_DART' } });
    },
  );

  it('meldet unmögliche Felder', () => {
    expect(parseDart({ kind: 'hit', number: 25, multiplier: 3 })).toEqual({ ok: false, error: { code: 'TRIPLE_BULL' } });
  });
});
