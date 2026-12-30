import { useCallback, useEffect, useMemo, useState } from 'react';
import { describeAppError } from '../../app/appError';
import { buildGameView, gameTitle, summarizeGameConfig } from '../../app/gameView';
import { gameHits } from '../../app/hitView';
import { GameQueue } from '../../app/inputQueue';
import type { Player, Settings, StoredGame } from '../../app/ports';
import { DEFAULT_SETTINGS, describeSettingsLoadError } from '../../app/settingsService';
import { dartLabel, type Dart } from '../../core/dart';
import { CRICKET_NUMBERS } from '../../core/games/cricket';
import type { GameConfig } from '../../core/games/game';
import { AbortDialog } from '../components/AbortDialog';
import { AttemptPad } from '../components/AttemptPad';
import { CricketBoard } from '../components/CricketBoard';
import { DartPad } from '../components/DartPad';
import { ErrorBanner } from '../components/ErrorBanner';
import { HitPanel } from '../components/HitPanel';
import { LoadingScreen } from '../components/LoadingScreen';
import { PlayBanners } from '../components/PlayBanners';
import { StatsKey } from '../components/StatsKey';
import { TrainingBoard } from '../components/TrainingBoard';
import { useServices } from '../services';
import { useStatsLink } from '../statsLink';
import { useBotTurn, usePlayQueue } from '../usePlayQueue';
import { useStartGame } from '../useStartGame';
import { useTrainingRecord, type RecordQuery } from '../useTrainingRecord';
import { GameSummary } from './GameSummary';

interface GamePlayScreenProps {
  gameId: string;
  /** Dasselbe noch einmal: das neue Spiel ist schon gestartet. */
  onAgain: (gameId: string) => void;
  /** Zurück zur Auswahl, mit den bisherigen Regeln und dem (ersten) menschlichen Spieler. */
  onNew: (config: GameConfig, playerId: string | null) => void;
  onHome: () => void;
}

/** Rekordabfrage zum laufenden Training, ohne dieses selbst; `null` bei Cricket. */
function recordQuery(stored: StoredGame | null): RecordQuery | null {
  const config = stored?.game.config;
  const participant = stored?.participants[0];
  if (stored === null || config === undefined || config.type === 'cricket' || participant?.kind !== 'human') return null;
  return { config, playerId: participant.playerId, exceptId: stored.id };
}

