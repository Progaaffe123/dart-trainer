import { useState } from 'react';
import { ErrorBanner } from '../components/ErrorBanner';
import { isReady, ParticipantPicker, type Entry } from '../components/ParticipantPicker';
import { useStartGame } from '../useStartGame';

const MIN_PARTICIPANTS = 2;

interface CricketSetupScreenProps {
  onBack: () => void;
  onStarted: (gameId: string) => void;
}

export function CricketSetupScreen({ onBack, onStarted }: CricketSetupScreenProps) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { starting, start } = useStartGame(onStarted, setError);

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1>Cricket</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}
      <p className="hint">
        Es zählen nur 15 bis 20 und Bull. Triffst du eine Zahl dreimal, ist sie zu, und du punktest darauf, bis alle
        anderen sie auch zu haben. Wer alles zu hat und nicht zurückliegt, gewinnt.
      </p>
      <ParticipantPicker entries={entries} onChange={setEntries} minimum={MIN_PARTICIPANTS} onError={setError} />
      <button
        type="button"
        className="btn btn--primary btn--wide"
        disabled={!isReady(entries, MIN_PARTICIPANTS) || starting}
        onClick={() =>
          void start(
            { type: 'cricket' },
            entries.map((e) => e.participant),
          )
        }
      >
        Spiel starten
      </button>
    </main>
  );
}
