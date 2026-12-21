import type { MatchView } from '../../app/matchView';
import type { PlayerMatchStats } from '../../core/stats/matchStats';

interface SummaryScreenProps {
  view: MatchView;
  disabled: boolean;
  onUndo: () => void;
  onNewGame: () => void;
  onHome: () => void;
}

const NONE = '—';

function orNone(value: number | null): string {
  return value === null ? NONE : String(value);
}

function checkoutText(s: PlayerMatchStats): string {
  if (s.checkoutRate === null) return NONE;
  return `${String(s.checkoutHits)}/${String(s.checkoutAttempts)} (${String(Math.round(s.checkoutRate * 100))} %)`;
}

const ROWS: { label: string; value: (s: PlayerMatchStats) => string }[] = [
  { label: '3-Dart-Ø', value: (s) => s.threeDartAverage.toFixed(1) },
  { label: 'Ø bis 100', value: (s) => (s.scoringAverage === null ? NONE : s.scoringAverage.toFixed(1)) },
  { label: 'First-9-Ø', value: (s) => (s.first9Average === null ? NONE : s.first9Average.toFixed(1)) },
  { label: 'Checkout-Quote', value: checkoutText },
  { label: 'Höchstes Finish', value: (s) => orNone(s.highestFinish) },
  { label: 'Bestes Leg (Darts)', value: (s) => orNone(s.bestLegDarts) },
  { label: '60–99', value: (s) => String(s.count60plus) },
  { label: '100–139', value: (s) => String(s.count100plus) },
  { label: '140–179', value: (s) => String(s.count140plus) },
  { label: '180', value: (s) => String(s.count180) },
  { label: 'Legs', value: (s) => String(s.legsWon) },
];

export function SummaryScreen({ view, disabled, onUndo, onNewGame, onHome }: SummaryScreenProps) {
  const winner = view.winnerIndex === null ? undefined : view.participants[view.winnerIndex];
  return (
    <section className="summary stack" aria-label="Zusammenfassung">
      <h1>{winner === undefined ? 'Spiel beendet' : `${winner.name} gewinnt!`}</h1>
      <p className="hint">{view.configSummary}</p>
      <div className="table-wrap">
        <table className="stats-table">
          <thead>
            <tr>
              <th scope="col">Statistik</th>
              {view.participants.map((p, i) => (
                <th key={`${String(i)}-${p.name}`} scope="col">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                {view.stats.map((s, i) => (
                  <td key={i}>{row.value(s)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="stack">
        <button type="button" className="btn btn--primary btn--wide" onClick={onNewGame}>
          Neues Spiel
        </button>
        <button type="button" className="btn btn--wide" onClick={onHome}>
          Startseite
        </button>
        <button type="button" className="btn btn--wide" disabled={disabled} onClick={onUndo}>
          Letzten Wurf zurücknehmen
        </button>
      </div>
    </section>
  );
}
