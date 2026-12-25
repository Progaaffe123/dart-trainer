interface UndoKeyProps {
  disabled: boolean;
  onUndo: () => void;
}

export function UndoKey({ disabled, onUndo }: UndoKeyProps) {
  return (
    <button type="button" className="key key--undo" aria-label="Rückgängig" disabled={disabled} onClick={onUndo}>
      ↶
    </button>
  );
}
