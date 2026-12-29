import { useEffect, useState } from 'react';
import { describeAppError } from '../../app/appError';
import { ErrorBanner } from '../components/ErrorBanner';
import { useServices } from '../services';

interface HomeScreenProps {
  onNewGame: () => void;
  onPlayers: () => void;
  onSettings: () => void;
  onResume: (matchId: string) => void;
}

export function HomeScreen({ onNewGame, onPlayers, onSettings, onResume }: HomeScreenProps) {
  const { matchService } = useServices();
  const [unfinishedId, setUnfinishedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skippedCount, setSkippedCount] = useState(0);

  useEffect(() => {
    let active = true;
    void matchService.resume().then((result) => {
      if (!active) return;
      if (result.ok) {
        setUnfinishedId(result.value.match?.id ?? null);
        setSkippedCount(result.value.skipped.length);
      } else {
        setError(describeAppError(result.error));
      }
    });
    return () => {
      active = false;
    };
  }, [matchService]);

  return (
    <main className="screen">
      <h1>Andys Darts</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}
      {skippedCount > 0 && (
        <p className="hint" role="status">
          {skippedCount === 1
            ? '1 gespeichertes Spiel konnte nicht geladen werden.'
            : `${String(skippedCount)} gespeicherte Spiele konnten nicht geladen werden.`}
        </p>
      )}
      <div className="stack">
        {unfinishedId !== null && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              onResume(unfinishedId);
            }}
          >
            Fortsetzen
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={onNewGame}>
          Neues Spiel
        </button>
        <button type="button" className="btn" onClick={onPlayers}>
          Spieler
        </button>
        <button type="button" className="btn" onClick={onSettings}>
          Einstellungen
        </button>
      </div>
    </main>
  );
}
