import { isPreferredDouble } from '../core/checkout';
import { err, ok, type Result } from '../core/result';
import type { Settings, StorageError } from './ports';

/** Schlüssel des einzigen Einstellungs-Datensatzes. */
export const SETTINGS_ID = 'app';
export const SETTINGS_SCHEMA_VERSION = 1;

export interface SettingsRecord {
  id: typeof SETTINGS_ID;
  schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
  preferredDouble: Settings['preferredDouble'];
}

export function settingsRecord(s: Settings): SettingsRecord {
  return { id: SETTINGS_ID, schemaVersion: SETTINGS_SCHEMA_VERSION, preferredDouble: s.preferredDouble };
}

/** Prüft einen gelesenen (oder zu schreibenden) Einstellungs-Datensatz vollständig. */
export function validateSettings(raw: unknown): Result<Settings, StorageError> {
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const record = raw as Record<string, unknown>;
    const { preferredDouble } = record;
    if (record.schemaVersion === SETTINGS_SCHEMA_VERSION && (preferredDouble === null || isPreferredDouble(preferredDouble))) {
      return ok({ preferredDouble });
    }
  }
  return err({
    code: 'CORRUPT_DATA',
    message: 'Die gespeicherten Einstellungen sind beschädigt und können nicht geladen werden.',
  });
}
