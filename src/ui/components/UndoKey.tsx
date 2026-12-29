interface UndoKeyProps {
  onUndo: () => void;
  /** Nur während eines wartenden Abbruchs gesperrt; sonst ist Rückgängig immer möglich. */
  disabled?: boolean;
}

export function UndoKey({ onUndo, disabled = false }: UndoKeyProps) {
  return (
    <button type="button" className="key key--undo" aria-label="Rückgängig" disabled={disabled} onClick={onUndo}>
      ↶
    </button>
  );
}
