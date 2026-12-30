import type { BoardField } from '../../app/hitView';
import { BOARD_ORDER } from '../../core/dart';

interface DartboardProps {
  fields: readonly BoardField[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Radien in Einheiten der Zeichnung. Double und Triple sind breiter als in echt, damit man sie trifft und sieht. */
const R = { bull: 11, outerBull: 25, tripleIn: 82, tripleOut: 102, doubleIn: 140, doubleOut: 162, numbers: 178 } as const;
const SIZE = 192;
const SLICE = (2 * Math.PI) / BOARD_ORDER.length;
/** So hell ist ein Feld mit wenigen Treffern mindestens, damit es sich von einem leeren abhebt. */
const FAINTEST = 0.22;

function point(radius: number, angle: number): string {
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
}

/** Ringstück der Zahl an Position `index`, von oben im Uhrzeigersinn. */
function ringSlice(index: number, inner: number, outer: number): string {
  const from = (index - 0.5) * SLICE;
  const to = (index + 0.5) * SLICE;
  const [o, i] = [String(outer), String(inner)];
  return `M${point(outer, from)}A${o} ${o} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${i} ${i} 0 0 0 ${point(inner, from)}Z`;
}

function ring(inner: number, outer: number): string {
  const circle = (r: number) => `M0 ${String(-r)}A${String(r)} ${String(r)} 0 1 1 0 ${String(r)}A${String(r)} ${String(r)} 0 1 1 0 ${String(-r)}Z`;
  return inner === 0 ? circle(outer) : circle(outer) + circle(inner);
}

function outline({ number, multiplier }: BoardField): string {
  const index = BOARD_ORDER.indexOf(number);
  if (index < 0) return multiplier === 2 ? ring(0, R.bull) : ring(R.bull, R.outerBull);
  switch (multiplier) {
    case 1:
      return ringSlice(index, R.outerBull, R.tripleIn) + ringSlice(index, R.tripleOut, R.doubleIn);
    case 2:
      return ringSlice(index, R.doubleIn, R.doubleOut);
    case 3:
      return ringSlice(index, R.tripleIn, R.tripleOut);
  }
}

function heat(level: number): number {
  return level === 0 ? 0 : FAINTEST + (1 - FAINTEST) * level;
}

/** Dartscheibe, auf der häufig getroffene Felder heller sind. Dieselben Zahlen stehen als Tabelle im HitPanel. */
export function Dartboard({ fields, selectedId, onSelect }: DartboardProps) {
  const selected = fields.find((f) => f.id === selectedId);
  const box = `${String(-SIZE)} ${String(-SIZE)} ${String(2 * SIZE)} ${String(2 * SIZE)}`;
  return (
    <svg className="board" viewBox={box} role="img" aria-label="Dartscheibe: Je heller ein Feld, desto öfter getroffen">
      {fields.map((field) => {
        const d = outline(field);
        return (
          <g
            key={field.id}
            data-field={field.id}
            onClick={() => {
              onSelect(field.id);
            }}
          >
            <path className="board__field" fillRule="evenodd" d={d} />
            <path className="board__heat" fillRule="evenodd" d={d} fillOpacity={heat(field.level)} />
          </g>
        );
      })}
      {selected !== undefined && <path className="board__selected" d={outline(selected)} />}
      {BOARD_ORDER.map((n, i) => (
        <text
          key={n}
          className="board__number"
          x={R.numbers * Math.sin(i * SLICE)}
          y={-R.numbers * Math.cos(i * SLICE)}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {n}
        </text>
      ))}
    </svg>
  );
}
