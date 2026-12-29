import { ErrorBanner } from './ErrorBanner';

interface LoadingScreenProps {
  error: string | null;
  /** Laden ist gescheitert: erneut versuchen oder zurück zur Startseite. */
  failed: boolean;
  onDismiss: () => void;
  onRetry: () => void;
  onHome: () => void;
}

export function LoadingScreen({ error, failed, onDismiss, onRetry, onHome }: LoadingScreenProps) {
  return (
    <main className="screen">
      {error !== null && <ErrorBanner message={error} onDismiss={onDismiss} />}
      {failed ? (
        <div className="stack">
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            Erneut versuchen
          </button>
          <button type="button" className="btn" onClick={onHome}>
            Startseite
          </button>
        </div>
      ) : (
        <p className="hint">Spiel wird geladen …</p>
      )}
    </main>
  );
}
