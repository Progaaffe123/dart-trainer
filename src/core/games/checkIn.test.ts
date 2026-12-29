import { describe, expect, it } from 'vitest';
import { checkInState, type CheckInConfig } from './checkIn';
import { ds } from './testDarts';

const CONFIG: CheckInConfig = { type: 'checkIn', target: 20, attempts: 10 };

describe('Check-in-Training', () => {
  it('beginnt mit dem ersten Versuch', () => {
    expect(checkInState(CONFIG, [])).toEqual({
      type: 'checkIn',
      attempt: 1,
      checkIns: 0,
      firstDartHits: 0,
      dartsThrown: 0,
      currentVisit: [],
      over: false,
    });
  });

  it('ein Treffer beendet den Versuch sofort, sonst nach drei Darts', () => {
    expect(checkInState(CONFIG, ds('0 D20'))).toMatchObject({ attempt: 2, checkIns: 1, currentVisit: ds('0 D20') });
    expect(checkInState(CONFIG, ds('0 S20'))).toMatchObject({ attempt: 1, checkIns: 0 });
    expect(checkInState(CONFIG, ds('0 S20 0'))).toMatchObject({ attempt: 2, checkIns: 0, currentVisit: ds('0 S20 0') });
    expect(checkInState(CONFIG, ds('0 D20 0'))).toMatchObject({ attempt: 2, currentVisit: ds('0') });
  });

  it('zählt Treffer mit dem ersten Dart', () => {
    expect(checkInState(CONFIG, ds('D20 0 D20 D20'))).toMatchObject({ checkIns: 3, firstDartHits: 2 });
  });

  it('nur das gewählte Doppel zählt, auch Bull', () => {
    expect(checkInState(CONFIG, ds('D5 T20 S20')).checkIns).toBe(0);
    expect(checkInState({ ...CONFIG, target: 25 }, ds('25 BULL')).checkIns).toBe(1);
  });

  it('endet nach dem letzten Versuch, auch bei einem Treffer mit dem ersten Dart', () => {
    const ten = ds(Array.from({ length: 10 }, () => 'D20').join(' '));
    expect(checkInState(CONFIG, ten.slice(1))).toMatchObject({ over: false, attempt: 10 });
    expect(checkInState(CONFIG, ten)).toMatchObject({ over: true, attempt: 10, checkIns: 10, dartsThrown: 10 });
  });
});
