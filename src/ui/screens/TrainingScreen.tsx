import { useState } from 'react';
import { formatResult, gameTitle } from '../../app/gameView';
import { DOUBLES_IN_ORDER } from '../../core/games/doubles';
import type { TrainingConfig } from '../../core/games/game';
import type { TrainingType } from '../../core/games/record';
import { Choice } from '../components/Choice';
import { ErrorBanner } from '../components/ErrorBanner';
import { PlayerChoice } from '../components/PlayerChoice';
import { TrainingRules } from '../components/TrainingRules';
import { TopBar } from '../components/TopBar';
import { useStartGame } from '../useStartGame';
import { describeSkipped, useTrainingRecord, type RecordState } from '../useTrainingRecord';

const TYPES: readonly TrainingType[] = ['aroundTheClock', 'doubles', 'checkIn', 'bobs27', 'ladder', 'scoring'];

const EXPLANATIONS: Readonly<Record<TrainingType, string>> = {
  aroundTheClock: 'Triff der Reihe nach die 1 bis 20. Je weniger Darts du brauchst, desto besser.',
  doubles:
    'Wirf auf jedes Doppel (D1 bis D20 und Bull) gleich viele Darts. Danach siehst du, welche Doppel sitzen. Bei Bull zählt nur die Mitte (50).',
  checkIn:
    'Double-In üben: Triff dein Doppel. Ein Versuch hat bis zu drei Darts und endet mit dem ersten Treffer. Bei Bull zählt nur die Mitte (50).',
  bobs27:
    'Du startest mit 27 Punkten und wirfst drei Darts auf jedes Doppel, von D1 bis D20 und Bull. Jeder Treffer bringt den Wert des Doppels, drei Fehlwürfe kosten ihn. Unter null ist Schluss. Bei Bull zählt nur die Mitte (50).',
  ladder:
    'Checke 121 mit höchstens neun Darts, am Ende mit einem Doppel. Klappt es, kommt 122, sonst geht es einen Punkt runter, aber nie unter 121. Es zählt dein höchstes Finish.',
  scoring: 'Wirf immer auf dasselbe Triple und sammle so viele Punkte wie möglich. Alles, was du triffst, zählt.',
};

function RecordLine({ type, record }: { type: TrainingType; record: RecordState }) {
  if (record.status === 'loading') return <p className="hint">Rekord wird geladen …</p>;
  if (record.status === 'failed') return <p className="hint">{record.message}</p>;
  const skipped = describeSkipped(record.skipped);
  return (
    <>
      {record.best === null ? (
        <p className="hint">Noch kein Ergebnis mit diesen Regeln.</p>
      ) : (
        <p className="record">Dein Rekord: {formatResult(type, record.best)}</p>
      )}
      {skipped !== null && <p className="hint">{skipped}</p>}
    </>
  );
}

/** Übung und Spieler des vorigen Trainings. */
export interface TrainingChoice {
  config: TrainingConfig;
  playerId: string | null;
}

const DEFAULTS: Readonly<Record<TrainingType, TrainingConfig>> = {
  aroundTheClock: { type: 'aroundTheClock', field: 'any' },
  doubles: { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER },
  checkIn: { type: 'checkIn', target: 20, attempts: 10 },
  bobs27: { type: 'bobs27' },
  ladder: { type: 'ladder', rounds: 10 },
  scoring: { type: 'scoring', target: 20, visits: 10 },
};

interface TrainingScreenProps {
  initial?: TrainingChoice;
  onBack: () => void;
  onStarted: (gameId: string) => void;
}

export function TrainingScreen({ initial, onBack, onStarted }: TrainingScreenProps) {
  const [type, setType] = useState<TrainingType>(initial?.config.type ?? 'aroundTheClock');
  /** Je Übung die eingestellten Regeln, damit sie beim Wechseln erhalten bleiben. */
  const [configs, setConfigs] = useState(() =>
    initial === undefined ? DEFAULTS : { ...DEFAULTS, [initial.config.type]: initial.config },
  );
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { starting, start } = useStartGame(onStarted, setError);

  const config = configs[type];
  const setConfig = (next: TrainingConfig) => {
    setConfigs((current) => ({ ...current, [next.type]: next }));
  };
  const record = useTrainingRecord(playerId === null ? null : { config, playerId });

  return (
    <main className="screen">
      <TopBar onBack={onBack} />
      <h1>Training</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}

      <section className="stack" aria-label="Übung">
        <Choice
          legend="Übung"
          name="type"
          options={TYPES.map((t) => ({ value: t, label: gameTitle(t) }))}
          value={type}
          onChange={setType}
        />
        <p className="hint">{EXPLANATIONS[type]}</p>
        <TrainingRules config={config} onChange={setConfig} />
      </section>

      <section className="stack" aria-label="Wer trainiert">
        <PlayerChoice value={playerId} initial={initial?.playerId ?? null} onChange={setPlayerId} onError={setError} />
        {playerId !== null && <RecordLine type={type} record={record} />}
      </section>

      <button
        type="button"
        className="btn btn--primary btn--wide"
        disabled={playerId === null || starting}
        onClick={() => {
          if (playerId !== null) void start(config, [{ kind: 'human', playerId }]);
        }}
      >
        Training starten
      </button>
    </main>
  );
}
