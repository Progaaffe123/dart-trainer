import { useCallback, useEffect, useMemo, useState } from 'react';
import { InputQueue } from '../../app/inputQueue';
import { describeAppError } from '../../app/appError';
import { matchHits } from '../../app/hitView';
import { buildCheckoutView, buildMatchView, isBotCheckout } from '../../app/matchView';
import type { Player, Settings, StoredMatch } from '../../app/ports';
import { DEFAULT_SETTINGS, describeSettingsLoadError } from '../../app/settingsService';
import { dartLabel, type Dart } from '../../core/dart';
import { AbortDialog } from '../components/AbortDialog';
import { DartPad } from '../components/DartPad';
import { ErrorBanner } from '../components/ErrorBanner';
import { LoadingScreen } from '../components/LoadingScreen';
import { HitPanel } from '../components/HitPanel';
import { MatchValues } from '../components/MatchValues';
import { PlayBanners } from '../components/PlayBanners';
import { Scoreboard } from '../components/Scoreboard';
import { StatsKey } from '../components/StatsKey';
import { UndoKey } from '../components/UndoKey';
import { DartCountPrompt, VisitTotalPad, type DartCounts } from '../components/VisitTotalPad';
import { useServices } from '../services';
import { useStatsLink } from '../statsLink';
import { useBotTurn, usePlayQueue } from '../usePlayQueue';
import { SummaryScreen } from './SummaryScreen';

export { BOT_DELAY_MS } from '../usePlayQueue';
/** So lange bleibt die Gewinner-Aufnahme nach einem Bot-Checkout stehen. */
export const CHECKOUT_HOLD_MS = 1500;

interface PlayScreenProps {
  matchId: string;
  onNewGame: () => void;
  onHome: () => void;
}

interface PendingTotal {
  total: number;
  isCheckout: boolean;
  minDarts: 1 | 2 | 3;
  askDouble: boolean;
}

