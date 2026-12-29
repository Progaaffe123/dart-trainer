import { isPreferredDouble } from '../core/checkout';
import { err, ok, type Result } from '../core/result';
import { describeAppError, type AppError } from './appError';
import type { Settings, SettingsRepository } from './ports';

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({ preferredDouble: null });

/** Anwendungsfälle rund um die Einstellungen; gespeichert wird, bevor Erfolg gemeldet wird. */
export class SettingsService {
  constructor(private readonly settings: SettingsRepository) {}

  /** Die gespeicherten Einstellungen, ohne gespeicherte die Standardwerte. Fehler werden gemeldet, nie verschluckt. */
  async load(): Promise<Result<Settings, AppError>> {
    const r = await this.settings.load();
    if (!r.ok) return err({ code: 'STORAGE', error: r.error });
    return ok(r.value ?? { ...DEFAULT_SETTINGS });
  }

  async setPreferredDouble(value: number | null): Promise<Result<Settings, AppError>> {
    if (value !== null && !isPreferredDouble(value)) {
      return err({ code: 'INVALID_SETTINGS', reason: 'Das Lieblingsdoppel muss D1 bis D20 oder Bull sein.' });
    }
    const next: Settings = { preferredDouble: value };
    const saved = await this.settings.save(next);
    return saved.ok ? ok(next) : err({ code: 'STORAGE', error: saved.error });
  }
}

/** Meldung, wenn die Einstellungen nicht geladen werden konnten; die App läuft mit den Standardwerten weiter. */
export function describeSettingsLoadError(e: AppError): string {
  const detail = e.code === 'STORAGE' ? e.error.message : describeAppError(e);
  return `Die Einstellungen konnten nicht geladen werden: ${detail} Es gelten die Standardwerte.`;
}
