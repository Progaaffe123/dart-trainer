import { describe, expect, it } from 'vitest';
import { aroundTheClockState, clockHit } from './aroundTheClock';
import { ds } from './testDarts';

const ALL = Array.from({ length: 20 }, (_, i) => `S${String(i + 1)}`).join(' ');

describe('Around the Clock', () => {
  it('beginnt bei der 1', () => {
    expect(aroundTheClockState({ type: 'aroundTheClock', field: 'any' }, [])).toEqual({
      type: 'aroundTheClock',
      target: 1,
      hits: 0,
      dartsThrown: 0,
      currentVisit: [],
      over: false,
    });
  });

  it('rückt nur bei einem Treffer weiter, und immer genau eine Zahl', () => {
    const s = aroundTheClockState({ type: 'aroundTheClock', field: 'any' }, ds('S2 T1 S1 D2'));
    expect(s.target).toBe(3);
    expect(s.hits).toBe(2);
    expect(s.dartsThrown).toBe(4);
  });

  it.each([
    ['double', 'S1 T1 0', 1],
    ['double', 'D1', 2],
    ['triple', 'S1 D1 0', 1],
    ['triple', 'T1', 2],
  ] as const)('Variante %s: nach „%s“ ist %i das Ziel', (field, darts, target) => {
    expect(aroundTheClockState({ type: 'aroundTheClock', field }, ds(darts)).target).toBe(target);
  });

  it('die laufende Aufnahme hat höchstens drei Darts; nach dem dritten bleibt sie bis zum nächsten Wurf sichtbar', () => {
    const config = { type: 'aroundTheClock', field: 'any' } as const;
    expect(aroundTheClockState(config, ds('S1 S2 0')).currentVisit).toEqual(ds('S1 S2 0'));
    expect(aroundTheClockState(config, ds('S1 S2 0 S3')).currentVisit).toEqual(ds('S3'));
  });

  it('endet mit dem Treffer auf die 20', () => {
    const s = aroundTheClockState({ type: 'aroundTheClock', field: 'any' }, ds(`0 ${ALL}`));
    expect(s).toMatchObject({ over: true, target: null, hits: 20, dartsThrown: 21 });
  });

  it.each([
    ['any', 'S7'],
    ['double', 'D7'],
    ['triple', 'T7'],
  ] as const)('clockHit(%s) ist der Dart, der die 7 trifft', (field, label) => {
    expect(clockHit(7, field)).toEqual(ds(label)[0]);
  });
});
