import { createDart, MISS, type Dart, type Multiplier } from '../dart';

/** Kurzschreibweise für Tests: S20, D16, T19, 25, BULL, 0. */
export function d(label: string): Dart {
  if (label === '0') return MISS;
  const multipliers: Readonly<Record<string, Multiplier>> = { S: 1, D: 2, T: 3 };
  const [number, multiplier]: [number, Multiplier] =
    label === 'BULL' ? [25, 2] : label === '25' ? [25, 1] : [Number(label.slice(1)), multipliers[label.charAt(0)] ?? 1];
  const dart = createDart(number, multiplier);
  if (!dart.ok) throw new Error(`Testaufbau: ungültiger Dart ${label}`);
  return dart.value;
}

export function ds(labels: string): Dart[] {
  return labels.split(' ').filter((l) => l !== '').map(d);
}
