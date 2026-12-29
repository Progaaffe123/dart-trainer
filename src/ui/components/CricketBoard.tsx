import type { CricketView } from '../../app/gameView';
import { VisitDarts } from './VisitDarts';

/** Treffer wie auf der Kreidetafel: Strich, Kreuz, Kreuz im Kreis (zu). */
function Marks({ count }: { count: number }) {
  return (
    <svg className={count >= 3 ? 'marks marks--closed' : 'marks'} viewBox="0 0 24 24" aria-hidden="true">
      {count >= 1 && <line x1="7" y1="17" x2="17" y2="7" />}
      {count >= 2 && <line x1="7" y1="7" x2="17" y2="17" />}
      {count >= 3 && <circle cx="12" cy="12" r="10" />}
    </svg>
  );
}

/** Cricket-Tafel: eine Spalte je Spieler, eine Zeile je Zahl; darunter die laufende oder letzte Aufnahme. */
export function CricketBoard({ view }: { view: CricketView }) {
  const isActive = (i: number) => i === view.currentPlayer && !view.over;
  return (
    <section className="cricket" aria-label="Stand">
      <table className="cricket__table">
        <thead>
          <tr>
            <td />
            {view.players.map((p, i) => (
              <th
                key={i}
                scope="col"
                className={isActive(i) ? 'cricket__player cricket__player--active' : 'cricket__player'}
                aria-current={isActive(i) ? 'true' : undefined}
              >
                <span className={p.isBot ? 'cricket__name cricket__name--bot' : 'cricket__name'}>{p.name}</span>
                <span className="cricket__points" aria-label={`${p.name} Punkte: ${String(p.points)}`}>
                  {p.points}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.label} className={row.dead ? 'cricket__row cricket__row--dead' : 'cricket__row'}>
              <th scope="row">{row.label}</th>
              {row.marks.map((count, i) => (
                <td
                  key={i}
                  className={isActive(i) ? 'cricket__cell--active' : undefined}
                  aria-label={`${view.players[i]?.name ?? ''} ${row.label}: ${String(count)} von 3 Treffern`}
                >
                  <Marks count={count} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cricket__visit">
        <span className="cricket__name">{view.shownVisit.name}</span>
        <VisitDarts name={view.shownVisit.name} darts={view.shownVisit.darts} />
      </div>
    </section>
  );
}
