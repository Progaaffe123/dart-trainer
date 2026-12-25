import { useState } from 'react';
import type { OutMode } from '../../core/x01/match';

export const MAX_VISIT_TOTAL = 180;
const MAX_DIGITS = 3;

/** `null`, wenn der Text keine gültige Aufnahmesumme (0–180) ist. */
export function parseVisitTotal(text: string): number | null {
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n <= MAX_VISIT_TOTAL ? n : null;
}

interface VisitTotalPadProps {
  value: string;
  disabled: boolean;
  /** OK wartet, solange die vorige Eingabe gespeichert wird; Ziffern bleiben tippbar. */
  submitDisabled: boolean;
  onChange: (value: string) => void;
  onSubmit: (total: number) => void;
}

export function VisitTotalPad({ value, disabled, submitDisabled, onChange, onSubmit }: VisitTotalPadProps) {
  const total = parseVisitTotal(value);
  const tooHigh = /^\d+$/.test(value) && Number(value) > MAX_VISIT_TOTAL;
  const append = (digit: string) => {
    if (value.length >= MAX_DIGITS) return;
    onChange(value === '0' ? digit : value + digit);
  };

  return (
    <div className="totalpad">
      <output className="totalpad__display" aria-label="Eingegebene Summe">
        {value === '' ? '—' : value}
      </output>
      {tooHigh && (
        <p className="totalpad__error" role="alert">
          Eine Aufnahme hat höchstens {MAX_VISIT_TOTAL} Punkte.
        </p>
      )}
      <div className="totalpad__keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            className="key"
            disabled={disabled}
            onClick={() => {
              append(d);
            }}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className="key"
          disabled={disabled || value === ''}
          aria-label="Löschen"
          onClick={() => {
            onChange(value.slice(0, -1));
          }}
        >
          ⌫
        </button>
        <button
          type="button"
          className="key"
          disabled={disabled}
          onClick={() => {
            append('0');
          }}
        >
          0
        </button>
        <button
          type="button"
          className="key key--ok"
          disabled={disabled || submitDisabled || total === null}
          onClick={() => {
            if (total !== null) onSubmit(total);
          }}
        >
          OK
        </button>
      </div>
    </div>
  );
}

export interface DartCounts {
  dartsThrown: 1 | 2 | 3;
  dartsAtDouble: 0 | 1 | 2 | 3;
}

interface DartCountPromptProps {
  total: number;
  /** `true`, wenn die Summe den Rest genau abräumt (Checkout). */
  isCheckout: boolean;
  /** Kleinste Dartzahl, mit der ein Checkout möglich ist. */
  minDarts: 1 | 2 | 3;
  /** Fragt nach Darts aufs Doppel (nicht bei Single-Out). */
  askDouble: boolean;
  outMode: OutMode;
  disabled: boolean;
  onConfirm: (counts: DartCounts) => void;
  onCancel: () => void;
}

type Three = 1 | 2 | 3;
type Zero = 0 | 1 | 2 | 3;
const ONE_TO_THREE: readonly Three[] = [1, 2, 3];
const ZERO_TO_THREE: readonly Zero[] = [0, 1, 2, 3];

/** Fragt Dart-Anzahlen ab, wenn sie für die Statistik (Checkout-Quote) nötig sind. */
export function DartCountPrompt({
  total,
  isCheckout,
  minDarts,
  askDouble,
  outMode,
  disabled,
  onConfirm,
  onCancel,
}: DartCountPromptProps) {
  const [thrown, setThrown] = useState<Three>(3);
  const [atDouble, setAtDouble] = useState<Zero>(isCheckout ? 1 : 0);

  const thrownCount: Three = isCheckout ? thrown : 3;
  const thrownOptions = ONE_TO_THREE.filter((n) => n >= minDarts);
  const doubleOptions = isCheckout ? ONE_TO_THREE.filter((n) => n <= thrownCount) : ZERO_TO_THREE;
  const doubleValue: Zero = !askDouble
    ? 0
    : (Math.min(Math.max(atDouble, isCheckout ? 1 : 0), isCheckout ? thrownCount : 3) as Zero);
  const doubleLegend = outMode === 'master' ? 'Darts aufs Doppel/Triple' : 'Darts aufs Doppel';

  return (
    <form
      className="countprompt"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm({ dartsThrown: thrownCount, dartsAtDouble: doubleValue });
      }}
    >
      <p className="countprompt__title">
        {isCheckout ? `Checkout mit ${String(total)}` : `Aufnahme mit ${String(total)}`}
      </p>
      {isCheckout && (
        <fieldset className="choice">
          <legend>Darts gesamt</legend>
          <div className="choice__options">
            {thrownOptions.map((n) => (
              <label key={n} className="chip">
                <input
                  type="radio"
                  name="darts-gesamt"
                  checked={thrown === n}
                  disabled={disabled}
                  onChange={() => {
                    setThrown(n);
                  }}
                />
                <span>{n}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {askDouble && (
        <fieldset className="choice">
          <legend>{doubleLegend}</legend>
          <div className="choice__options">
            {doubleOptions.map((n) => (
              <label key={n} className="chip">
                <input
                  type="radio"
                  name="darts-doppel"
                  checked={doubleValue === n}
                  disabled={disabled}
                  onChange={() => {
                    setAtDouble(n);
                  }}
                />
                <span>{n}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="row">
        <button type="button" className="btn" disabled={disabled} onClick={onCancel}>
          Abbrechen
        </button>
        <button type="submit" className="btn btn--primary" disabled={disabled}>
          Bestätigen
        </button>
      </div>
    </form>
  );
}
