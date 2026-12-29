import { useState } from 'react';
import { createDart, MISS, type Dart, type Multiplier } from '../../core/dart';
import { UndoKey } from './UndoKey';

interface DartPadProps {
  disabled: boolean;
  onDart: (dart: Dart) => void;
  onUndo: () => void;
  undoDisabled?: boolean;
  /** Angebotene Zahlen; ohne Angabe alle. */
  numbers?: readonly number[];
}

/** Ohne Umschalter zählt eine Zahl als Single; Double und Triple gelten nur für den nächsten Dart. */
const TOGGLES: readonly { label: string; value: Multiplier }[] = [
  { label: 'Double', value: 2 },
  { label: 'Triple', value: 3 },
];
const ALL_NUMBERS: readonly number[] = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];

export function DartPad({ disabled, onDart, onUndo, undoDisabled = false, numbers = ALL_NUMBERS }: DartPadProps) {
  const [multiplier, setMultiplier] = useState<Multiplier>(1);

  const throwDart = (dart: Dart) => {
    setMultiplier(1);
    onDart(dart);
  };

  const throwNumber = (n: number) => {
    const dart = createDart(n, multiplier);
    if (!dart.ok) {
      // Unerreichbar: ungültige Felder sind deaktiviert. Programmierfehler, nicht still verschlucken.
      throw new Error(`Ungültiger Dart ${String(n)} x${String(multiplier)}`);
    }
    throwDart(dart.value);
  };

  return (
    <div className="dartpad">
      <div
        className={numbers.length < ALL_NUMBERS.length ? 'dartpad__numbers dartpad__numbers--few' : 'dartpad__numbers'}
        role="group"
        aria-label="Zahlen"
      >
        {numbers.map((n) => (
          <button
            key={n}
            type="button"
            className="key"
            disabled={disabled || !createDart(n, multiplier).ok}
            onClick={() => {
              throwNumber(n);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="dartpad__actions" role="group" aria-label="Sondertasten">
        <button
          type="button"
          className="key"
          disabled={disabled}
          onClick={() => {
            throwDart(MISS);
          }}
        >
          0
        </button>
        {TOGGLES.map((t) => (
          <button
            key={t.label}
            type="button"
            className={`key key--${t.label.toLowerCase()}`}
            aria-pressed={t.value === multiplier}
            disabled={disabled}
            onClick={() => {
              setMultiplier(t.value === multiplier ? 1 : t.value);
            }}
          >
            {t.label}
          </button>
        ))}
        <UndoKey onUndo={onUndo} disabled={undoDisabled} />
      </div>
    </div>
  );
}
