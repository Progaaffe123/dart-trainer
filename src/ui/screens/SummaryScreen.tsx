import type { ParticipantHits } from '../../app/hitView';
import type { MatchView } from '../../app/matchView';
import { HitPanel } from '../components/HitPanel';
import { MatchValues } from '../components/MatchValues';
import { useStatsLink } from '../statsLink';

interface SummaryScreenProps {
  view: MatchView;
  hits: readonly ParticipantHits[];
  disabled: boolean;
  onUndo: () => void;
  onNewGame: () => void;
  onHome: () => void;
}

export function SummaryScreen({ view, hits, disabled, onUndo, onNewGame, onHome }: SummaryScreenProps) {
  const stats = useStatsLink();
  const winner = view.winnerIndex === null ? undefined : view.participants[view.winnerIndex];
  return (
    <section className="summary stack" aria-label="Zusammenfassung">
      <h1>{winner === undefined ? 'Spiel beendet' : `${winner.name} gewinnt!`}</h1>
      <p className="hint">{view.configSummary}</p>
      <MatchValues view={view} />
      <HitPanel participants={hits} />
      <button type="button" className="btn btn--primary btn--wide" onClick={onNewGame}>
        Neues Spiel
      </button>
      {stats !== null && (
        <button
          type="button"
          className="btn btn--wide"
          disabled={disabled}
          onClick={() => {
            stats.open(
              <>
                <MatchValues view={view} />
                <HitPanel participants={hits} />
              </>,
            );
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
