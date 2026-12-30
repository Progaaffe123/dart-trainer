import type { TrainingView } from '../../app/gameView';
import type { RecordState } from '../useTrainingRecord';
import { VisitDarts } from './VisitDarts';

interface TrainingBoardProps {
  view: TrainingView;
  record: RecordState;
}

/** Text zum Rekord; `null`, solange er lädt oder es noch keinen gibt. */
function recordValue(record: RecordState): string | null {
  if (record.status === 'failed') return 'nicht geladen';
  return record.status === 'ready' && record.best !== null ? String(record.best) : null;
}

/** Laufendes Training: das Wichtigste groß, darunter die Aufnahme und die Werte. */
export function TrainingBoard({ view, record }: TrainingBoardProps) {
  const best = recordValue(record);
  const values = best === null ? view.values : [...view.values, { label: 'Rekord', value: best }];
  return (
    <section className="training" aria-label="Stand">
      <div className="training__head">
        <span className="training__label">
          {view.playerName} · {view.headline.label}
          {view.visitEnd !== null && (
            <>
              {' · '}
              <strong className={view.visitEnd === 'Bust' ? 'training__end training__end--bust' : 'training__end'}>
                {view.visitEnd}
              </strong>
            </>
          )}
        </span>
        <span className="training__headline" aria-label={`${view.headline.label}: ${view.headline.value}`}>
          {view.headline.value}
        </span>
      </div>
      <VisitDarts name={view.playerName} darts={view.visit} />
      {view.suggestion !== null && (
        <p className="training__suggestion" role="group" aria-label="Vorschlag">
          {view.suggestion}
        </p>
      )}
      <dl className="training__values">
        {values.map((v) => (
          <div key={v.label}>
            <dt>{v.label}</dt>
            <dd aria-label={`${v.label}: ${v.value}`}>{v.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
