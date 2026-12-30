import { useEffect, useRef, useState, type ReactNode } from 'react';
import { describeAppError } from '../../app/appError';
import type { Player } from '../../app/ports';
import type { HitFilter, PlayerOverview } from '../../app/statsService';
import { Choice } from '../components/Choice';
import { ErrorBanner } from '../components/ErrorBanner';
import { HitPanel } from '../components/HitPanel';
import { TrendChart } from '../components/TrendChart';
import { useServices } from '../services';

const FILTERS: readonly { value: HitFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'x01', label: 'X01' },
  { value: 'cricket', label: 'Cricket' },
  { value: 'training', label: 'Training' },
];

function describeSkipped(n: number): string {
  const what =
    n === 1
      ? '1 gespeichertes Spiel konnte nicht gelesen werden.'
      : `${String(n)} gespeicherte Spiele konnten nicht gelesen werden.`;
  return `${what} Die Statistik ist unvollständig.`;
}

function Overview({ playerName, overview }: { playerName: string; overview: PlayerOverview }) {
  const [filter, setFilter] = useState<HitFilter>('all');
  return (
    <>
      <p className="hint">{overview.games === 1 ? '1 beendetes Spiel' : `${String(overview.games)} beendete Spiele`}</p>
      <Choice legend="Treffer aus" name="hit-filter" options={FILTERS} value={filter} onChange={setFilter} />
      <HitPanel participants={[{ name: playerName, view: overview.hits[filter] }]} />
      <TrendChart title="3-Dart-Ø" trend={overview.average} format={(v) => v.toFixed(1)} />
      <TrendChart title="Checkout-Quote" trend={overview.checkoutRate} format={(v) => `${String(Math.round(v * 100))} %`} />
      <section className="stack" aria-label="Bestwerte X01">
        <h2>Bestwerte X01</h2>
        {overview.bests.length === 0 ? (
          <p className="hint">Noch kein beendetes X01-Spiel.</p>
        ) : (
          <table className="stats-table">
            <tbody>
              {overview.bests.map((b) => (
                <tr key={b.label}>
                  <th scope="row">{b.label}</th>
                  <td>{b.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="stack" aria-label="Trefferquote je Doppel">
        <h2>Trefferquote je Doppel</h2>
        <p className="hint">Aus Trainings und X01 mit Double-Out, ohne Aufnahmen, die nur als Summe eingegeben wurden.</p>
        {overview.doubles.length === 0 ? (
          <p className="hint">Noch keine einzeln eingegebenen Darts auf Doppel.</p>
        ) : (
          <ul className="rates">
            {overview.doubles.map((d) => (
              <li key={d.label} aria-label={`${d.label}: ${String(d.hits)} von ${String(d.darts)}, ${d.share}`}>
                <span>{d.label}</span>
                <span className="rates__track">
                  <span className="rates__bar" style={{ width: `${String(d.rate * 100)}%` }} />
                </span>
                <span className="rates__count">
                  {d.hits}/{d.darts}
                </span>
                <span>{d.share}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="stack" aria-label="Rekorde">
        <h2>Rekorde</h2>
        {overview.records.length === 0 ? (
          <p className="hint">Noch kein beendetes Training.</p>
        ) : (
          <ul className="list">
            {overview.records.map((r) => (
              <li key={`${r.title} ${r.rules}`} className="list__item list__item--row">
                <span>
                  {r.title}
                  <span className="hint rates__rules">{r.rules}</span>
                </span>
                <strong>{r.result}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Auswertung aller beendeten Spiele, mit Auswahl des Spielers. */
function AllGames() {
  const { playerService, statsService } = useServices();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ playerId: string; overview: PlayerOverview } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void playerService.list().then((r) => {
      if (!active) return;
      if (!r.ok) {
        setError(describeAppError(r.error));
        return;
      }
      setPlayers(r.value);
      setPlayerId((current) => current ?? r.value[0]?.id ?? null);
    });
    return () => {
      active = false;
    };
  }, [playerService, attempt]);

  useEffect(() => {
    if (playerId === null) return;
    let active = true;
    void statsService.overview(playerId).then((r) => {
      if (!active) return;
      if (r.ok) setLoaded({ playerId, overview: r.value });
      else setError(describeAppError(r.error));
    });
    return () => {
      active = false;
    };
  }, [statsService, playerId, attempt]);

  const choices = players ?? [];
  // Werte eines anderen Spielers nie unter dem neuen Namen zeigen.
  const overview = loaded?.playerId === playerId ? loaded.overview : null;

  return (
    <>
      {error !== null && (
        <>
          <ErrorBanner message={error} />
          <button
            type="button"
            className="btn"
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Nochmal versuchen
          </button>
        </>
      )}
      {players?.length === 0 && <p className="hint">Noch keine Spieler. Starte ein Spiel oder ein Training.</p>}
      {playerId !== null && choices.length > 1 && (
        <Choice
          legend="Spieler"
          name="stats-player"
          options={choices.map((p) => ({ value: p.id, label: p.name }))}
          value={playerId}
          onChange={(id) => {
            setError(null);
            setPlayerId(id);
          }}
        />
      )}
      {overview === null && error === null && players?.length !== 0 && <p className="hint">Lädt …</p>}
      {overview !== null && overview.skipped > 0 && (
        <p className="hint" role="status">
          {describeSkipped(overview.skipped)}
        </p>
      )}
      {overview !== null &&
        (overview.games === 0 ? (
          <p className="hint">Noch keine beendeten Spiele. Nach dem ersten Spiel siehst du hier deine Treffer.</p>
        ) : (
          <Overview
            key={playerId}
            playerName={choices.find((p) => p.id === playerId)?.name ?? ''}
            overview={overview}
          />
        ))}
    </>
  );
}

interface StatsScreenProps {
  /** Auswertung des Spiels, aus dem heraus geöffnet wurde; sonst leer. */
  current?: ReactNode;
  onBack: () => void;
}

export function StatsScreen({ current = null, onBack }: StatsScreenProps) {
  const [scope, setScope] = useState<'current' | 'all'>(current === null ? 'all' : 'current');
  const heading = useRef<HTMLHeadingElement>(null);

  // Der Bildschirm wechselt: Screenreader und Tastatur beginnen bei der Überschrift.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1 ref={heading} tabIndex={-1} className="stats-title">
        Statistik
      </h1>
      {current !== null && (
        <Choice
          legend="Umfang"
          name="stats-scope"
          options={[
            { value: 'current', label: 'Dieses Spiel' },
            { value: 'all', label: 'Alle Spiele' },
          ]}
          value={scope}
          onChange={setScope}
        />
      )}
      {scope === 'current' ? current : <AllGames />}
    </main>
  );
}
