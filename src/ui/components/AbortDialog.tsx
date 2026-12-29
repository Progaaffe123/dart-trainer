import { useEffect, useRef } from 'react';

interface AbortDialogProps {
  onAbort: () => void;
  onKeepPlaying: () => void;
}

/** Rückfrage vor dem Abbrechen; „Weiterspielen“ ist vorausgewählt, damit ein Fehltipp nichts beendet. */
export function AbortDialog({ onAbort, onKeepPlaying }: AbortDialogProps) {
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
        <h2 id="abort-title">Spiel abbrechen?</h2>
        <p id="abort-text" className="hint">
          Das Spiel wird nicht gewertet. Die geworfenen Darts bleiben gespeichert.
        </p>
        <div className="dialog__actions">
          <button type="button" className="btn btn--danger" onClick={onAbort}>
            Spiel beenden
          </button>
          <button ref={keepPlaying} type="button" className="btn btn--primary" onClick={onKeepPlaying}>
            Weiterspielen
          </button>
        </div>
      </div>
    </div>
  );
}
