import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { describeAppError, type AppError } from '../../app/appError';
import { buildCheckoutView, buildMatchView } from '../../app/matchView';
import type { Player, StoredMatch } from '../../app/ports';
import { dartLabel, type Dart } from '../../core/dart';
import type { Result } from '../../core/result';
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

type Op = Promise<Result<StoredMatch, AppError>>;

/** Speicherfehler bei einer Eingabe: der Wurf ist weder gespeichert noch gezählt. */
function describeInputError(what: string, error: AppError): string {
  const text = describeAppError(error);
  return error.code === 'STORAGE' ? `Nicht gespeichert: ${what} wurde nicht gezählt. ${text}` : text;
}

export function PlayScreen({ matchId, onNewGame, onHome }: PlayScreenProps) {
  const { matchService, playerService } = useServices();
  const [stored, setStored] = useState<StoredMatch | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Speicherfehler bleiben sichtbar, bis wieder erfolgreich gespeichert wurde. */
  const [storageWarning, setStorageWarning] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [botStalled, setBotStalled] = useState(false);
  /** Der Bot hat gerade ausgecheckt; seine Aufnahme wird noch gezeigt. */
  const [holding, setHolding] = useState(false);
  const [totalMode, setTotalMode] = useState(false);
  const [totalText, setTotalText] = useState('');
  const [pending, setPending] = useState<PendingTotal | null>(null);
  const busyRef = useRef(false);
  const storageWarningRef = useRef(false);

  useEffect(() => {
    let active = true;
    void Promise.all([matchService.load(matchId), playerService.list()]).then(([match, list]) => {
      if (!active) return;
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
  }, [matchService, playerService, matchId, loadAttempt]);

  const view = useMemo(() => {
    if (stored === null) return null;
    return (holding ? buildCheckoutView(stored, players) : null) ?? buildMatchView(stored, players);
  }, [stored, players, holding]);

  const markStorageWarning = useCallback((on: boolean) => {
    storageWarningRef.current = on;
    setStorageWarning(on);
  }, []);

  /** Führt genau eine Änderung gleichzeitig aus; der Anzeigezustand ändert sich nur nach erfolgreichem Speichern. */
  const run = useCallback(async (what: string, op: () => Op, isBot = false): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    if (!storageWarningRef.current) setError(null);
    setBotStalled(false);
    let result: Awaited<Op>;
    try {
      result = await op();
    } catch (e) {
      setError(`Unerwarteter Fehler: ${e instanceof Error ? e.message : String(e)} Es wurde nichts verändert.`);
      markStorageWarning(false);
      if (isBot) setBotStalled(true);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    if (result.ok) {
      setStored(result.value);
      // Nur nach einem Bot-Wurf; jede andere Änderung (z. B. Rückgängig) beendet die Pause.
      setHolding(isBot && buildCheckoutView(result.value, []) !== null);
      setError(null);
      markStorageWarning(false);
      return true;
    }
    setError(describeInputError(what, result.error));
    markStorageWarning(result.error.code === 'STORAGE');
    if (isBot) setBotStalled(true);
    return false;
  }, [markStorageWarning]);

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => {
      setHolding(false);
    }, CHECKOUT_HOLD_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [holding]);

  const isBotTurn = view?.isBotTurn === true;
  useEffect(() => {
    if (!isBotTurn || busy || botStalled) return;
    const timer = setTimeout(() => {
      void run('Der Bot-Wurf', () => matchService.playBotDart(matchId), true);
    }, BOT_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isBotTurn, busy, botStalled, stored, matchService, matchId, run]);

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

  const banner = error !== null && (
    <ErrorBanner
      message={botStalled ? `${error} Mit ✕ wird der Bot-Wurf erneut versucht.` : error}
      {...(storageWarning && !botStalled
        ? {}
        : {
            onDismiss: () => {
              setError(null);
              markStorageWarning(false);
              setBotStalled(false);
            },
          })}
    />
  );

  const undo = async () => {
    const ok = await run('Das Zurücknehmen', () => matchService.undo(matchId));
    if (ok) setPending(null);
  };

  if (view.winnerIndex !== null) {
    return (
      <main className="screen">
        {banner}
        <SummaryScreen view={view} disabled={busy} onUndo={() => void undo()} onNewGame={onNewGame} onHome={onHome} />
      </main>
    );
  }

  const inputDisabled = busy || holding || view.isBotTurn;
  const current = view.participants[view.currentPlayer];
  const botName = current?.name ?? '';

  const throwDart = (dart: Dart) => {
    void run(`Der Dart ${dartLabel(dart)}`, () => matchService.throwDart(matchId, dart));
  };

  const sendTotal = async (total: number, counts: DartCounts) => {
    const ok = await run(`Die Summe ${String(total)}`, () =>
      matchService.enterVisitTotal(matchId, total, counts.dartsThrown, counts.dartsAtDouble),
    );
    if (ok) {
      setTotalText('');
      setPending(null);
    }
  };

  const submitTotal = (total: number) => {
    const rest = current?.remaining ?? 0;
    const isCheckout = total === rest;
    const askDouble = view.outMode !== 'single';
    if (view.minCheckoutDarts !== null && (isCheckout || askDouble)) {
      setPending({ total, isCheckout, minDarts: view.minCheckoutDarts, askDouble });
      return;
    }
    void sendTotal(total, { dartsThrown: 3, dartsAtDouble: 0 });
  };


  const summeSwitch = (
    <button
      type="button"
      role="switch"
      aria-checked={totalMode}
      aria-label="Summe"
      className={totalMode ? 'key play__summe key--on' : 'key play__summe'}
      disabled={inputDisabled || view.currentVisit.length > 0}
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
        <div className="play__head">
          <p className="hint">{view.configSummary}</p>
          {summeSwitch}
        </div>
        <div className="play__status">
          <p className="play__info">
            {view.checkout === null ? 'Kein Checkout' : `Vorschlag: ${view.checkout.join(' ')}`}
          </p>
          {view.isBotTurn && !botStalled && <p className="play__info play__info--bot">{botName} wirft …</p>}
          {holding && <p className="play__info play__info--bot">{botName} hat ausgecheckt!</p>}
        </div>
        <Scoreboard view={view} />
      </section>
      <section className="play__pad" aria-label="Eingabe">
        {totalMode ? (
          <>
            {pending === null ? (
              <VisitTotalPad value={totalText} disabled={inputDisabled} onChange={setTotalText} onSubmit={submitTotal} />
            ) : (
              <DartCountPrompt
                total={pending.total}
                isCheckout={pending.isCheckout}
                minDarts={pending.minDarts}
                askDouble={pending.askDouble}
                outMode={view.outMode}
                disabled={inputDisabled}
                onConfirm={(counts) => void sendTotal(pending.total, counts)}
                onCancel={() => {
                  setPending(null);
                }}
              />
            )}
            <div className="play__undo">
              <UndoKey disabled={busy} onUndo={() => void undo()} />
            </div>
          </>
        ) : (
          <DartPad disabled={inputDisabled} onDart={throwDart} undoDisabled={busy} onUndo={() => void undo()} />
        )}
      </section>
    </main>
  );
}
