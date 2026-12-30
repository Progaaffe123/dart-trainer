import { useState, type PointerEvent } from 'react';
import type { Trend } from '../../app/statsService';

interface TrendChartProps {
  title: string;
  trend: Trend;
  format: (value: number) => string;
}

const WIDTH = 320;
const HEIGHT = 140;
const PAD = { left: 10, right: 10, top: 20, bottom: 12 } as const;

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
}

/** Ein Wert je Spiel als Linie, darüber der Gesamtwert. Antippen nennt Datum und Wert. */
export function TrendChart({ title, trend: { overall, points }, format }: TrendChartProps) {
  const [chosen, setChosen] = useState<number | null>(null);
  const last = points.length - 1;
  const values = points.map((p) => p.value);
  // Der Gesamtwert gehört mit in die Skala: Sonst fehlt seine Linie gerade dann, wenn alle Spiele besser waren.
  const scale = overall === null ? values : [...values, overall];
  const min = Math.min(...scale);
  const span = Math.max(...scale) - min;
  const x = (i: number) => PAD.left + (i / last) * (WIDTH - PAD.left - PAD.right);
  // Gleiche Werte liegen als Linie in der Mitte.
  const y = (value: number) =>
    PAD.top + (span === 0 ? 0.5 : 1 - (value - min) / span) * (HEIGHT - PAD.top - PAD.bottom);

  const choose = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * WIDTH;
    const nearest = Math.round(((position - PAD.left) / (WIDTH - PAD.left - PAD.right)) * last);
    setChosen(Math.min(last, Math.max(0, nearest)));
  };

  const first = points[0];
  const newest = points[last];
  const shownIndex = chosen ?? last;
  const shown = points[shownIndex];

  return (
    <section className="trend" aria-label={title}>
      <h2>{title}</h2>
      {overall === null ? (
        <p className="hint">Noch keine Daten.</p>
      ) : (
        <p className="trend__overall">
          <strong>{format(overall)}</strong> <span className="hint">über alle Spiele</span>
        </p>
      )}
      {points.length === 1 && <p className="hint">Ab dem zweiten Spiel siehst du hier deinen Verlauf.</p>}
      {first !== undefined && newest !== undefined && shown !== undefined && last > 0 && (
        <>
          <svg
            className="trend__chart"
            viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
            role="img"
            aria-label={`${title} der letzten ${String(points.length)} Spiele: zuerst ${format(first.value)}, zuletzt ${format(newest.value)}`}
            onPointerDown={choose}
            onPointerMove={choose}
          >
            {overall !== null && (
              <line className="trend__mean" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(overall)} y2={y(overall)} />
            )}
            <line className="trend__cursor" x1={x(shownIndex)} x2={x(shownIndex)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
            <polyline className="trend__line" points={points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} />
            <circle className="trend__dot" cx={x(shownIndex)} cy={y(shown.value)} r={5} />
          </svg>
          <ul className="sr-only">
            {points.map((p, i) => (
              <li key={i}>
                {shortDate(p.date)}: {format(p.value)}
              </li>
            ))}
          </ul>
          <p className="hits__field" role="status">
            {shortDate(shown.date)}: {format(shown.value)}
          </p>
          <p className="hint">
            Höchster Wert {format(Math.max(...values))}, niedrigster {format(Math.min(...values))}. Die letzten {points.length} Spiele, links das älteste. Gestrichelt: dein Gesamtwert.
          </p>
        </>
      )}
    </section>
  );
}
