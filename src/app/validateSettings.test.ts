import { describe, expect, it } from 'vitest';
import { settingsRecord, validateSettings } from './validateSettings';

describe('validateSettings', () => {
  it.each([null, 1, 16, 20, 25])('akzeptiert Lieblingsdoppel %s', (preferredDouble) => {
    expect(validateSettings({ id: 'app', schemaVersion: 1, preferredDouble })).toEqual({
      ok: true,
      value: { preferredDouble },
    });
  });

  it.each<[string, unknown]>([
    ['kein Objekt', 'x'],
    ['null', null],
    ['falsche Version', { id: 'app', schemaVersion: 2, preferredDouble: 16 }],
    ['fehlendes Feld', { id: 'app', schemaVersion: 1 }],
    ['ungültiges Doppel', { id: 'app', schemaVersion: 1, preferredDouble: 21 }],
    ['Text statt Zahl', { id: 'app', schemaVersion: 1, preferredDouble: '16' }],
  ])('meldet %s als beschädigt, mit verständlicher Meldung', (_, raw) => {
    const r = validateSettings(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('CORRUPT_DATA');
      expect(r.error.message).toBe('Die gespeicherten Einstellungen sind beschädigt und können nicht geladen werden.');
    }
  });

  it('settingsRecord erzeugt den Datensatz, den validateSettings wieder liest', () => {
    const record = settingsRecord({ preferredDouble: 8 });
    expect(record).toEqual({ id: 'app', schemaVersion: 1, preferredDouble: 8 });
    expect(validateSettings(record)).toEqual({ ok: true, value: { preferredDouble: 8 } });
  });
});