/** Spielbildschirm für Trainingsspiele und Cricket. */
export function GamePlayScreen({ gameId, onAgain, onNew, onHome }: GamePlayScreenProps) {
  const { gameService, playerService, settingsService } = useServices();
  /** Die Statistik verdeckt das Spiel: Der Bot wartet. */
  const statsOpen = useStatsLink()?.isOpen === true;
  const [stored, setStored] = useState<StoredGame | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /** Einstellungen nicht ladbar: Vorschläge folgen den Standardwerten, der Hinweis bleibt bis zum Schließen. */
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  /** Die Frage „abbrechen?“ ist offen: Tastatur und Bot pausieren. */
  const [confirmingAbort, setConfirmingAbort] = useState(false);
  const input = usePlayQueue<StoredGame>({
    createQueue: (report) => new GameQueue(report),
    onSaved: (_, next) => {
      setStored(next);
    },
    onAborted: onHome,
  });
  const { error, setError, submit, busy, aborting, aborted } = input;
  const { starting, start } = useStartGame(onAgain, setError);

  useEffect(() => {
    let active = true;
    const loading = Promise.all([gameService.load(gameId), playerService.list(), settingsService.load()]);
    void loading.then(([game, list, loadedSettings]) => {
      if (!active) return;
      if (loadedSettings.ok) setSettings(loadedSettings.value);
      else setSettingsError(describeSettingsLoadError(loadedSettings.error));
      const messages: string[] = [];
      if (game.ok) setStored(game.value);
      else messages.push(describeAppError(game.error));
      if (list.ok) setPlayers(list.value);
      else messages.push(describeAppError(list.error));
      setLoadFailed(messages.length > 0);
      setError(messages.length > 0 ? messages.join(' ') : null);
    });
    return () => {
      active = false;
    };
  }, [gameService, playerService, settingsService, gameId, loadAttempt, setError]);

  const view = useMemo(() => (stored === null ? null : buildGameView(stored, players, settings)), [stored, players, settings]);
  const record = useTrainingRecord(recordQuery(stored), view?.over);

  const throwBotDart = useCallback(() => {
    submit({ kind: 'bot', name: 'Bot-Wurf', label: 'Der Bot-Wurf', run: () => gameService.playBotDart(gameId) });
  }, [submit, gameService, gameId]);
  useBotTurn(view?.isBotTurn === true && input.idle && !confirmingAbort && !statsOpen, stored, throwBotDart);

  if (view === null || stored === null) {
    return (
      <LoadingScreen
        error={error}
        failed={loadFailed}
        onDismiss={() => {
          setError(null);
        }}
        onRetry={() => {
          setLoadFailed(false);
          setError(null);
          setLoadAttempt((n) => n + 1);
        }}
        onHome={onHome}
      />
    );
  }

  const { config } = stored.game;
  const configSummary = `${gameTitle(config.type)} · ${summarizeGameConfig(config)}`;
  const banner = (
    <>
      <PlayBanners input={input} isBotTurn={view.isBotTurn} />
      {/* Nur die Leiter schlägt Checkouts vor; alle anderen Spiele brauchen die Einstellungen nicht. */}
      {settingsError !== null && view.type === 'ladder' && (
        <ErrorBanner
          message={settingsError}
          onDismiss={() => {
            setSettingsError(null);
          }}
        />
      )}
    </>
  );
  const undo = () => {
    submit({ kind: 'undo', name: 'Rückgängig', label: 'Das Zurücknehmen', run: () => gameService.undo(gameId) });
  };

  if (view.over) {
    return (
      <main className="screen">
        {banner}
        <GameSummary
          view={view}
          hits={gameHits(stored, players)}
          configSummary={configSummary}
          record={record}
          disabled={busy || starting}
          onAgain={() => void start(config, stored.participants)}
          onNew={() => {
            onNew(config, stored.participants.find((p) => p.kind === 'human')?.playerId ?? null);
          }}
          onHome={onHome}
          onUndo={undo}
        />
      </main>
    );
  }

  /** Nur wenn niemand etwas eintippen darf; während des Speicherns wird eingereiht. */
  const locked = view.isBotTurn || confirmingAbort || aborting || aborted;
  const undoDisabled = aborting || aborted;
  const what = view.type === 'cricket' ? 'Spiel' : 'Training';
  const throwDart = (dart: Dart) => {
    const name = dartLabel(dart);
    submit({ kind: 'score', name, label: `Der Dart ${name}`, run: () => gameService.throwDart(gameId, dart) });
  };
  const attempt = (hit: boolean) => {
    const name = hit ? 'Getroffen' : 'Daneben';
    submit({ kind: 'score', name, label: `Der Wurf „${name}“`, run: () => gameService.recordAttempt(gameId, hit) });
  };

  return (
    <main className="play">
      <section className="play__board">
        {banner}
        {view.type === 'cricket' ? (
          <CricketBoard view={view} />
        ) : (
          <TrainingBoard view={view} record={record} />
        )}
        <div className="play__bar">
          <button
            type="button"
            className="key play__abort"
            aria-label={`${what} abbrechen`}
            aria-haspopup="dialog"
            disabled={aborting || aborted}
            onClick={() => {
              setConfirmingAbort(true);
            }}
          >
            Abbrechen
          </button>
          <div className="play__status">
            {view.type === 'cricket' && view.isBotTurn && !input.botStalled ? (
              <p className="play__info play__info--bot">{view.players[view.currentPlayer]?.name} wirft …</p>
            ) : (
              <p className="hint play__config">{configSummary}</p>
            )}
          </div>
          <StatsKey
            disabled={busy || aborting || aborted}
            current={() => <HitPanel participants={gameHits(stored, players)} />}
          />
        </div>
      </section>
      <section className="play__pad" aria-label="Eingabe">
        {view.type === 'cricket' || view.type === 'scoring' || view.type === 'ladder' ? (
          <DartPad
            disabled={locked}
            onDart={throwDart}
            onUndo={undo}
            undoDisabled={undoDisabled}
            {...(view.type === 'cricket' ? { numbers: CRICKET_NUMBERS } : {})}
          />
        ) : (
          <AttemptPad disabled={locked} onAttempt={attempt} onUndo={undo} undoDisabled={undoDisabled} />
        )}
      </section>
      {confirmingAbort && (
        <AbortDialog
          what={what}
          onKeepPlaying={() => {
            setConfirmingAbort(false);
          }}
          onAbort={() => {
            setConfirmingAbort(false);
            input.abort(() => gameService.abort(gameId));
          }}
        />
      )}
    </main>
  );
}