export function PlayScreen({ matchId, onNewGame, onHome }: PlayScreenProps) {
  const { matchService, playerService, settingsService } = useServices();
  /** Die Statistik verdeckt das Spiel: Bot und Checkout-Pause warten. */
  const statsOpen = useStatsLink()?.isOpen === true;
  const [stored, setStored] = useState<StoredMatch | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /** Einstellungen nicht ladbar: Das Spiel läuft mit den Standardwerten, der Hinweis bleibt bis zum Schließen. */
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  /** Der Bot hat gerade ausgecheckt; seine Aufnahme wird noch gezeigt. */
  const [holding, setHolding] = useState(false);
  const [totalMode, setTotalMode] = useState(false);
  const [totalText, setTotalText] = useState('');
  const [pending, setPending] = useState<PendingTotal | null>(null);
  /** Die Frage „Spiel abbrechen?“ ist offen: Tastatur und Bot pausieren. */
  const [confirmingAbort, setConfirmingAbort] = useState(false);
  const input = usePlayQueue<StoredMatch>({
    createQueue: (report) => new InputQueue(report),
    onSaved: (saved, next) => {
      setStored(next);
      // Nur nach einem Bot-Wurf; jede andere Änderung (z. B. Rückgängig) beendet die Pause.
      setHolding(saved.kind === 'bot' && isBotCheckout(next));
    },
    onAborted: onHome,
  });
  const { error, setError, submit, busy, aborting, aborted } = input;

  useEffect(() => {
    let active = true;
    const loading = Promise.all([matchService.load(matchId), playerService.list(), settingsService.load()]);
    void loading.then(([match, list, loadedSettings]) => {
      if (!active) return;
      if (loadedSettings.ok) setSettings(loadedSettings.value);
      else setSettingsError(describeSettingsLoadError(loadedSettings.error));
      const messages: string[] = [];
      if (match.ok) setStored(match.value);
      else messages.push(describeAppError(match.error));
      if (list.ok) setPlayers(list.value);
      else messages.push(describeAppError(list.error));
      setLoadFailed(messages.length > 0);
      setError(messages.length > 0 ? messages.join(' ') : null);
    });
    return () => {
      active = false;
    };
  }, [matchService, playerService, settingsService, matchId, loadAttempt, setError]);

  const view = useMemo(() => {
    if (stored === null) return null;
    return (holding ? buildCheckoutView(stored, players, settings) : null) ?? buildMatchView(stored, players, settings);
  }, [stored, players, settings, holding]);

  useEffect(() => {
    if (!holding || statsOpen) return;
    const timer = setTimeout(() => {
      setHolding(false);
    }, CHECKOUT_HOLD_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [holding, statsOpen]);

  const throwBotDart = useCallback(() => {
    submit({ kind: 'bot', name: 'Bot-Wurf', label: 'Der Bot-Wurf', run: () => matchService.playBotDart(matchId) });
  }, [submit, matchService, matchId]);
  // Der Bot wartet, bis alle Eingaben gespeichert sind und niemand gerade abbrechen will.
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

  const banner = (
    <>
      <PlayBanners input={input} isBotTurn={view.isBotTurn} />
      {settingsError !== null && (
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
    submit({
      kind: 'undo',
      name: 'Rückgängig',
      label: 'Das Zurücknehmen',
      run: async () => {
        const result = await matchService.undo(matchId);
        if (result.ok) setPending(null);
        return result;
      },
    });
  };

  if (view.winnerIndex !== null) {
    return (
      <main className="screen">
        {banner}
        <SummaryScreen
          view={view}
          hits={matchHits(stored, players)}
          disabled={busy}
          onUndo={undo}
          onNewGame={onNewGame}
          onHome={onHome}
        />
      </main>
    );
  }

  /** Nur wenn niemand etwas eintippen darf; während des Speicherns wird eingereiht. */
  const locked = holding || view.isBotTurn || confirmingAbort || aborting || aborted;
  const current = view.participants[view.currentPlayer];
  const botName = current?.name ?? '';

  const throwDart = (dart: Dart) => {
    const name = dartLabel(dart);
    submit({ kind: 'score', name, label: `Der Dart ${name}`, run: () => matchService.throwDart(matchId, dart) });
  };

  const sendTotal = (total: number, counts: DartCounts) => {
    // Sofort leeren, damit die nächste Summe schon getippt werden kann.
    setTotalText('');
    submit({
      kind: 'score',
      name: `Summe ${String(total)}`,
      label: `Die Summe ${String(total)}`,
      run: async () => {
        const result = await matchService.enterVisitTotal(matchId, total, counts.dartsThrown, counts.dartsAtDouble);
        if (result.ok) setPending(null);
        // Auf dem Bot-Zug abgewiesen: verworfen wie ein wartender Dart, nicht zum erneuten Senden anbieten.
        else if (result.error.code !== 'NOT_HUMAN_TURN') setTotalText((text) => (text === '' ? String(total) : text));
        return result;
      },
    });
  };

  const submitTotal = (total: number) => {
    const rest = current?.remaining ?? 0;
    const isCheckout = total === rest;
    const askDouble = view.outMode !== 'single';
    if (view.minCheckoutDarts !== null && (isCheckout || askDouble)) {
      setPending({ total, isCheckout, minDarts: view.minCheckoutDarts, askDouble });
      return;
    }
    sendTotal(total, { dartsThrown: 3, dartsAtDouble: 0 });
  };


  const summeSwitch = (
    <button
      type="button"
      role="switch"
      aria-checked={totalMode}
      aria-label="Summe"
      className={totalMode ? 'key play__summe key--on' : 'key play__summe'}
      disabled={locked || busy || view.currentVisit.length > 0}
      onClick={() => {
        setTotalMode(!totalMode);
        setPending(null);
      }}
    >
      Summe
    </button>
  );

  return (
    <main className="play">
      <section className="play__board">
        {banner}
        <Scoreboard view={view} />
        {/* Unten statt oben: Oben legt iOS seinen Weichzeichner der Statusleiste über den Inhalt. */}
        <div className="play__bar">
          <button
            type="button"
            className="key play__abort"
            aria-label="Spiel abbrechen"
            aria-haspopup="dialog"
            disabled={holding || aborting || aborted}
            onClick={() => {
              setConfirmingAbort(true);
            }}
          >
            Abbrechen
          </button>
          <div className="play__status">
            {view.isBotTurn && !input.botStalled ? (
              <p className="play__info play__info--bot">{botName} wirft …</p>
            ) : holding ? (
              <p className="play__info play__info--bot">{botName} hat ausgecheckt!</p>
            ) : (
              <p className="hint play__config">{view.configSummary}</p>
            )}
          </div>
          <StatsKey
            disabled={busy || aborting || aborted}
            current={() => (
              <>
                <MatchValues view={view} />
                <HitPanel participants={matchHits(stored, players)} />
              </>
            )}
          />
          {summeSwitch}
        </div>
      </section>
      <section className="play__pad" aria-label="Eingabe">
        {totalMode ? (
          <>
            {pending === null ? (
              <VisitTotalPad
                value={totalText}
                disabled={locked}
                submitDisabled={busy}
                onChange={setTotalText}
                onSubmit={submitTotal}
              />
            ) : (
              <DartCountPrompt
                total={pending.total}
                isCheckout={pending.isCheckout}
                minDarts={pending.minDarts}
                askDouble={pending.askDouble}
                outMode={view.outMode}
                disabled={locked || busy}
                onConfirm={(counts) => {
                  sendTotal(pending.total, counts);
                }}
                onCancel={() => {
                  setPending(null);
                }}
              />
            )}
            <div className="play__undo">
              <UndoKey onUndo={undo} disabled={aborting || aborted} />
            </div>
          </>
        ) : (
          <DartPad disabled={locked} onDart={throwDart} onUndo={undo} undoDisabled={aborting || aborted} />
        )}
      </section>
      {confirmingAbort && (
        <AbortDialog
          onKeepPlaying={() => {
            setConfirmingAbort(false);
          }}
          onAbort={() => {
            setConfirmingAbort(false);
            input.abort(() => matchService.abort(matchId));
          }}
        />
      )}
    </main>
  );
}
