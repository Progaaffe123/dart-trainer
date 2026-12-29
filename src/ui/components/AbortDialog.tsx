import { useEffect, useRef } from 'react';

interface AbortDialogProps {
  /** Was abgebrochen wird. */
  what?: 'Spiel' | 'Training';
  onAbort: () => void;
  onKeepPlaying: () => void;
}

/** Rückfrage vor dem Abbrechen; „Weiterspielen“ ist vorausgewählt, damit ein Fehltipp nichts beendet. */
export function AbortDialog({ what = 'Spiel', onAbort, onKeepPlaying }: AbortDialogProps) {
  const keepPlaying = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keepPlaying.current?.focus();
  }, []);

  return (
    <div className="dialog-backdrop">
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="abort-title"
        aria-describedby="abort-text"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onKeepPlaying();
        }}
      >
        <h2 id="abort-title">{what} abbrechen?</h2>
        <p id="abort-text" className="hint">
          Das {what} wird nicht gewertet. Die geworfenen Darts bleiben gespeichert.
        </p>
        <div className="dialog__actions">
          <button type="button" className="btn btn--danger" onClick={onAbort}>
            {what} beenden
          </button>
          <button ref={keepPlaying} type="button" className="btn btn--primary" onClick={onKeepPlaying}>
            Weiterspielen
          </button>
        </div>
      </div>
    </div>
  );
}
