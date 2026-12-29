import { useState } from 'react';
import { describeAppError } from '../../app/appError';
import type { InMode, OutMode, X01Config } from '../../core/x01/config';
import { Choice } from '../components/Choice';
import { ErrorBanner } from '../components/ErrorBanner';
import { isReady, ParticipantPicker, type Entry } from '../components/ParticipantPicker';
import { Stepper } from '../components/Stepper';
import { useServices } from '../services';

const START_SCORES = [301, 501, 701] as const;

const IN_MODES: readonly { value: InMode; label: string }[] = [
  { value: 'straight', label: 'Straight-In' },
  { value: 'double', label: 'Double-In' },
];
const OUT_MODES: readonly { value: OutMode; label: string }[] = [
  { value: 'double', label: 'Double-Out' },
  { value: 'single', label: 'Straight-Out' },
  { value: 'master', label: 'Master-Out' },
];

interface SetupScreenProps {
  onBack: () => void;
  onStarted: (matchId: string) => void;
}

export function SetupScreen({ onBack, onStarted }: SetupScreenProps) {
  const { matchService } = useServices();
  const [startScore, setStartScore] = useState<301 | 501 | 701>(501);
  const [inMode, setInMode] = useState<InMode>('straight');
  const [outMode, setOutMode] = useState<OutMode>('double');
  const [legs, setLegs] = useState(1);
  const [sets, setSets] = useState(1);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const start = async () => {
    setStarting(true);
    setError(null);
    const config: X01Config = { startScore, inMode, outMode, legsToWinSet: legs, setsToWinMatch: sets };
    const result = await matchService.start(
      config,
      entries.map((e) => e.participant),
    );
    setStarting(false);
    if (result.ok) {
      onStarted(result.value.id);
    } else {
      setError(describeAppError(result.error));
    }
  };

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1>Neues Spiel</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}

      <section className="stack" aria-label="Spielregeln">
        <Choice
          legend="Startpunktzahl"
          name="startScore"
          options={START_SCORES.map((s) => ({ value: s, label: String(s) }))}
          value={startScore}
          onChange={setStartScore}
        />
        <Choice legend="Check-in" name="inMode" options={IN_MODES} value={inMode} onChange={setInMode} />
        <Choice legend="Check-out" name="outMode" options={OUT_MODES} value={outMode} onChange={setOutMode} />
        <Stepper label="Legs (first to)" name="Legs" value={legs} onChange={setLegs} />
        <Stepper label="Sets (first to)" name="Sets" value={sets} onChange={setSets} />
      </section>

      <ParticipantPicker entries={entries} onChange={setEntries} minimum={1} onError={setError} />

      <button
        type="button"
        className="btn btn--primary btn--wide"
        disabled={!isReady(entries, 1) || starting}
        onClick={() => void start()}
      >
        Spiel starten
      </button>
    </main>
  );
}
