import { useState } from 'react';
import { CLOCK_FIELD_NAMES, formatResult, gameTitle } from '../../app/gameView';
import type { ClockField } from '../../core/games/aroundTheClock';
import type { TrainingConfig } from '../../core/games/game';
import type { TrainingType } from '../../core/games/record';
import { SCORING_TARGETS, SCORING_VISITS, type ScoringConfig } from '../../core/games/scoring';
import { Choice } from '../components/Choice';
import { ErrorBanner } from '../components/ErrorBanner';
import { PlayerChoice } from '../components/PlayerChoice';
import { useStartGame } from '../useStartGame';
import { describeSkipped, useTrainingRecord, type RecordState } from '../useTrainingRecord';

const TYPES: readonly TrainingType[] = ['aroundTheClock', 'scoring'];
const FIELDS: readonly ClockField[] = ['any', 'double', 'triple'];

const EXPLANATIONS: Readonly<Record<TrainingType, string>> = {
  aroundTheClock: 'Triff der Reihe nach die 1 bis 20. Je weniger Darts du brauchst, desto besser.',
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

const DEFAULT_CLOCK = { type: 'aroundTheClock', field: 'any' } as const;
const DEFAULT_SCORING = { type: 'scoring', target: 20, visits: 10 } as const;

interface TrainingScreenProps {
  initial?: TrainingChoice;
  onBack: () => void;
  onStarted: (gameId: string) => void;
}

export function TrainingScreen({ initial, onBack, onStarted }: TrainingScreenProps) {
  const last = initial?.config;
  const clock = last?.type === 'aroundTheClock' ? last : DEFAULT_CLOCK;
  const scoring = last?.type === 'scoring' ? last : DEFAULT_SCORING;
  const [type, setType] = useState<TrainingType>(last?.type ?? 'aroundTheClock');
  const [field, setField] = useState<ClockField>(clock.field);
  const [target, setTarget] = useState<ScoringConfig['target']>(scoring.target);
  const [visits, setVisits] = useState<ScoringConfig['visits']>(scoring.visits);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { starting, start } = useStartGame(onStarted, setError);

  const config: TrainingConfig = type === 'aroundTheClock' ? { type, field } : { type, target, visits };
  const record = useTrainingRecord(playerId === null ? null : { config, playerId });

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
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
        {type === 'aroundTheClock' ? (
          <Choice
            legend="Was zählt als Treffer?"
            name="field"
            options={FIELDS.map((f) => ({ value: f, label: CLOCK_FIELD_NAMES[f] }))}
            value={field}
            onChange={setField}
          />
        ) : (
          <>
            <Choice
              legend="Ziel"
              name="target"
              options={SCORING_TARGETS.map((t) => ({ value: t, label: `T${String(t)}` }))}
              value={target}
              onChange={setTarget}
            />
            <Choice
              legend="Aufnahmen"
              name="visits"
              options={SCORING_VISITS.map((v) => ({ value: v, label: String(v) }))}
              value={visits}
              onChange={setVisits}
            />
          </>
        )}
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
