import { useCallback, useEffect, useMemo, useState } from 'react';
import { InputQueue, type Discarded, type DiscardReason, type Failure, type QueuedInput } from '../../app/inputQueue';
import { describeAppError } from '../../app/appError';
import { buildCheckoutView, buildMatchView, isBotCheckout } from '../../app/matchView';
import type { Player, Settings, StoredMatch } from '../../app/ports';
import { DEFAULT_SETTINGS, describeSettingsLoadError } from '../../app/settingsService';
import { dartLabel, type Dart } from '../../core/dart';
import { AbortDialog } from '../components/AbortDialog';
import { DartPad } from '../components/DartPad';
import { ErrorBanner } from '../components/ErrorBanner';
import { Scoreboard } from '../components/Scoreboard';
import { UndoKey } from '../components/UndoKey';
import { DartCountPrompt, VisitTotalPad, type DartCounts } from '../components/VisitTotalPad';
import { useServices } from '../services';
import { SummaryScreen } from './SummaryScreen';

/** Pause vor jedem Bot-Dart, damit man sieht, was er nacheinander wirft. */
export const BOT_DELAY_MS = 900;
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

/** Speicherfehler bei einer Eingabe: der Wurf ist weder gespeichert noch gezählt. */
function describeFailure(input: QueuedInput, failure: Failure): string {
  if ('thrown' in failure) return `Unerwarteter Fehler: ${failure.thrown} Es wurde nichts verändert.`;
  const text = describeAppError(failure.error);
  if (input.kind === 'abort') return `Das Spiel wurde nicht abgebrochen: ${text}`;
  const what = input.label;
  return failure.error.code === 'STORAGE' ? `Nicht gespeichert: ${what} wurde nicht gezählt. ${text}` : text;
}

function describeLost(lost: number): string {
  if (lost === 0) return '';
  return lost === 1
    ? ' 1 weitere Eingabe wurde ebenfalls nicht gezählt.'
    : ` ${String(lost)} weitere Eingaben wurden ebenfalls nicht gezählt.`;
}

const DISCARD_REASONS: Readonly<Record<DiscardReason, string>> = {
  botTurn: 'Der Bot ist am Zug.',
  visitEnded: 'Die Aufnahme war mit Bust oder Checkout beendet.',
  gameEnded: 'Das Spiel war damit beendet.',
};

function describeDiscarded({ dropped, undone }: Discarded, reason: DiscardReason): string {
  const which = undone.length === 1 ? 'die nicht gezählte Eingabe' : 'die nicht gezählten Eingaben';
  const taken = `${which} ${undone.join(', ')}`;
  const undoNote = `Rückgängig hat nur ${taken} zurückgenommen`;
  if (dropped.length === 0) return `${undoNote}: ${DISCARD_REASONS[reason]}`;
  const what = dropped.length === 1 ? '1 Eingabe wurde' : `${String(dropped.length)} Eingaben wurden`;
  const message = `${what} nicht gezählt (${dropped.join(', ')}): ${DISCARD_REASONS[reason]}`;
  return undone.length === 0 ? message : `${message} ${undoNote}.`;
}

