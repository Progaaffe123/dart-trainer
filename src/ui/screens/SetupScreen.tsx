import { useEffect, useState, type SyntheticEvent } from 'react';
import { describeAppError } from '../../app/appError';
import type { Participant, Player } from '../../app/ports';
import { MAX_BOT_AVERAGE, MIN_BOT_AVERAGE } from '../../core/bot';
import { MAX_PLAYERS, type InMode, type OutMode, type X01Config } from '../../core/x01/config';
import { ErrorBanner } from '../components/ErrorBanner';
import { useServices } from '../services';

const START_SCORES = [301, 501, 701] as const;
const BOT_STEP = 5;
const DEFAULT_BOT_AVERAGE = 50;
const MAX_COUNT = 20;

const IN_MODES: readonly { value: InMode; label: string }[] = [
  { value: 'straight', label: 'Straight-In' },
  { value: 'double', label: 'Double-In' },
];
const OUT_MODES: readonly { value: OutMode; label: string }[] = [
  { value: 'double', label: 'Double-Out' },
  { value: 'single', label: 'Straight-Out' },
  { value: 'master', label: 'Master-Out' },
];

interface Entry {
  key: number;
  label: string;
  participant: Participant;
}

const botName = (average: number) => `Bot (Ø ${String(average)})`;

interface ChoiceProps<T extends string | number> {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

function Choice<T extends string | number>({ legend, name, options, value, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="choice__options">
        {options.map((o) => (
          <label key={o.value} className="chip">
            <input
              type="radio"
              name={name}
              checked={o.value === value}
              onChange={() => {
                onChange(o.value);
              }}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface StepperProps {
  label: string;
  /** Zugänglicher Kurzname für die Knöpfe, z. B. "Legs". */
  name: string;
  value: number;
  onChange: (value: number) => void;
}

function Stepper({ label, name, value, onChange }: StepperProps) {
  return (
    <div className="stepper">
      <span className="stepper__label">{label}</span>
      <button
        type="button"
        className="btn btn--icon"
        aria-label={`${name} verringern`}
        disabled={value <= 1}
        onClick={() => {
          onChange(value - 1);
        }}
      >
        −
      </button>
      <output className="stepper__value" aria-label={label}>
        {value}
      </output>
      <button
        type="button"
        className="btn btn--icon"
        aria-label={`${name} erhöhen`}
        disabled={value >= MAX_COUNT}
        onClick={() => {
          onChange(value + 1);
        }}
      >
        +
      </button>
    </div>
  );
}

interface SetupScreenProps {
  onBack: () => void;
  onStarted: (matchId: string) => void;
}

export function SetupScreen({ onBack, onStarted }: SetupScreenProps) {
  const { matchService, playerService } = useServices();
  const [startScore, setStartScore] = useState<301 | 501 | 701>(501);
  const [inMode, setInMode] = useState<InMode>('straight');
  const [outMode, setOutMode] = useState<OutMode>('double');
  const [legs, setLegs] = useState(1);
  const [sets, setSets] = useState(1);

  const [players, setPlayers] = useState<Player[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [botAverage, setBotAverage] = useState(DEFAULT_BOT_AVERAGE);
  const [customBotName, setCustomBotName] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let active = true;
    void playerService.list().then((result) => {
      if (!active) return;
      if (result.ok) {
        setPlayers(result.value);
      } else {
        setError(describeAppError(result.error));
      }
    });
    return () => {
      active = false;
    };
  }, [playerService]);

  const full = entries.length >= MAX_PLAYERS;
  const chosenIds = new Set(
    entries.flatMap((e) => (e.participant.kind === 'human' ? [e.participant.playerId] : [])),
  );
  const available = players.filter((p) => !chosenIds.has(p.id));
  const hasHuman = entries.some((e) => e.participant.kind === 'human');
  const shownBotName = customBotName ?? botName(botAverage);

  const addEntry = (label: string, participant: Participant) => {
    if (entries.length >= MAX_PLAYERS) return;
    setEntries((current) => [...current, { key: nextKey, label, participant }]);
    setNextKey((k) => k + 1);
  };

  const addPlayer = (player: Player) => {
    addEntry(player.name, { kind: 'human', playerId: player.id });
  };

  const createPlayer = async (event: SyntheticEvent) => {
    event.preventDefault();
    const result = await playerService.create(newPlayerName);
    if (!result.ok) {
      setError(describeAppError(result.error));
      return;
    }
    setError(null);
    setPlayers((current) => [...current, result.value]);
    setNewPlayerName('');
    addPlayer(result.value);
  };

  const addBot = () => {
    const name = shownBotName.trim() === '' ? botName(botAverage) : shownBotName.trim();
    addEntry(name, { kind: 'bot', name, skill: { targetAverage: botAverage } });
  };

  const start = async () => {
    setStarting(true);
    setError(null);
    const config: X01Config = { startScore, inMode, outMode, legsToWinSet: legs, setsToWinMatch: sets };
    const result = await matchService.start(
      config,
      entries.map((e) => e.participant),
    );
    setStarting(false);
    if (result.ok) {
      onStarted(result.value.id);
    } else {
      setError(describeAppError(result.error));
    }
  };

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1>Neues Spiel</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}

      <section className="stack" aria-label="Spielregeln">
        <Choice
          legend="Startpunktzahl"
          name="startScore"
          options={START_SCORES.map((s) => ({ value: s, label: String(s) }))}
          value={startScore}
          onChange={setStartScore}
        />
        <Choice legend="Check-in" name="inMode" options={IN_MODES} value={inMode} onChange={setInMode} />
        <Choice legend="Check-out" name="outMode" options={OUT_MODES} value={outMode} onChange={setOutMode} />
        <Stepper label="Legs (first to)" name="Legs" value={legs} onChange={setLegs} />
        <Stepper label="Sets (first to)" name="Sets" value={sets} onChange={setSets} />
      </section>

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
                  setEntries((current) => current.filter((x) => x.key !== e.key));
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        {entries.length === 0 && <p className="hint">Mindestens ein Teilnehmer</p>}
        {entries.length > 0 && !hasHuman && <p className="hint">Mindestens ein menschlicher Spieler</p>}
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
          <label className="field">
            <span>Bot-Average</span>
            <div className="row">
              <input
                type="range"
                className="slider"
                min={MIN_BOT_AVERAGE}
                max={MAX_BOT_AVERAGE}
                step={BOT_STEP}
                value={botAverage}
                aria-label="Bot-Average"
                onChange={(e) => {
                  setBotAverage(Number(e.target.value));
                }}
              />
              <output className="slider__value">{botAverage}</output>
            </div>
          </label>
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

      <button
        type="button"
        className="btn btn--primary btn--wide"
        disabled={!hasHuman || starting}
        onClick={() => void start()}
      >
        Spiel starten
      </button>
    </main>
  );
}
