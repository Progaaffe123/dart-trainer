import type { MatchView } from '../../app/matchView';
import type { PlayerMatchStats } from '../../core/stats/matchStats';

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
  {
    label: 'Höchster Ø bis 100 (Leg)',
    value: (s) => (s.bestLegScoringAverage === null ? NONE : s.bestLegScoringAverage.toFixed(1)),
  },
  { label: 'First-9-Ø', value: (s) => (s.first9Average === null ? NONE : s.first9Average.toFixed(1)) },
  { label: 'Checkout-Quote', value: checkoutText },
  { label: 'Höchste Aufnahme', value: (s) => orNone(s.highestVisit) },
  { label: 'Höchstes Finish', value: (s) => orNone(s.highestFinish) },
  { label: 'Bestes Leg (Darts)', value: (s) => orNone(s.bestLegDarts) },
  { label: '60–99', value: (s) => String(s.count60plus) },
  { label: '100–139', value: (s) => String(s.count100plus) },
  { label: '140–179', value: (s) => String(s.count140plus) },
  { label: '180', value: (s) => String(s.count180) },
  { label: 'Legs', value: (s) => String(s.legsWon) },
];

/** Werte aller Teilnehmer eines X01-Spiels, dazu ab zwei Legs der Ø bis 100 je Leg. */
export function MatchValues({ view }: { view: MatchView }) {
  return (
    <>
        <div className="table-wrap">
          <table className="stats-table" aria-label="Spielwerte">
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
        {view.legAverages.length > 1 && (
          <section className="stack" aria-label="Ø bis 100 je Leg">
            <h2>Ø bis 100 je Leg</h2>
            <div className="table-wrap">
              <table className="stats-table" aria-label="Ø bis 100 je Leg">
                <thead>
                  <tr>
                    <th scope="col">Leg</th>
                    {view.participants.map((p, i) => (
                      <th key={i} scope="col">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.legAverages.map((leg) => (
                    <tr key={leg.label}>
                      <th scope="row">{leg.label}</th>
                      {leg.averages.map((average, i) => (
                        <td key={i}>{average === null ? NONE : average.toFixed(1)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
    </>
  );
}
