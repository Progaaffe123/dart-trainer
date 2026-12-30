import { useEffect, useState } from 'react';
import { describeAppError } from '../../app/appError';
import { gameTitle } from '../../app/gameView';
import { ErrorBanner } from '../components/ErrorBanner';
import { useServices } from '../services';

interface HomeScreenProps {
  onNewGame: () => void;
  onTraining: () => void;
  onCricket: () => void;
  onStats: () => void;
  onPlayers: () => void;
  onSettings: () => void;
  onBackup: () => void;
  onResume: (matchId: string) => void;
  onResumeGame: (gameId: string) => void;
}

/** Unfertiges Trainingsspiel oder Cricket. */
interface UnfinishedGame {
  id: string;
  title: string;
}

export function HomeScreen({
  onNewGame,
  onTraining,
  onCricket,
  onStats,
  onPlayers,
  onSettings,
  onBackup,
  onResume,
  onResumeGame,
}: HomeScreenProps) {
  const { matchService, gameService } = useServices();
  const [unfinishedId, setUnfinishedId] = useState<string | null>(null);
  const [unfinishedGame, setUnfinishedGame] = useState<UnfinishedGame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skippedCount, setSkippedCount] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([matchService.resume(), gameService.resume()]).then(([match, game]) => {
      if (!active) return;
      const problems = new Set<string>();
      let skipped = 0;
      if (match.ok) {
        setUnfinishedId(match.value.match?.id ?? null);
        skipped += match.value.skipped.length;
      } else {
        problems.add(describeAppError(match.error));
      }
      if (game.ok) {
        const found = game.value.game;
        setUnfinishedGame(found === null ? null : { id: found.id, title: gameTitle(found.game.config.type) });
        skipped += game.value.skipped.length;
      } else {
        problems.add(describeAppError(game.error));
      }
      setSkippedCount(skipped);
      setError(problems.size === 0 ? null : [...problems].join(' '));
    });
    return () => {
      active = false;
    };
  }, [matchService, gameService]);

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
        {unfinishedGame !== null && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              onResumeGame(unfinishedGame.id);
            }}
          >
            {unfinishedGame.title} fortsetzen
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={onNewGame}>
          Neues Spiel
        </button>
        <button type="button" className="btn btn--primary" onClick={onTraining}>
          Training
        </button>
        <button type="button" className="btn btn--primary" onClick={onCricket}>
          Cricket
        </button>
        <button type="button" className="btn" onClick={onStats}>
          Statistik
        </button>
        <button type="button" className="btn" onClick={onPlayers}>
          Spieler
        </button>
        <button type="button" className="btn" onClick={onSettings}>
          Einstellungen
        </button>
        <button type="button" className="btn" onClick={onBackup}>
          Sicherung
        </button>
      </div>
    </main>
  );
}
