import type { MatchView } from '../../app/matchView';

interface ScoreboardProps {
  view: MatchView;
}

function formatAverage(value: number): string {
  return value.toFixed(1);
}

export function Scoreboard({ view }: ScoreboardProps) {
  return (
    <ul className="scoreboard" aria-label="Spielstand">
      {view.participants.map((p, i) => {
        const active = i === view.currentPlayer && view.winnerIndex === null;
        return (
          <li
            key={`${String(i)}-${p.name}`}
            className={active ? 'scoreboard__row scoreboard__row--active' : 'scoreboard__row'}
            aria-current={active ? 'true' : undefined}
          >
            <span className="scoreboard__name">
              {p.name}
              {active && <span className="scoreboard__turn"> ◀ am Zug</span>}
            </span>
            <span className="scoreboard__remaining" aria-label={`${p.name} Rest`}>
              {p.remaining}
            </span>
            <span className="scoreboard__meta">
              Ø {formatAverage(p.average)} · Ø bis 100:{' '}
              {p.scoringAverage === null ? '—' : formatAverage(p.scoringAverage)} · {view.showSets ? `Sets ${String(p.setsWon)} · ` : ''}Legs{' '}
              {p.legsWon}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
