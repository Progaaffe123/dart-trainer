import { describe, expect, it } from 'vitest';
import { ladderState, type LadderConfig } from './ladder';
import { ds } from './testDarts';

const CONFIG: LadderConfig = { type: 'ladder', rounds: 5 };
const NINE_MISSES = '0 0 0 0 0 0 0 0 0';
const CHECK_121 = 'T20 T11 D14';

describe('121er-Leiter', () => {
  it('beginnt bei 121 im ersten Versuch', () => {
    expect(ladderState(CONFIG, [])).toEqual({
      type: 'ladder',
      target: 121,
      remaining: 121,
      round: 1,
      visit: 1,
      dartsInVisit: 0,
      checkouts: 0,
      roundsPlayed: 0,
      best: null,
      dartsThrown: 0,
      currentVisit: [],
      visits: [],
      visitEnd: null,
      over: false,
    });
  });

  it('zieht jeden Dart vom Rest ab', () => {
    expect(ladderState(CONFIG, ds('T20 S11'))).toMatchObject({ remaining: 50, visit: 1, dartsInVisit: 2 });
    expect(ladderState(CONFIG, ds('T20 S11 S10'))).toMatchObject({ remaining: 40, visit: 2, dartsInVisit: 0 });
  });

  it('gecheckt: Der nächste Versuch ist einen Punkt höher', () => {
    expect(ladderState(CONFIG, ds(CHECK_121))).toMatchObject({
      target: 122,
      remaining: 122,
      round: 2,
      visit: 1,
      checkouts: 1,
      roundsPlayed: 1,
      best: 121,
      currentVisit: ds(CHECK_121),
    });
  });

  it('ein Checkout beendet den Versuch auch mitten in der Aufnahme', () => {
    const state = ladderState(CONFIG, ds('T20 S11 S10 D20 T20'));
    expect(state).toMatchObject({ target: 122, remaining: 62, round: 2, dartsInVisit: 1, currentVisit: ds('T20') });
  });

  it('neun Darts ohne Checkout: einen Punkt tiefer', () => {
    const state = ladderState(CONFIG, ds(`${CHECK_121} ${NINE_MISSES}`));
    expect(state).toMatchObject({ target: 121, round: 3, checkouts: 1, roundsPlayed: 2, best: 121 });
  });

  it('nie unter 121', () => {
    expect(ladderState(CONFIG, ds(NINE_MISSES))).toMatchObject({ target: 121, round: 2, best: null });
  });

  it('erst der neunte Dart beendet den Versuch', () => {
    expect(ladderState(CONFIG, ds(NINE_MISSES).slice(1))).toMatchObject({ round: 1, visit: 3, dartsInVisit: 2 });
  });

  it.each([
    ['unter null', 'T20'],
    ['Rest 1', 'S19'],
    ['null ohne Doppel', 'S20'],
  ])('überworfen (%s): Aufnahme vorbei, Rest wie an ihrem Anfang', (_, last) => {
    // Nach der ersten Aufnahme bleiben 40; der zweite Dart der zweiten Aufnahme überwirft.
    const state = ladderState(CONFIG, ds(`T20 S1 S20 S20 ${last}`));
    expect(state).toMatchObject({ remaining: 40, visit: 3, dartsInVisit: 0, checkouts: 0 });
  });

  it('Rest 2 ist nicht überworfen und lässt sich mit D1 checken', () => {
    // 121 - 81 = 40, dann S20 S18.
    const two = 'T20 S1 S20 S20 S18';
    expect(ladderState(CONFIG, ds(two))).toMatchObject({ remaining: 2, visit: 2, dartsInVisit: 2, visitEnd: null });
    expect(ladderState(CONFIG, ds(`${two} D1`))).toMatchObject({ checkouts: 1, best: 121 });
  });

  it('sagt bis zum nächsten Dart, ob die Aufnahme mit Bust oder Checkout endete', () => {
    expect(ladderState(CONFIG, ds('T20 S1 S20')).visitEnd).toBeNull();
    expect(ladderState(CONFIG, ds('T20 S1 S20 T20')).visitEnd).toBe('bust');
    expect(ladderState(CONFIG, ds('T20 S1 S20 T20 S1')).visitEnd).toBeNull();
    expect(ladderState(CONFIG, ds('T20 S1 S20 D20')).visitEnd).toBe('checkout');
  });

  it('auch die letzte Aufnahme kann überworfen werden und beendet dann den Versuch', () => {
    // Rest 40 nach der ersten Aufnahme, zweite daneben, dritte mit dem ersten Dart überworfen.
    expect(ladderState(CONFIG, ds('T20 S1 S20 0 0 0 T20'))).toMatchObject({ round: 2, target: 121, remaining: 121 });
  });

  it('Bull ist ein gültiges Doppel, die 25 nicht', () => {
    expect(ladderState(CONFIG, ds('T20 S11 BULL'))).toMatchObject({ checkouts: 1, best: 121 });
    expect(ladderState(CONFIG, ds('T20 S11 25'))).toMatchObject({ checkouts: 0, remaining: 25 });
  });

  it('merkt sich das höchste Finish, auch wenn es danach wieder runter geht', () => {
    const state = ladderState(CONFIG, ds(`${CHECK_121} T20 T10 D16 ${NINE_MISSES}`));
    expect(state).toMatchObject({ target: 122, best: 122, checkouts: 2 });
  });

  it('kennt jede begonnene Aufnahme mit ihrem Rest', () => {
    expect(ladderState(CONFIG, ds('T20 S1 S20 S20')).visits).toEqual([
      { remainingBefore: 121, darts: ds('T20 S1 S20') },
      { remainingBefore: 40, darts: ds('S20') },
    ]);
  });

  it('endet nach dem letzten Versuch; der bleibt stehen', () => {
    const all = ds(Array.from({ length: 5 }, () => NINE_MISSES).join(' '));
    expect(ladderState(CONFIG, all.slice(1))).toMatchObject({ over: false, round: 5 });
    expect(ladderState(CONFIG, all)).toMatchObject({ over: true, round: 5, roundsPlayed: 5, best: null, dartsThrown: 45 });
    expect(ladderState({ ...CONFIG, rounds: 10 }, all).over).toBe(false);
  });
});
