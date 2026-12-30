import { useId } from 'react';

interface ChoiceProps<T extends string | number> {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function Choice<T extends string | number>({ legend, name, options, value, onChange }: ChoiceProps<T>) {
  // Eindeutig je Auswahl: Gleichnamige Gruppen im Dokument würden sich sonst gegenseitig abwählen.
  const group = `${name}-${useId()}`;
  return (
    <fieldset className="choice">
      <legend>{legend}</legend>
      <div className="choice__options">
        {options.map((o) => (
          <label key={o.value} className="chip">
            <input
              type="radio"
              name={group}
              checked={o.value === value}
              onChange={() => {
                onChange(o.value);
              }}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
