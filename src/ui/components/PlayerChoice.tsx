import { useEffect, useState, type SyntheticEvent } from 'react';
import { describeAppError } from '../../app/appError';
import type { Player } from '../../app/ports';
import { useServices } from '../services';
import { Choice } from './Choice';

interface PlayerChoiceProps {
  value: string | null;
  /** Vorausgewählter Spieler; ohne ihn (oder wenn es ihn nicht mehr gibt) der zuerst angelegte. */
  initial: string | null;
  onChange: (playerId: string) => void;
  /** Meldung für den Bildschirm; `null` löscht sie. */
  onError: (message: string | null) => void;
}

/** Einen Spieler wählen oder neu anlegen. */
export function PlayerChoice({ value, initial, onChange, onError }: PlayerChoiceProps) {
  const { playerService } = useServices();
  const [players, setPlayers] = useState<Player[]>([]);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    let active = true;
    void playerService.list().then((result) => {
      if (!active) return;
      if (!result.ok) {
        onError(describeAppError(result.error));
        return;
      }
      setPlayers(result.value);
      const chosen = result.value.find((p) => p.id === initial) ?? result.value[0];
      if (chosen !== undefined) onChange(chosen.id);
    });
    return () => {
      active = false;
    };
  }, [playerService, initial, onChange, onError]);

  const create = async (event: SyntheticEvent) => {
    event.preventDefault();
    const result = await playerService.create(newName);
    if (!result.ok) {
      onError(describeAppError(result.error));
      return;
    }
    onError(null);
    setPlayers((current) => [...current, result.value]);
    setNewName('');
    onChange(result.value.id);
  };

  return (
    <>
      {players.length > 0 && (
        <Choice
          legend="Spieler"
          name="player"
          options={players.map((p) => ({ value: p.id, label: p.name }))}
          value={value ?? ''}
          onChange={onChange}
        />
      )}
      <form className="row row--wrap" onSubmit={(e) => void create(e)}>
        <label className="field field--grow">
          <span>Neuer Spieler</span>
          <input
            type="text"
            value={newName}
            maxLength={40}
            onChange={(e) => {
              setNewName(e.target.value);
            }}
          />
        </label>
        <button type="submit" className="btn">
          Anlegen
        </button>
      </form>
    </>
  );
}
