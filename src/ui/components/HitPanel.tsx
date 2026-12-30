import { useState } from 'react';
import type { BoardField, HitView, ParticipantHits } from '../../app/hitView';
import { Choice } from './Choice';
import { Dartboard } from './Dartboard';

const NOT_POSSIBLE = '–';

function describeField({ name, hits, share }: BoardField): string {
  return hits === 0 ? `${name}: nicht getroffen` : `${name}: ${String(hits)} Treffer (${share})`;
}

function describeUnrecorded(n: number): string {
  return n === 1
    ? '1 Dart aus einer Summeneingabe fehlt hier: Dabei ist nicht bekannt, welches Feld getroffen wurde.'
    : `${String(n)} Darts aus Summeneingaben fehlen hier: Dabei ist nicht bekannt, welche Felder getroffen wurden.`;
}

function HitTable({ view }: { view: HitView }) {
  return (
    <div className="table-wrap">
      <table className="stats-table hits__table" aria-label="Treffer je Zahl">
        <thead>
          <tr>
            {['Zahl', 'Single', 'Double', 'Triple', 'Gesamt', 'Anteil'].map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.single}</td>
              <td>{r.double}</td>
              <td>{r.triple ?? NOT_POSSIBLE}</td>
              <td>{r.total}</td>
              <td>{r.share}</td>
            </tr>
          ))}
          {view.misses.count > 0 && (
            <tr>
              <th scope="row">Daneben</th>
              <td />
              <td />
              <td />
              <td>{view.misses.count}</td>
              <td>{view.misses.share}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Treffer auf der Dartscheibe und als Tabelle; bei mehreren Teilnehmern mit Auswahl. */
export function HitPanel({ participants }: { participants: readonly ParticipantHits[] }) {
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const view = participants[index]?.view;
  if (view === undefined) return null;
  const selected = view.fields.find((f) => f.id === selectedId);

  return (
    <section className="hits stack" aria-label="Treffer">
      <h2>Treffer</h2>
      {participants.length > 1 && (
        <Choice
          legend="Spieler"
          name="hits-player"
          options={participants.map((p, i) => ({ value: i, label: p.name }))}
          value={index}
          onChange={setIndex}
        />
      )}
      {view.darts === 0 ? (
        view.unrecorded === 0 && <p className="hint">Noch keine Darts.</p>
      ) : (
        <>
          <Dartboard fields={view.fields} selectedId={selectedId} onSelect={setSelectedId} />
          <p className="hits__field" role="status">
            {selected === undefined ? 'Tippe auf ein Feld, um die Treffer zu sehen.' : describeField(selected)}
          </p>
          <HitTable view={view} />
          <p className="hint">Anteil an {view.darts === 1 ? '1 Dart' : `allen ${String(view.darts)} Darts`}.</p>
        </>
      )}
      {view.unrecorded > 0 && <p className="hint">{describeUnrecorded(view.unrecorded)}</p>}
      {view.missesAreTargetOnly && view.misses.count > 0 && (
        <p className="hint">
          Bei Cricket und Übungen mit festem Ziel heißt „Daneben“ nur: Ziel verfehlt. Der Dart kann in einem anderen Feld
          stecken.
        </p>
      )}
      {view.singlesAssumed && (
        <p className="hint">Bei Around the Clock mit „Jedes Feld zählt“ zählt jeder Treffer als Single.</p>
      )}
    </section>
  );
}
