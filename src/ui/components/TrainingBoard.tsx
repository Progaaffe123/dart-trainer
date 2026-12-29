import type { TrainingView } from '../../app/gameView';
import { VisitDarts } from './VisitDarts';

interface TrainingBoardProps {
  view: TrainingView;
  /** Bisheriger Rekord; `null`, wenn es keinen gibt oder er nicht bekannt ist. */
  record: number | null;
}

/** Laufendes Training: das Wichtigste groß, darunter die Aufnahme und die Werte. */
export function TrainingBoard({ view, record }: TrainingBoardProps) {
  const values = record === null ? view.values : [...view.values, { label: 'Rekord', value: String(record) }];
  return (
    <section className="training" aria-label="Stand">
      <div className="training__head">
        <span className="training__label">
          {view.playerName} · {view.headline.label}
        </span>
        <span className="training__headline" aria-label={view.headline.label}>
          {view.headline.value}
        </span>
      </div>
      <VisitDarts name={view.playerName} darts={view.visit} />
      <dl className="training__values">
        {values.map((v) => (
          <div key={v.label}>
            <dt>{v.label}</dt>
            <dd aria-label={v.label}>{v.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
