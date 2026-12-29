import { useEffect, useState, type Dispatch, type SetStateAction, type SyntheticEvent } from 'react';
import { describeAppError } from '../../app/appError';
import type { Participant, Player } from '../../app/ports';
import { BOT_LEVELS, botSkillForLevel, type BotLevel } from '../../core/bot';
import { MAX_PLAYERS } from '../../core/x01/config';
import { useServices } from '../services';

export interface Entry {
  key: number;
  label: string;
  participant: Participant;
}

const botName = (level: BotLevel) => `Bot (${BOT_LEVELS.find((l) => l.level === level)?.label ?? level})`;

const hasHuman = (entries: readonly Entry[]) => entries.some((e) => e.participant.kind === 'human');

/** Genug Teilnehmer, darunter mindestens ein Mensch? */
export function isReady(entries: readonly Entry[], minimum: 1 | 2): boolean {
  return entries.length >= minimum && hasHuman(entries);
}

interface ParticipantPickerProps {
  entries: readonly Entry[];
  onChange: Dispatch<SetStateAction<Entry[]>>;
  minimum: 1 | 2;
  /** Meldung für den Bildschirm; `null` löscht sie. */
  onError: (message: string | null) => void;
}

/** Teilnehmer zusammenstellen: vorhandene Spieler, neue Spieler und Bots. */
export function ParticipantPicker({ entries, onChange, minimum, onError }: ParticipantPickerProps) {
  const { playerService } = useServices();
  const [players, setPlayers] = useState<Player[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [botLevel, setBotLevel] = useState<BotLevel>('leicht');
  const [customBotName, setCustomBotName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void playerService.list().then((result) => {
      if (!active) return;
      if (result.ok) setPlayers(result.value);
      else onError(describeAppError(result.error));
    });
    return () => {
      active = false;
    };
  }, [playerService, onError]);

  const full = entries.length >= MAX_PLAYERS;
  const chosenIds = new Set(
    entries.flatMap((e) => (e.participant.kind === 'human' ? [e.participant.playerId] : [])),
  );
  const available = players.filter((p) => !chosenIds.has(p.id));
  const shownBotName = customBotName ?? botName(botLevel);

  const addEntry = (label: string, participant: Participant) => {
    if (full) return;
    onChange((current) => [...current, { key: nextKey, label, participant }]);
    setNextKey((k) => k + 1);
  };

  const addPlayer = (player: Player) => {
    addEntry(player.name, { kind: 'human', playerId: player.id });
  };

  const createPlayer = async (event: SyntheticEvent) => {
    event.preventDefault();
    const result = await playerService.create(newPlayerName);
    if (!result.ok) {
      onError(describeAppError(result.error));
      return;
    }
    onError(null);
    setPlayers((current) => [...current, result.value]);
    setNewPlayerName('');
    addPlayer(result.value);
  };

  const addBot = () => {
    const name = shownBotName.trim() === '' ? botName(botLevel) : shownBotName.trim();
    addEntry(name, { kind: 'bot', name, skill: botSkillForLevel(botLevel) });
  };

  return (
  <section className="stack" aria-label="Teilnehmer">
    <h2>Teilnehmer</h2>
    <ul className="list">
      {entries.map((e) => (
        <li key={e.key} className="list__item list__item--row">
          <span>{e.label}</span>
          <button
            type="button"
            className="btn btn--small"
            aria-label={`${e.label} entfernen`}
            onClick={() => {
              onChange((current) => current.filter((x) => x.key !== e.key));
            }}
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
    {entries.length < minimum && (
        <p className="hint">{minimum === 1 ? 'Mindestens ein Teilnehmer' : 'Mindestens zwei Teilnehmer'}</p>
      )}
    {entries.length > 0 && !hasHuman(entries) && <p className="hint">Mindestens ein menschlicher Spieler</p>}
    {full && <p className="hint">Maximal 4 Teilnehmer</p>}

    {available.length > 0 && (
      <div className="row row--wrap">
        {available.map((p) => (
          <button
            key={p.id}
            type="button"
            className="btn"
            disabled={full}
            aria-label={`${p.name} hinzufügen`}
            onClick={() => {
              addPlayer(p);
            }}
          >
            + {p.name}
          </button>
        ))}
      </div>
    )}

    <form className="row row--wrap" onSubmit={(e) => void createPlayer(e)}>
      <label className="field field--grow">
        <span>Neuer Spieler</span>
        <input
          type="text"
          value={newPlayerName}
          maxLength={40}
          onChange={(e) => {
            setNewPlayerName(e.target.value);
          }}
        />
      </label>
      <button type="submit" className="btn" disabled={full}>
        Anlegen und hinzufügen
      </button>
    </form>

    <div className="stack bot-box">
      <div className="levels" role="group" aria-label="Bot-Stärke">
        {BOT_LEVELS.map((l) => (
          <button
            key={l.level}
            type="button"
            className={l.level === botLevel ? 'btn btn--level btn--primary' : 'btn btn--level'}
            aria-pressed={l.level === botLevel}
            onClick={() => {
              setBotLevel(l.level);
            }}
          >
            {l.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>Bot-Name</span>
        <input
          type="text"
          value={shownBotName}
          maxLength={40}
          onChange={(e) => {
            setCustomBotName(e.target.value);
          }}
        />
      </label>
      <button type="button" className="btn" disabled={full} onClick={addBot}>
        Bot hinzufügen
      </button>
    </div>
  </section>
  );
}
