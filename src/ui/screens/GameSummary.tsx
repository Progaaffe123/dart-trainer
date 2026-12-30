import { describeRecord, formatResult, type CricketPlayerView, type CricketView, type GameView, type TrainingView } from '../../app/gameView';
import type { ParticipantHits } from '../../app/hitView';
import { HitPanel } from '../components/HitPanel';
import { useStatsLink } from '../statsLink';
import { describeSkipped, type RecordState } from '../useTrainingRecord';

interface GameSummaryProps {
  view: GameView;
  hits: readonly ParticipantHits[];
  configSummary: string;
  record: RecordState;
  /** Es wird gerade gespeichert oder gestartet. */
  disabled: boolean;
  onAgain: () => void;
  onNew: () => void;
  onHome: () => void;
  onUndo: () => void;
}

const CRICKET_ROWS: { label: string; value: (p: CricketPlayerView) => string }[] = [
  { label: 'Punkte', value: (p) => String(p.points) },
  { label: 'Zahlen zu', value: (p) => `${String(p.closed)}/7` },
  { label: 'Treffer pro Aufnahme', value: (p) => p.marksPerRound },
  { label: 'Darts', value: (p) => String(p.dartsThrown) },
];

function recordText(view: TrainingView, record: RecordState): string | null {
  if (record.status === 'loading' || view.result === null) return null;
  return record.status === 'failed' ? record.message : describeRecord(view.type, view.result, record.best);
}

function TrainingResult({ view, record }: { view: TrainingView; record: RecordState }) {
  const text = recordText(view, record);
  const skipped = record.status === 'ready' ? describeSkipped(record.skipped) : null;
  return (
    <>
      {view.result !== null && <p className="summary__result">{formatResult(view.type, view.result)}</p>}
      {text !== null && <p className="record">{text}</p>}
      {skipped !== null && <p className="hint">{skipped}</p>}
      <table className="stats-table" aria-label="Spielwerte">
        <tbody>
          {view.values.map((v) => (
            <tr key={v.label}>
              <th scope="row">{v.label}</th>
              <td>{v.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {view.breakdown.length > 0 && (
        <section className="breakdown" aria-label="Treffer je Doppel">
          <h2>Treffer je Doppel</h2>
          <dl className="breakdown__list">
            {view.breakdown.map((v) => (
              <div key={v.label}>
                <dt>{v.label}</dt>
                <dd aria-label={`${v.label}: ${v.value}`}>{v.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}

function CricketResult({ view }: { view: CricketView }) {
  return (
    <div className="table-wrap">
      <table className="stats-table" aria-label="Spielwerte">
        <thead>
          <tr>
            <th scope="col">Statistik</th>
            {view.players.map((p, i) => (
              <th key={i} scope="col">
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CRICKET_ROWS.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {view.players.map((p, i) => (
                <td key={i}>{row.value(p)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GameSummary(props: GameSummaryProps) {
  const { view, hits, configSummary, record, disabled, onAgain, onNew, onHome, onUndo } = props;
  const stats = useStatsLink();
  const cricket = view.type === 'cricket';
  return (
    <section className="summary stack" aria-label="Zusammenfassung">
      <h1>{cricket ? `${view.winnerName ?? ''} gewinnt!` : 'Geschafft!'}</h1>
      <p className="hint">{configSummary}</p>
      {cricket ? <CricketResult view={view} /> : <TrainingResult view={view} record={record} />}
      <HitPanel participants={hits} />
      <button type="button" className="btn btn--primary btn--wide" disabled={disabled} onClick={onAgain}>
        Nochmal
      </button>
      <button type="button" className="btn btn--wide" onClick={onNew}>
        {cricket ? 'Neues Cricket-Spiel' : 'Anderes Training'}
      </button>
      {stats !== null && (
        <button
          type="button"
          className="btn btn--wide"
          disabled={disabled}
          onClick={() => {
            stats.open(<HitPanel participants={hits} />);
          }}
        >
          Statistik
        </button>
      )}
      <button type="button" className="btn btn--wide" onClick={onHome}>
        Startseite
      </button>
      <button type="button" className="btn btn--wide" disabled={disabled} onClick={onUndo}>
        Letzten Wurf zurücknehmen
      </button>
    </section>
  );
}
