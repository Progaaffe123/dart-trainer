import { describe, expect, it } from 'vitest';
import { err, ok } from '../core/result';
import { describeAppError } from './appError';
import { createInMemoryStore } from './inMemoryRepositories';
import type { SettingsRepository, StorageError } from './ports';
import { DEFAULT_SETTINGS, describeSettingsLoadError, SettingsService } from './settingsService';

const broken: StorageError = { code: 'CORRUPT_DATA', message: 'Die Einstellungen sind kaputt.' };

describe('SettingsService', () => {
  it('liefert die Standardwerte, solange nichts gespeichert ist', async () => {
    const service = new SettingsService(createInMemoryStore().settings);
    expect(DEFAULT_SETTINGS).toEqual({ preferredDouble: null });
    expect(await service.load()).toEqual(ok(DEFAULT_SETTINGS));
  });

  it('speichert das Lieblingsdoppel und liefert es danach', async () => {
    const store = createInMemoryStore();
    const service = new SettingsService(store.settings);
    expect(await service.setPreferredDouble(16)).toEqual(ok({ preferredDouble: 16 }));
    expect(await new SettingsService(store.settings).load()).toEqual(ok({ preferredDouble: 16 }));
    expect(await service.setPreferredDouble(null)).toEqual(ok({ preferredDouble: null }));
    expect(await service.load()).toEqual(ok({ preferredDouble: null }));
  });

  it('lehnt ein ungültiges Lieblingsdoppel ab, ohne zu speichern', async () => {
    const store = createInMemoryStore();
    const service = new SettingsService(store.settings);
    const r = await service.setPreferredDouble(21);
    expect(r).toEqual(err({ code: 'INVALID_SETTINGS', reason: 'Das Lieblingsdoppel muss D1 bis D20 oder Bull sein.' }));
    if (!r.ok) expect(describeAppError(r.error)).toBe('Die Einstellung wurde nicht gespeichert: Das Lieblingsdoppel muss D1 bis D20 oder Bull sein.');
    expect(await store.settings.load()).toEqual(ok(null));
  });

  it('meldet Lade- und Speicherfehler als STORAGE', async () => {
    const failing: SettingsRepository = {
      load: () => Promise.resolve(err(broken)),
      save: () => Promise.resolve(err(broken)),
    };
    const service = new SettingsService(failing);
    expect(await service.load()).toEqual(err({ code: 'STORAGE', error: broken }));
    expect(await service.setPreferredDouble(16)).toEqual(err({ code: 'STORAGE', error: broken }));
  });
});

describe('describeSettingsLoadError', () => {
  it('nennt die Ursache und dass die Standardwerte gelten', () => {
    expect(describeSettingsLoadError({ code: 'STORAGE', error: broken })).toBe(
      'Die Einstellungen konnten nicht geladen werden: Die Einstellungen sind kaputt. Es gelten die Standardwerte.',
    );
    expect(describeSettingsLoadError({ code: 'INVALID_SETTINGS', reason: 'x' })).toBe(
      'Die Einstellungen konnten nicht geladen werden: Die Einstellung wurde nicht gespeichert: x Es gelten die Standardwerte.',
    );
  });
});
