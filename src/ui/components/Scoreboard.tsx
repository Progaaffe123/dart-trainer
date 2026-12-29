import type { MatchView, ParticipantView } from '../../app/matchView';
import { useCountdown } from '../useCountdown';

interface ScoreboardProps {
  view: MatchView;
}

const DART_FIELDS = [0, 1, 2] as const;

function formatAverage(value: number): string {
  return value.toFixed(1);
}

/** Text eines Dart-Felds; bei Summeneingabe sind die einzelnen Darts unbekannt. */
function fieldText(p: ParticipantView, index: number): string {
  const totalOnly = p.visitDarts.length === 0 && p.visitSum !== null;
  return totalOnly ? '–' : (p.visitDarts[index] ?? '');
}

interface PlayerCardProps {
  player: ParticipantView;
  active: boolean;
  showSets: boolean;
  /** Checkout-Vorschlag, nur beim Spieler am Zug; `null` = keiner (die Zeile bleibt leer, aber reserviert). */
  checkout: string[] | null;
}

/**
 * Rest mit Herunterzählen: Die sichtbaren Ziffern zählen herunter und sind für Screenreader
 * verborgen; der echte Wert steht sofort (nur unsichtbar) unter „… Rest“.
 */
function Remaining({ name, value }: { name: string; value: number }) {
  const shown = useCountdown(value);
  return (
    <span className="card__remaining">
      <span className="sr-only" aria-label={`${name} Rest`}>
        {value}
      </span>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}

function PlayerCard({ player: p, active, showSets, checkout }: PlayerCardProps) {
  return (
    <li className={active ? 'card card--active' : 'card'} aria-current={active ? 'true' : undefined}>
      <div className="card__who">
        <Remaining name={p.name} value={p.remaining} />
        <span className={p.isBot ? 'card__name card__name--bot' : 'card__name'}>{p.name}</span>
      </div>
      <div className="card__visit">
        <div className="card__darts" aria-label={`${p.name} Darts`}>
          {DART_FIELDS.map((i) => (
            <span key={i} className="card__dart">
              {fieldText(p, i)}
            </span>
          ))}
        </div>
        <span className={p.visitBust ? 'card__sum card__sum--bust' : 'card__sum'} aria-label={`${p.name} Summe`}>
          {p.visitBust ? 'Bust' : (p.visitSum ?? '')}
        </span>
        <span className="card__checkout" aria-label={`${p.name} Vorschlag`}>
          {checkout?.join(' ') ?? ''}
        </span>
      </div>
      <div className="card__stats">
        {showSets && <span>Sets {p.setsWon}</span>}
        <span>Legs {p.legsWon}</span>
        <span>Darts {p.dartsInLeg}</span>
        <span>Ø {formatAverage(p.average)}</span>
        <span>Ø bis 100 {p.scoringAverage === null ? '—' : formatAverage(p.scoringAverage)}</span>
      </div>
    </li>
  );
}

export function Scoreboard({ view }: ScoreboardProps) {
  return (
    <ul className="scoreboard" aria-label="Spielstand">
      {view.participants.map((p, i) => (
        <PlayerCard
          key={`${String(i)}-${p.name}`}
          player={p}
          active={i === view.currentPlayer && view.winnerIndex === null}
          showSets={view.showSets}
          checkout={i === view.currentPlayer ? view.checkout : null}
        />
      ))}
    </ul>
  );
}
