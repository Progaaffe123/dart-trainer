import { describe, expect, it } from 'vitest';
import { CRICKET_NUMBERS, cricketState } from './cricket';
import { ds } from './testDarts';

const play = (darts: string, players = 2) => cricketState(players, ds(darts));

/** Schließt alle Zahlen mit sieben Darts (Bull mit BULL + 25 sind zwei). */
const CLOSE_ALL = ['T20 T19 T18', 'T17 T16 T15', 'BULL 25'];

describe('Cricket', () => {
  it('beginnt ohne Treffer und Punkte bei Spieler 1', () => {
    const s = play('');
    expect(CRICKET_NUMBERS).toEqual([20, 19, 18, 17, 16, 15, 25]);
    expect(s).toMatchObject({ type: 'cricket', currentPlayer: 0, currentVisit: [], winner: null, over: false, round: 1 });
    expect(s.players[0]).toEqual({
      marks: { 20: 0, 19: 0, 18: 0, 17: 0, 16: 0, 15: 0, 25: 0 },
      points: 0,
      dartsThrown: 0,
      countedMarks: 0,
      marksPerRound: null,
      lastVisit: [],
    });
  });

  it('zählt Single, Double und Triple als 1, 2 und 3 Treffer', () => {
    const s = play('S20 D19 T18');
    expect(s.players[0]?.marks).toMatchObject({ 20: 1, 19: 2, 18: 3 });
    expect(s.players[0]?.points).toBe(0);
  });

  it('zählt 25 als einen und Bull als zwei Treffer', () => {
    expect(play('25 BULL').players[0]?.marks[25]).toBe(3);
  });

  it('andere Zahlen und Fehlwürfe zählen nicht', () => {
    const s = play('T14 0 S1');
    expect(s.players[0]).toMatchObject({ points: 0, countedMarks: 0, dartsThrown: 3 });
  });

  it('wechselt nach drei Darts reihum und zählt Runden', () => {
    expect(play('0 0 0').currentPlayer).toBe(1);
    expect(play('0 0 0 0 0 0')).toMatchObject({ currentPlayer: 0, round: 2 });
    expect(play('0 0 0 0 0 0', 3)).toMatchObject({ currentPlayer: 2, round: 1 });
  });

  it('überzählige Treffer werden Punkte, auch innerhalb eines Darts', () => {
    const s = play('D20 T20');
    expect(s.players[0]?.marks[20]).toBe(3);
    expect(s.players[0]?.points).toBe(40);
    expect(s.players[0]?.countedMarks).toBe(5);
  });

  it('Punkte gibt es, solange mindestens ein Gegner die Zahl offen hat', () => {
    const s = play('T20 0 0 T20 0 0 0 0 0 S20', 3);
    expect(s.players[0]?.points).toBe(20);
  });

  it('haben alle die Zahl zu, bringt sie nichts mehr', () => {
    const s = play('T20 0 0 T20 0 0 T20');
    expect(s.players[0]).toMatchObject({ points: 0, countedMarks: 3 });
  });

  it('das Bull bringt 25 Punkte je überzähligem Treffer', () => {
    expect(play('BULL BULL BULL').players[0]?.points).toBe(75);
  });

  it('wer alles zu hat und nicht zurückliegt, gewinnt sofort mitten in der Aufnahme', () => {
    const s = play(`${CLOSE_ALL[0] ?? ''} 0 0 0 ${CLOSE_ALL[1] ?? ''} 0 0 0 ${CLOSE_ALL[2] ?? ''}`);
    expect(s).toMatchObject({ winner: 0, over: true, currentPlayer: 0 });
    expect(s.currentVisit).toEqual(ds('BULL 25'));
  });

  it('wer alles zu hat, aber nach Punkten zurückliegt, muss erst aufholen', () => {
    // Spieler 2 schließt die 20 zuerst und macht 60 Punkte.
    const behind = `0 0 0 T20 T20 0 ${CLOSE_ALL[0] ?? ''} 0 0 0 ${CLOSE_ALL[1] ?? ''} 0 0 0 BULL 25`;
    expect(play(behind).winner).toBeNull();
    expect(play(`${behind} BULL`).winner).toBeNull();
    // 50 Punkte reichen nicht, mit weiteren 57 (T19) schon.
    expect(play(`${behind} BULL 0 0 0 T19`).winner).toBe(0);
  });

  it('Gleichstand reicht zum Sieg', () => {
    const tie = 'T20 T20 0 T15 T15 S15 T19 T18 T17 0 0 0 T16 T15 BULL 0 0 0';
    expect(play(tie).players.map((p) => p.points)).toEqual([60, 60]);
    expect(play(tie).winner).toBeNull();
    expect(play(`${tie} 25`).winner).toBe(0);
  });

  it('Treffer pro Aufnahme aus zählenden Treffern', () => {
    expect(play('T20 S19 0').players[0]?.marksPerRound).toBe(4);
  });

  it('merkt sich die letzte Aufnahme jedes Spielers', () => {
    const s = play('T20 S19 0 S1');
    expect(s.players[0]?.lastVisit).toEqual(ds('T20 S19 0'));
    expect(s.players[1]?.lastVisit).toEqual(ds('S1'));
  });
});
