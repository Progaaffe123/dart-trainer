import { useEffect, useState } from 'react';
import { describeAppError } from '../../app/appError';
import { ErrorBanner } from '../components/ErrorBanner';
import { useServices } from '../services';

interface HomeScreenProps {
  onNewGame: () => void;
  onPlayers: () => void;
  onResume: (matchId: string) => void;
}

export function HomeScreen({ onNewGame, onPlayers, onResume }: HomeScreenProps) {
  const { matchService } = useServices();
  const [unfinishedId, setUnfinishedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void matchService.resume().then((result) => {
      if (!active) return;
      if (result.ok) {
        setUnfinishedId(result.value?.id ?? null);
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
      <h1>Dart Trainer</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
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
      </div>
    </main>
  );
}
