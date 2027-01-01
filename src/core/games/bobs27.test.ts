import { describe, expect, it } from 'vitest';
import { bobs27State } from './bobs27';
import { ds } from './testDarts';

/** Je Doppel drei Treffer, D1 bis D20 und Bull. */
const PERFECT = [...Array.from({ length: 20 }, (_, i) => `D${String(i + 1)}`), 'BULL']
  .flatMap((label) => [label, label, label])
  .join(' ');

describe("Bob's 27", () => {
  it('beginnt mit 27 Punkten auf D1', () => {
    expect(bobs27State([])).toEqual({
      type: 'bobs27',
      points: 27,
      target: 1,
      position: 1,
      hits: 0,
      dartsThrown: 0,
      perDouble: [],
      currentVisit: [],
      eliminated: false,
      over: false,
    });
  });

  it('jeder Treffer bringt sofort den Wert des Doppels', () => {
    expect(bobs27State(ds('D1 0 D1'))).toMatchObject({ points: 31, target: 2, position: 2, hits: 2 });
    expect(bobs27State(ds('0 0 0 D2'))).toMatchObject({ points: 29, target: 2 });
  });

  it('drei Fehlwürfe kosten den Wert einmal, aber erst nach dem dritten Dart', () => {
    expect(bobs27State(ds('0 0'))).toMatchObject({ points: 27, target: 1 });
    expect(bobs27State(ds('0 0 0'))).toMatchObject({ points: 25, target: 2 });
  });

  it('nur das Doppel des Ziels ist ein Treffer', () => {
    expect(bobs27State(ds('S1 T1 D2'))).toMatchObject({ points: 25, hits: 0 });
  });

  it('unter null ist sofort Schluss', () => {
    // 27 - 2 - 4 - 6 - 8 = 7, dann D5: -3
    const five = ds(Array.from({ length: 15 }, () => '0').join(' '));
    expect(bobs27State(five.slice(1))).toMatchObject({ points: 7, target: 5, over: false });
    expect(bobs27State(five)).toMatchObject({ points: -3, target: null, position: 5, eliminated: true, over: true });
  });

  it('endet nach Bull; mehr als 1437 Punkte gibt es nicht', () => {
    const all = ds(PERFECT);
    expect(bobs27State(all.slice(0, -1))).toMatchObject({ target: 25, position: 21, over: false });
    expect(bobs27State(all)).toMatchObject({
      points: 1437,
      target: null,
      position: 21,
      hits: 63,
      eliminated: false,
      over: true,
    });
  });

  it('bei Bull zählt nur die Mitte und bringt oder kostet 50', () => {
    const before = ds(PERFECT).slice(0, 60);
    expect(bobs27State([...before, ...ds('25 25 25')]).points).toBe(1237);
    expect(bobs27State([...before, ...ds('25 25 BULL')]).points).toBe(1337);
  });

  it('nennt Treffer und Darts je geworfenem Doppel und die laufende Aufnahme', () => {
    expect(bobs27State(ds('D1 0 0 0 D2'))).toMatchObject({
      perDouble: [
        { number: 1, hits: 1, darts: 3 },
        { number: 2, hits: 1, darts: 2 },
      ],
      currentVisit: ds('0 D2'),
      dartsThrown: 5,
    });
  });
});
