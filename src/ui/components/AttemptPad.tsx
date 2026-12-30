import { UndoKey } from './UndoKey';

interface AttemptPadProps {
  disabled: boolean;
  onAttempt: (hit: boolean) => void;
  onUndo: () => void;
  undoDisabled: boolean;
}

/** Übungen mit festem Ziel: getroffen oder nicht, ohne das Feld suchen zu müssen. */
export function AttemptPad({ disabled, onAttempt, onUndo, undoDisabled }: AttemptPadProps) {
  return (
    <div className="attemptpad">
      <button
        type="button"
        className="key key--ok attemptpad__hit"
        disabled={disabled}
        onClick={() => {
          onAttempt(true);
        }}
      >
        Getroffen
      </button>
      <button
        type="button"
        className="key"
        disabled={disabled}
        onClick={() => {
          onAttempt(false);
        }}
      >
        Daneben
      </button>
      <UndoKey onUndo={onUndo} disabled={undoDisabled} />
    </div>
  );
}
