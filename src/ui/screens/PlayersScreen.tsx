import { useEffect, useState, type SyntheticEvent } from 'react';
import type { Player } from '../../app/ports';
import { describeAppError } from '../../app/appError';
import { ErrorBanner } from '../components/ErrorBanner';
import { useServices } from '../services';

export function PlayersScreen({ onBack }: { onBack: () => void }) {
  const { playerService } = useServices();
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void playerService.list().then((result) => {
      if (!active) return;
      if (result.ok) {
        setPlayers(result.value);
      } else {
        setError(describeAppError(result.error));
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [playerService]);

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    const result = await playerService.create(name);
    if (result.ok) {
      setPlayers((current) => [...current, result.value]);
      setName('');
      setError(null);
    } else {
      setError(describeAppError(result.error));
    }
  };

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1>Spieler</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}
      <form className="row" onSubmit={(e) => void create(e)}>
        <label className="field field--grow">
          <span>Neuer Spieler</span>
          <input
            type="text"
            value={name}
            maxLength={40}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </label>
        <button type="submit" className="btn btn--primary">
          Anlegen
        </button>
      </form>
      {!loading && players.length === 0 && <p className="hint">Noch keine Spieler angelegt.</p>}
      <ul className="list">
        {players.map((p) => (
          <li key={p.id} className="list__item">
            {p.name}
          </li>
        ))}
      </ul>
    </main>
  );
}
