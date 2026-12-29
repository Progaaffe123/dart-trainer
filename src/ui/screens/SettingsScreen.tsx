import { useEffect, useState } from 'react';
import { describeAppError } from '../../app/appError';
import { describeSettingsLoadError } from '../../app/settingsService';
import { PREFERRED_DOUBLE_OPTIONS, type PreferredDouble } from '../../core/checkout';
import { ErrorBanner } from '../components/ErrorBanner';
import { useServices } from '../services';

const BULL = 25;

function doubleLabel(value: PreferredDouble | null): string {
  if (value === null) return 'Keins';
  return value === BULL ? 'Bull' : `D${String(value)}`;
}

const OPTIONS: readonly (PreferredDouble | null)[] = [null, ...PREFERRED_DOUBLE_OPTIONS];

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { settingsService } = useServices();
  const [preferred, setPreferred] = useState<PreferredDouble | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void settingsService.load().then((result) => {
      if (!active) return;
      if (result.ok) setPreferred(result.value.preferredDouble);
      else setError(describeSettingsLoadError(result.error));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [settingsService]);

  const choose = async (value: PreferredDouble | null) => {
    setSaving(true);
    setSaved(null);
    const result = await settingsService.setPreferredDouble(value);
    setSaving(false);
    if (result.ok) {
      setPreferred(result.value.preferredDouble);
      setError(null);
      setSaved(value === null ? 'Gespeichert: kein Lieblingsdoppel.' : `Gespeichert: ${doubleLabel(value)}.`);
    } else {
      setError(describeAppError(result.error));
    }
  };

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1>Einstellungen</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}
      <fieldset className="choice" disabled={loading || saving}>
        <legend>Lieblingsdoppel</legend>
        <p className="hint">
          Checkout-Vorschläge führen mit gleich vielen Darts auf dieses Doppel, sonst auf das übliche Standarddoppel
          (D20, D16, D8 …). Der Bot ist nicht betroffen.
        </p>
        <div className="choice__options">
          {OPTIONS.map((value) => (
            <label key={String(value)} className="chip">
              <input
                type="radio"
                name="preferredDouble"
                checked={value === preferred}
                onChange={() => {
                  void choose(value);
                }}
              />
              <span>{doubleLabel(value)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="hint" role="status">
        {saved ?? ''}
      </p>
    </main>
  );
}
