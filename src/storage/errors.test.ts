import { describe, expect, it } from 'vitest';
import { toStorageError } from './errors';

function named(name: string, message = 'boom', inner?: unknown): Error {
  const e = new Error(message, inner === undefined ? undefined : { cause: inner });
  e.name = name;
  if (inner !== undefined) Object.assign(e, { inner });
  return e;
}

describe('toStorageError', () => {
  it('bildet QuotaExceededError auf QUOTA_EXCEEDED ab', () => {
    expect(toStorageError(named('QuotaExceededError'))).toEqual({
      code: 'QUOTA_EXCEEDED',
      message: 'Der Speicher des Geräts ist voll. Bitte Backup exportieren und Platz schaffen.',
    });
  });

  it('erkennt QuotaExceededError auch im inner-Fehler von Dexie', () => {
    const wrapped = named('AbortError', 'Transaction aborted', named('QuotaExceededError'));
    expect(toStorageError(wrapped).code).toBe('QUOTA_EXCEEDED');
  });

  it.each(['MissingAPIError', 'InvalidStateError', 'OpenFailedError', 'SecurityError', 'DatabaseClosedError'])(
    'bildet %s auf STORAGE_UNAVAILABLE ab',
    (name) => {
      expect(toStorageError(named(name))).toEqual({
        code: 'STORAGE_UNAVAILABLE',
        message: 'Speicher nicht verfügbar – im privaten Modus werden Spiele nicht gespeichert.',
      });
    },
  );

  it('hängt bei unbekannten Fehlern die Originalmeldung an', () => {
    const r = toStorageError(new Error('kaputt'));
    expect(r.code).toBe('UNKNOWN');
    expect(r.message).toBe('Unbekannter Speicherfehler: kaputt');
  });

  it('behandelt Nicht-Error-Werte', () => {
    expect(toStorageError('text').message).toBe('Unbekannter Speicherfehler: text');
    expect(toStorageError(undefined).code).toBe('UNKNOWN');
    expect(toStorageError({ name: 5 }).code).toBe('UNKNOWN');
  });

  it('terminiert bei zyklischen inner-Ketten', () => {
    const a = named('X');
    Object.assign(a, { inner: a });
    expect(toStorageError(a).code).toBe('UNKNOWN');
  });
});
