const MAX_COUNT = 20;

interface StepperProps {
  label: string;
  /** Zugänglicher Kurzname für die Knöpfe, z. B. "Legs". */
  name: string;
  value: number;
  onChange: (value: number) => void;
}

export function Stepper({ label, name, value, onChange }: StepperProps) {
  return (
    <div className="stepper">
      <span className="stepper__label">{label}</span>
      <button
        type="button"
        className="btn btn--icon"
        aria-label={`${name} verringern`}
        disabled={value <= 1}
        onClick={() => {
          onChange(value - 1);
        }}
      >
        −
      </button>
      <output className="stepper__value" aria-label={label}>
        {value}
      </output>
      <button
        type="button"
        className="btn btn--icon"
        aria-label={`${name} erhöhen`}
        disabled={value >= MAX_COUNT}
        onClick={() => {
          onChange(value + 1);
        }}
      >
        +
      </button>
    </div>
  );
}
