import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TrendChart } from './TrendChart';

const POINTS = [
  { date: '2026-12-01T12:00:00.000Z', value: 40 },
  { date: '2026-12-02T12:00:00.000Z', value: 50 },
  { date: '2026-12-03T12:00:00.000Z', value: 60 },
];
const format = (v: number) => v.toFixed(1);

describe('TrendChart', () => {
  it('zeigt Gesamtwert und Verlauf', () => {
    render(<TrendChart title="3-Dart-Ø" trend={{ overall: 51.2, points: POINTS }} format={format} />);
    expect(screen.getByText('51.2')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3-Dart-Ø der letzten 3 Spiele: zuerst 40.0, zuletzt 60.0' })).toBeInTheDocument();
  });

  it('nennt den höchsten und niedrigsten Wert', () => {
    render(<TrendChart title="3-Dart-Ø" trend={{ overall: 50, points: POINTS }} format={format} />);
    expect(screen.getByText(/Höchster Wert 60.0, niedrigster 40.0/)).toBeInTheDocument();
  });

  it('nennt den angetippten Punkt mit Datum', () => {
    render(<TrendChart title="3-Dart-Ø" trend={{ overall: 50, points: POINTS }} format={format} />);
    const chart = screen.getByRole('img');
    chart.getBoundingClientRect = () => new DOMRect(0, 0, 320, 140);
    fireEvent.pointerDown(chart, { clientX: 5 });
    expect(screen.getByRole('status')).toHaveTextContent('1.12.: 40.0');
    fireEvent.pointerDown(chart, { clientX: 160 });
    expect(screen.getByRole('status')).toHaveTextContent('2.12.: 50.0');
    fireEvent.pointerDown(chart, { clientX: 319 });
    expect(screen.getByRole('status')).toHaveTextContent('3.12.: 60.0');
  });

  it('zeichnet den Gesamtwert auch, wenn alle gezeigten Spiele besser sind', () => {
    const { container } = render(<TrendChart title="3-Dart-Ø" trend={{ overall: 30, points: POINTS }} format={format} />);
    const y = Number(container.querySelector('.trend__mean')?.getAttribute('y1'));
    expect(y).toBeGreaterThan(20);
    expect(y).toBeLessThanOrEqual(140);
    expect(screen.getByText(/niedrigster 40.0/)).toBeInTheDocument();
  });

  it('nennt alle Werte auch ohne Antippen für Screenreader', () => {
    render(<TrendChart title="3-Dart-Ø" trend={{ overall: 50, points: POINTS }} format={format} />);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1.12.: 40.0', '2.12.: 50.0', '3.12.: 60.0']);
  });

  it('braucht für eine Kurve zwei Spiele', () => {
    render(<TrendChart title="3-Dart-Ø" trend={{ overall: 40, points: POINTS.slice(0, 1) }} format={format} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Ab dem zweiten Spiel siehst du hier deinen Verlauf.')).toBeInTheDocument();
  });

  it('zeichnet auch gleiche Werte', () => {
    const same = POINTS.map((p) => ({ ...p, value: 0 }));
    const { container } = render(<TrendChart title="Quote" trend={{ overall: 0, points: same }} format={format} />);
    expect(container.querySelector('polyline')?.getAttribute('points')).not.toContain('NaN');
  });

  it('erklärt fehlende Daten', () => {
    render(<TrendChart title="Quote" trend={{ overall: null, points: [] }} format={format} />);
    expect(screen.getByText('Noch keine Daten.')).toBeInTheDocument();
  });
});