export function PlayScreen({ matchId, onNewGame, onHome }: PlayScreenProps) {
  const { matchService, playerService, settingsService } = useServices();
  const [stored, setStored] = useState<StoredMatch | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  /** Einstellungen nicht ladbar: Das Spiel läuft mit den Standardwerten, der Hinweis bleibt bis zum Schließen. */
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Speicherfehler bleiben sichtbar, bis wieder erfolgreich gespeichert wurde. */
  const [storageWarning, markStorageWarning] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  /** Laufende und wartende Änderungen. */
  const [queued, setQueued] = useState(0);
  /** Hinweis auf verworfene Eingaben; bleibt bis zur nächsten Eingabe oder zum Schließen. */
  const [notice, setNotice] = useState<string | null>(null);
  const [botStalled, setBotStalled] = useState(false);
  /** Der Bot hat gerade ausgecheckt; seine Aufnahme wird noch gezeigt. */
  const [holding, setHolding] = useState(false);
  const [totalMode, setTotalMode] = useState(false);
  const [totalText, setTotalText] = useState('');
  const [pending, setPending] = useState<PendingTotal | null>(null);
  /** Die Frage „Spiel abbrechen?“ ist offen: Tastatur und Bot pausieren. */
  const [confirmingAbort, setConfirmingAbort] = useState(false);
  /** Der Abbruch ist gespeichert; danach geht es zur Startseite. */
  const [aborted, setAborted] = useState(false);
  /** Der Abbruch wartet in der Schlange: nichts mehr eintippen. */
  const [aborting, setAborting] = useState(false);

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
  }, [matchService, playerService, settingsService, matchId, loadAttempt]);

  const view = useMemo(() => {
    if (stored === null) return null;
    return (holding ? buildCheckoutView(stored, players, settings) : null) ?? buildMatchView(stored, players, settings);
  }, [stored, players, settings, holding]);

  /** Alle Änderungen laufen nacheinander; der Anzeigezustand ändert sich nur nach erfolgreichem Speichern. */
  const [queue] = useState(
    () =>
      new InputQueue({
        size: setQueued,
        saved: (input, next) => {
          if (input.kind === 'abort') {
            setAborted(true);
            return;
          }
          setStored(next);
          // Nur nach einem Bot-Wurf; jede andere Änderung (z. B. Rückgängig) beendet die Pause.
          setHolding(input.kind === 'bot' && isBotCheckout(next));
          setError(null);
          markStorageWarning(false);
        },
        failed: (input, failure, lost, dropped) => {
          const storage = 'error' in failure && failure.error.code === 'STORAGE';
          // Ein wartender Abbruch fällt mit weg, wenn eine Eingabe davor scheitert: klar sagen.
          const abortLost = dropped.some((d) => d.kind === 'abort');
          setAborting(false);
          const lostText = describeLost(abortLost ? lost - 1 : lost);
          setError(
            describeFailure(input, failure) +
              lostText +
              (abortLost ? ' Das Spiel wurde nicht abgebrochen, bitte erneut versuchen.' : ''),
          );
          markStorageWarning(storage);
          // Sonst würde der nächste Bot-Wurf die Meldung gleich wieder löschen.
          if (storage || input.kind === 'bot') setBotStalled(true);
        },
        discarded: (inputs, reason) => {
          setNotice(describeDiscarded(inputs, reason));
        },
      }),
  );

  const submit = useCallback(
    (input: QueuedInput) => {
      if (!storageWarning) setError(null);
      if (input.kind !== 'bot') setNotice(null);
      setBotStalled(false);
      queue.push(input);
    },
    [queue, storageWarning],
  );

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => {
      setHolding(false);
    }, CHECKOUT_HOLD_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [holding]);

  useEffect(() => {
    if (aborted) onHome();
  }, [aborted, onHome]);

  const busy = queued > 0;
  const isBotTurn = view?.isBotTurn === true;
  useEffect(() => {
    // Der Bot wartet, bis alle Eingaben gespeichert sind und niemand gerade abbrechen will.
    if (!isBotTurn || busy || botStalled || confirmingAbort || aborted) return;
    const timer = setTimeout(() => {
      submit({ kind: 'bot', name: 'Bot-Wurf', label: 'Der Bot-Wurf', run: () => matchService.playBotDart(matchId) });
    }, BOT_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isBotTurn, busy, botStalled, confirmingAbort, aborted, stored, matchService, matchId, submit]);

  if (view === null) {
    return (
      <main className="screen">
        {error !== null && (
          <ErrorBanner
            message={error}
            onDismiss={() => {
              setError(null);
            }}
          />
        )}
        {loadFailed ? (
          <div className="stack">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setLoadFailed(false);
                setError(null);
                setLoadAttempt((n) => n + 1);
              }}
            >
              Erneut versuchen
            </button>
            <button type="button" className="btn" onClick={onHome}>
              Startseite
            </button>
          </div>
        ) : (
          <p className="hint">Spiel wird geladen …</p>
        )}
      </main>
    );
  }

  const stalled = botStalled && view.isBotTurn;
  const banner = (
    <>
      {error !== null && (
        <ErrorBanner
          message={stalled ? `${error} Mit ✕ wird der Bot-Wurf erneut versucht.` : error}
          {...(storageWarning && !stalled
            ? {}
            : {
                onDismiss: () => {
                  setError(null);
                  markStorageWarning(false);
                  setBotStalled(false);
                },
              })}
        />
      )}
      {settingsError !== null && (
        <ErrorBanner
          message={settingsError}
          onDismiss={() => {
            setSettingsError(null);
          }}
        />
      )}
      {notice !== null && (
        <ErrorBanner
          message={notice}
          onDismiss={() => {
            setNotice(null);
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
        <SummaryScreen view={view} disabled={busy} onUndo={undo} onNewGame={onNewGame} onHome={onHome} />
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
            {view.isBotTurn && !botStalled ? (
              <p className="play__info play__info--bot">{botName} wirft …</p>
            ) : holding ? (
              <p className="play__info play__info--bot">{botName} hat ausgecheckt!</p>
            ) : (
              <p className="hint play__config">{view.configSummary}</p>
            )}
          </div>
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
            setAborting(true);
            submit({ kind: 'abort', name: 'Abbrechen', label: 'Das Abbrechen', run: () => matchService.abort(matchId) });
          }}
        />
      )}
    </main>
  );
}
