import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../app/appError';
import type { EventQueue, QueuedInput, QueueReport } from '../app/inputQueue';
import type { Result } from '../core/result';
import { describeDiscarded, describeFailure, describeLost } from './queueMessages';

/** Pause vor jedem Bot-Dart, damit man sieht, was er nacheinander wirft. */
export const BOT_DELAY_MS = 900;

interface PlayQueueOptions<T> {
  createQueue: (report: QueueReport<T>) => EventQueue<T>;
  /**
   * Eine Eingabe (kein Abbruch) ist gespeichert. Gilt in der Fassung des ersten Renderns, darf also
   * nur stabile Funktionen wie State-Setter benutzen.
   */
  onSaved: (input: QueuedInput<T>, next: T) => void;
  /** Der Abbruch ist gespeichert. */
  onAborted: () => void;
}

export interface PlayQueue<T> {
  submit: (input: QueuedInput<T>) => void;
  /** Reiht den Abbruch ein; bis er gespeichert oder gescheitert ist, gilt `aborting`. */
  abort: (run: () => Promise<Result<T, AppError>>) => void;
  error: string | null;
  setError: (message: string | null) => void;
  /** Schließt die Fehlermeldung samt Speicherwarnung und lässt den Bot wieder werfen. */
  dismissError: () => void;
  /** Speicherfehler bleiben sichtbar, bis wieder erfolgreich gespeichert wurde. */
  storageWarning: boolean;
  /** Hinweis auf verworfene Eingaben; bleibt bis zur nächsten Eingabe oder zum Schließen. */
  notice: string | null;
  dismissNotice: () => void;
  /** Es laufen oder warten Änderungen. */
  busy: boolean;
  /** Nach einem Fehler wirft der Bot erst weiter, wenn die Meldung geschlossen oder etwas eingegeben wurde. */
  botStalled: boolean;
  aborting: boolean;
  aborted: boolean;
  /** Nichts läuft, nichts hängt, nichts ist abgebrochen: Der Bot darf werfen. */
  idle: boolean;
}

/**
 * Eingaben eines Spielbildschirms: Alle Änderungen laufen nacheinander, der Anzeigezustand ändert
 * sich nur nach erfolgreichem Speichern, und keine Eingabe geht still verloren.
 */
export function usePlayQueue<T>({ createQueue, onSaved, onAborted }: PlayQueueOptions<T>): PlayQueue<T> {
  const [error, setError] = useState<string | null>(null);
  const [storageWarning, markStorageWarning] = useState(false);
  /** Laufende und wartende Änderungen. */
  const [queued, setQueued] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [botStalled, setBotStalled] = useState(false);
  const [aborted, setAborted] = useState(false);
  const [aborting, setAborting] = useState(false);

  const [queue] = useState(() =>
    createQueue({
      size: setQueued,
      saved: (input, next) => {
        if (input.kind === 'abort') {
          setAborted(true);
          return;
        }
        onSaved(input, next);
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
    (input: QueuedInput<T>) => {
      if (!storageWarning) setError(null);
      if (input.kind !== 'bot') setNotice(null);
      setBotStalled(false);
      queue.push(input);
    },
    [queue, storageWarning],
  );

  const abort = useCallback(
    (run: () => Promise<Result<T, AppError>>) => {
      setAborting(true);
      submit({ kind: 'abort', name: 'Abbrechen', label: 'Das Abbrechen', run });
    },
    [submit],
  );

  useEffect(() => {
    if (aborted) onAborted();
  }, [aborted, onAborted]);

  const busy = queued > 0;
  return {
    submit,
    abort,
    error,
    setError,
    dismissError: () => {
      setError(null);
      markStorageWarning(false);
      setBotStalled(false);
    },
    storageWarning,
    notice,
    dismissNotice: () => {
      setNotice(null);
    },
    busy,
    botStalled,
    aborting,
    aborted,
    idle: !busy && !botStalled && !aborted,
  };
}

/** Lässt den Bot nach einer Pause werfen, solange `active`; jeder neue Stand (`turn`) startet die Pause neu. */
export function useBotTurn(active: boolean, turn: unknown, throwDart: () => void): void {
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(throwDart, BOT_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [active, turn, throwDart]);
}
