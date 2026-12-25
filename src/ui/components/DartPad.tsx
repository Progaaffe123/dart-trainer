import { useState } from 'react';
import { createDart, MISS, type Dart, type Multiplier } from '../../core/dart';

interface DartPadProps {
  disabled: boolean;
  onDart: (dart: Dart) => void;
}

const MULTIPLIERS: { label: 'S' | 'D' | 'T'; value: Multiplier; title: string }[] = [
  { label: 'S', value: 1, title: 'Single' },
  { label: 'D', value: 2, title: 'Double' },
  { label: 'T', value: 3, title: 'Triple' },
];
const NUMBERS: readonly number[] = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];

export function DartPad({ disabled, onDart }: DartPadProps) {
  const [multiplier, setMultiplier] = useState<Multiplier>(1);

  const throwNumber = (n: number) => {
    const dart = createDart(n, multiplier);
    if (!dart.ok) {
      // Unerreichbar: ungültige Felder sind deaktiviert. Programmierfehler, nicht still verschlucken.
      throw new Error(`Ungültiger Dart ${String(n)} x${String(multiplier)}`);
    }
    setMultiplier(1);
    onDart(dart.value);
  };

  return (
    <div className="dartpad">
      <div className="dartpad__numbers" role="group" aria-label="Zahlen">
        {NUMBERS.map((n) => (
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
      <div className="dartpad__multipliers" role="group" aria-label="Multiplikator">
        {MULTIPLIERS.map((m) => (
          <button
            key={m.label}
            type="button"
            className={m.value === multiplier ? 'key key--toggle key--on' : 'key key--toggle'}
            aria-pressed={m.value === multiplier}
            title={m.title}
            disabled={disabled}
            onClick={() => {
              setMultiplier(m.value);
            }}
          >
            {m.label}
          </button>
        ))}
        <button
          type="button"
          className="key key--miss"
          disabled={disabled}
          onClick={() => {
            setMultiplier(1);
            onDart(MISS);
          }}
        >
          Miss
        </button>
      </div>
    </div>
  );
}
