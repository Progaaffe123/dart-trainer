interface UndoKeyProps {
  onUndo: () => void;
}

export function UndoKey({ onUndo }: UndoKeyProps) {
  return (
    <button type="button" className="key key--undo" aria-label="Rückgängig" onClick={onUndo}>
      ↶
    </button>
  );
}
