import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart, type Multiplier } from '../dart';
import { err, type Result } from '../result';
import { validateConfig, type X01Config } from './config';
import { addEvent, computeState, newMatch, replayMatch, undo, type X01Event, type X01Match } from './match';

const base: X01Config = {
  startScore: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};

function d(label: string): Dart {
  if (label === 'MISS') {
    return MISS;
  }
  if (label === 'BULL') {
    return unwrap(createDart(25, 2));
  }
  const m = { S: 1, D: 2, T: 3 }[label.charAt(0)] as Multiplier;
  return unwrap(createDart(Number(label.slice(1)), m));
}

function unwrap<T, E>(r: Result<T, E>): T {
  if (!r.ok) {
    throw new Error(`unexpected error ${JSON.stringify(r.error)}`);
  }
  return r.value;
}

function start(config: X01Config = base, players = 2): X01Match {
  return unwrap(newMatch(config, players));
}

function throwDarts(m: X01Match, ...labels: string[]): X01Match {
  return labels.reduce((acc, l) => unwrap(addEvent(acc, { type: 'dart', dart: d(l) })), m);
}

/** Hilfsfunktion: derzeitiger Spieler muss `who` sein, wirft die Darts. */
function throwDartsBy(m: X01Match, who: number, ...labels: string[]): X01Match {
  expect(computeState(m).currentPlayer).toBe(who);
  return throwDarts(m, ...labels);
}

/** Bringt `who` per Aufnahmen auf `target`; alle anderen werfen Misses. */
function bringPlayerTo(m: X01Match, who: number, target: number): X01Match {
  let cur = m;
  for (let guard = 0; guard < 500; guard++) {
    const s = computeState(cur);
    const rem = s.remaining[who] ?? 0;
    if (rem === target && s.currentPlayer === who && s.currentVisitDarts.length === 0) {
      return cur;
    }
    if (s.currentPlayer !== who) {
      cur = throwDarts(cur, 'MISS', 'MISS', 'MISS');
      continue;
    }
    const diff = rem - target;
    const label = diff >= 60 ? 'T20' : diff % 3 === 0 ? `T${String(diff / 3)}` : `S${String(Math.min(diff, 20))}`;
    cur = throwDarts(cur, label, 'MISS', 'MISS');
  }
  throw new Error('Testhilfe konvergiert nicht');
}

function bringToRemaining(m: X01Match, target: number): X01Match {
  return bringPlayerTo(m, 0, target);
}

describe('validateConfig / newMatch', () => {
  it('akzeptiert eine gültige Konfiguration', () => {
    expect(validateConfig(base)).toEqual({ ok: true, value: base });
  });

  it('lehnt 0 Legs ab', () => {
    expect(validateConfig({ ...base, legsToWinSet: 0 })).toEqual(err({ code: 'INVALID_LEGS' }));
    expect(newMatch({ ...base, legsToWinSet: 0 }, 2)).toEqual(err({ code: 'INVALID_LEGS' }));
  });

  it('lehnt nicht ganzzahlige Legs ab', () => {
    expect(validateConfig({ ...base, legsToWinSet: 1.5 })).toEqual(err({ code: 'INVALID_LEGS' }));
  });

  it('lehnt ungültige Sets ab', () => {
    expect(validateConfig({ ...base, setsToWinMatch: 0 })).toEqual(err({ code: 'INVALID_SETS' }));
    expect(validateConfig({ ...base, setsToWinMatch: 2.2 })).toEqual(err({ code: 'INVALID_SETS' }));
  });

  it('lehnt eine ungültige Startpunktzahl zur Laufzeit ab', () => {
    const bad = { ...base, startScore: 401 } as unknown as X01Config;
    expect(validateConfig(bad)).toEqual(err({ code: 'INVALID_START_SCORE' }));
  });

  it('lehnt 0 und 5 Spieler ab', () => {
    expect(newMatch(base, 5)).toEqual(err({ code: 'INVALID_PLAYER_COUNT' }));
    expect(newMatch(base, 0)).toEqual(err({ code: 'INVALID_PLAYER_COUNT' }));
    expect(newMatch(base, 2.5)).toEqual(err({ code: 'INVALID_PLAYER_COUNT' }));
  });

  it('startet mit Startpunktzahl für alle und Spieler 0', () => {
    const s = computeState(start());
    expect(s.remaining).toEqual([501, 501]);
    expect(s.currentPlayer).toBe(0);
    expect(s.winner).toBeNull();
    expect(s.hasDoubledIn).toEqual([true, true]);
  });
});

describe('Aufnahmen', () => {
  it('T20,T20,T20 ergibt 321 und Spielerwechsel', () => {
    const s = computeState(throwDarts(start(), 'T20', 'T20', 'T20'));
    expect(s.remaining[0]).toBe(321);
    expect(s.currentPlayer).toBe(1);
    expect(s.currentVisitDarts).toEqual([]);
    expect(s.visits).toHaveLength(1);
    expect(s.visits[0]).toMatchObject({
      playerIndex: 0,
      total: 180,
      scored: 180,
      bust: false,
      checkout: false,
      dartsThrown: 3,
      dartsAtDouble: 0,
      remainingBefore: 501,
      leg: 0,
      set: 0,
    });
  });

  it('laufende Aufnahme steht noch nicht in visits', () => {
    const s = computeState(throwDarts(start(), 'T20'));
    expect(s.visits).toHaveLength(0);
    expect(s.currentVisitDarts).toEqual([d('T20')]);
    expect(s.remaining[0]).toBe(441);
    expect(s.currentPlayer).toBe(0);
  });

  it('4 Spieler rotieren 0,1,2,3,0', () => {
    let m = start(base, 4);
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      seen.push(computeState(m).currentPlayer);
      m = throwDarts(m, 'S1', 'S1', 'S1');
    }
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });
});

describe('Bust', () => {
  it('Überwerfen bei Rest 32 mit T20 setzt zurück und beendet die Aufnahme', () => {
    const m = throwDarts(bringToRemaining(start(), 32), 'T20');
    const s = computeState(m);
    expect(s.remaining[0]).toBe(32);
    expect(s.currentPlayer).toBe(1);
    const v = s.visits.at(-1);
    expect(v).toMatchObject({ bust: true, scored: 0, total: 60, dartsThrown: 1, checkout: false });
  });

  it('Bust nimmt vorherige Darts der Aufnahme zurück', () => {
    const m = throwDarts(bringToRemaining(start(), 40), 'S5', 'T20');
    const s = computeState(m);
    expect(s.remaining[0]).toBe(40);
    expect(s.visits.at(-1)).toMatchObject({ bust: true, scored: 0, remainingBefore: 40, dartsThrown: 2 });
  });

  it('Rest 1 bei double-out ist Bust', () => {
    const m = throwDarts(bringToRemaining(start(), 21), 'S20');
    const s = computeState(m);
    expect(s.remaining[0]).toBe(21);
    expect(s.visits.at(-1)?.bust).toBe(true);
  });

  it('Rest 1 bei master-out ist Bust', () => {
    const m = throwDarts(bringToRemaining(start({ ...base, outMode: 'master' }), 21), 'S20');
    expect(computeState(m).visits.at(-1)?.bust).toBe(true);
  });

  it('Rest 0 mit Single bei double-out ist Bust', () => {
    const m = throwDarts(bringToRemaining(start(), 20), 'S20');
    const s = computeState(m);
    expect(s.remaining[0]).toBe(20);
    expect(s.winner).toBeNull();
    expect(s.visits.at(-1)?.bust).toBe(true);
  });

  it('double-out Rest 60: T20 ist Bust', () => {
    const m = throwDarts(bringToRemaining(start(), 60), 'T20');
    const s = computeState(m);
    expect(s.winner).toBeNull();
    expect(s.visits.at(-1)?.bust).toBe(true);
  });
});

describe('Checkout', () => {
  it('D20 bei Rest 40 gewinnt', () => {
    const m = throwDarts(bringToRemaining(start(), 40), 'D20');
    const s = computeState(m);
    expect(s.winner).toBe(0);
    expect(s.visits.at(-1)).toMatchObject({ checkout: true, bust: false, scored: 40, dartsThrown: 1 });
  });

  it('Bull zählt als Doppel für das Finish', () => {
    const m = throwDarts(bringToRemaining(start(), 50), 'BULL');
    expect(computeState(m).winner).toBe(0);
  });

  it('single-out: Rest 1 ist gültig, S2 bei Rest 2 gewinnt', () => {
    const cfg: X01Config = { ...base, outMode: 'single' };
    const afterOne = throwDarts(bringToRemaining(start(cfg), 2), 'S1');
    const s1 = computeState(afterOne);
    expect(s1.remaining[0]).toBe(1);
    expect(s1.currentVisitDarts).toHaveLength(1);
    expect(s1.visits.at(-1)?.bust).toBe(false);
    const m = throwDarts(bringToRemaining(start(cfg), 2), 'S2');
    expect(computeState(m).winner).toBe(0);
  });

  it('master-out Rest 60: T20 gewinnt', () => {
    const m = throwDarts(bringToRemaining(start({ ...base, outMode: 'master' }), 60), 'T20');
    expect(computeState(m).winner).toBe(0);
  });

  it('master-out Rest 20: S20 ist Bust', () => {
    const m = throwDarts(bringToRemaining(start({ ...base, outMode: 'master' }), 20), 'S20');
    expect(computeState(m).visits.at(-1)?.bust).toBe(true);
  });

  it('Checkout im 2. Dart beendet die Aufnahme', () => {
    const m = throwDarts(bringToRemaining(start(), 60), 'S20', 'D20');
    const s = computeState(m);
    expect(s.winner).toBe(0);
    expect(s.visits.at(-1)).toMatchObject({ dartsThrown: 2, total: 60, scored: 60, checkout: true });
  });
});

describe('dartsAtDouble', () => {
  it('zählt Darts bei Rest auf ein Doppel (double-out)', () => {
    // Rest 40: S20 (am Doppel, trifft keins) -> Rest 20, D10 (am Doppel) gewinnt
    const m = throwDarts(bringToRemaining(start(), 40), 'S20', 'D10');
    expect(computeState(m).visits.at(-1)?.dartsAtDouble).toBe(2);
  });

  it('zählt nicht bei ungültigem Rest (Rest 41) ', () => {
    const m = throwDarts(bringToRemaining(start(), 41), 'S1', 'MISS', 'MISS');
    // erster Dart bei 41: kein Doppel-Rest; danach 40: zwei Darts
    expect(computeState(m).visits.at(-1)?.dartsAtDouble).toBe(2);
  });

  it('Bull-Rest 50 zählt, 0 bei single-out', () => {
    const a = throwDarts(bringToRemaining(start(), 50), 'MISS', 'MISS', 'MISS');
    expect(computeState(a).visits.at(-1)?.dartsAtDouble).toBe(3);
    const cfg: X01Config = { ...base, outMode: 'single' };
    const b = throwDarts(bringToRemaining(start(cfg), 50), 'MISS', 'MISS', 'MISS');
    expect(computeState(b).visits.at(-1)?.dartsAtDouble).toBe(0);
  });

  it('master-out: Rest bis 60 mit einem Dart finishbar zählt', () => {
    const cfg: X01Config = { ...base, outMode: 'master' };
    const m = throwDarts(bringToRemaining(start(cfg), 60), 'MISS', 'MISS', 'MISS');
    expect(computeState(m).visits.at(-1)?.dartsAtDouble).toBe(3);
    const n = throwDarts(bringToRemaining(start(cfg), 59), 'MISS', 'MISS', 'MISS');
    expect(computeState(n).visits.at(-1)?.dartsAtDouble).toBe(0);
    const o = throwDarts(bringToRemaining(start(cfg), 50), 'MISS', 'MISS', 'MISS');
    expect(computeState(o).visits.at(-1)?.dartsAtDouble).toBe(3);
    const p = throwDarts(bringToRemaining(start(cfg), 25), 'MISS', 'MISS', 'MISS');
    expect(computeState(p).visits.at(-1)?.dartsAtDouble).toBe(0);
  });
});

describe('Double-In', () => {
  const cfg: X01Config = { ...base, inMode: 'double' };

  it('Darts vor dem ersten Doppel zählen nicht', () => {
    const s = computeState(throwDarts(start(cfg), 'T20', 'S20', 'D10'));
    expect(s.remaining[0]).toBe(481);
    expect(s.hasDoubledIn[0]).toBe(true);
    expect(s.visits[0]).toMatchObject({ total: 100, scored: 20, dartsThrown: 3, bust: false });
    expect(s.visits[0]?.darts).toHaveLength(3);
  });

  it('ohne Doppel bleibt der Rest und hasDoubledIn false', () => {
    const s = computeState(throwDarts(start(cfg), 'T20', 'S20', 'S1'));
    expect(s.remaining[0]).toBe(501);
    expect(s.hasDoubledIn[0]).toBe(false);
    expect(s.visits[0]?.scored).toBe(0);
  });

  it('hasDoubledIn bleibt über Aufnahmen erhalten', () => {
    const s = computeState(throwDarts(start(cfg), 'D20', 'MISS', 'MISS', 'S1', 'S1', 'S1', 'T20'));
    expect(s.hasDoubledIn).toEqual([true, false]);
    expect(s.remaining).toEqual([461 - 60, 501]);
  });

  it('Bull zählt als Doppel für den Einstieg', () => {
    const s = computeState(throwDarts(start(cfg), 'BULL'));
    expect(s.remaining[0]).toBe(451);
  });

  it('hasDoubledIn wird pro Leg zurückgesetzt', () => {
    const two: X01Config = { ...cfg, legsToWinSet: 2 };
    let m = start(two);
    m = throwDartsBy(m, 0, 'D20', 'MISS', 'MISS');
    m = throwDartsBy(m, 1, 'D20', 'MISS', 'MISS');
    expect(computeState(m).hasDoubledIn).toEqual([true, true]);
    m = throwDartsBy(bringPlayerTo(m, 0, 40), 0, 'D20');
    const s = computeState(m);
    expect(s.legsWon).toEqual([1, 0]);
    expect(s.legIndex).toBe(1);
    expect(s.hasDoubledIn).toEqual([false, false]);
    expect(s.remaining).toEqual([501, 501]);
  });
});

describe('Legs und Sets', () => {
  it('Legs: Sieger zählt, nächstes Leg beginnt mit Spieler 1, Reste zurückgesetzt', () => {
    const cfg: X01Config = { ...base, legsToWinSet: 2 };
    const m = throwDarts(bringToRemaining(start(cfg), 40), 'D20');
    const s = computeState(m);
    expect(s.winner).toBeNull();
    expect(s.legsWon).toEqual([1, 0]);
    expect(s.currentPlayer).toBe(1);
    expect(s.remaining).toEqual([501, 501]);
    expect(s.legIndex).toBe(1);
    expect(s.currentVisitDarts).toEqual([]);
    expect(s.legWinners).toEqual([{ set: 0, leg: 0, playerIndex: 0 }]);
  });

  it('Sets: nach Set 1 beginnt Spieler 1 Set 2', () => {
    const cfg: X01Config = { ...base, legsToWinSet: 1, setsToWinMatch: 2 };
    const m = throwDarts(bringToRemaining(start(cfg), 40), 'D20');
    const s = computeState(m);
    expect(s.setsWon).toEqual([1, 0]);
    expect(s.legsWon).toEqual([0, 0]);
    expect(s.setIndex).toBe(1);
    expect(s.legIndex).toBe(0);
    expect(s.currentPlayer).toBe(1);
    expect(s.winner).toBeNull();
  });

  it('Startspieler rotiert über Sets: Set 2 beginnt mit P1, dessen Leg 2 mit P2', () => {
    const cfg: X01Config = { ...base, startScore: 301, legsToWinSet: 2, setsToWinMatch: 2 };
    let m = start(cfg, 3);
    // Set 1, Leg 1: P0 beginnt und gewinnt
    m = throwDartsBy(bringPlayerTo(m, 0, 40), 0, 'D20');
    expect(computeState(m).currentPlayer).toBe(1);
    // Set 1, Leg 2: P1 beginnt, P0 gewinnt das Set
    m = throwDartsBy(bringPlayerTo(m, 0, 40), 0, 'D20');
    let s = computeState(m);
    expect(s.setsWon).toEqual([1, 0, 0]);
    expect(s.legsWon).toEqual([0, 0, 0]);
    expect(s.setIndex).toBe(1);
    expect(s.legIndex).toBe(0);
    expect(s.currentPlayer).toBe(1);
    // Set 2, Leg 1: P1 beginnt und gewinnt
    m = throwDartsBy(bringPlayerTo(m, 1, 40), 1, 'D20');
    s = computeState(m);
    expect(s.legIndex).toBe(1);
    expect(s.currentPlayer).toBe(2);
    expect(s.winner).toBeNull();
  });

  it('Match-Sieg nach setsToWinMatch', () => {
    const cfg: X01Config = { ...base, legsToWinSet: 1, setsToWinMatch: 2 };
    let m = throwDarts(bringToRemaining(start(cfg), 40), 'D20');
    // Set 2 beginnt P1: P1 wirft Misses, P0 checkt aus
    m = throwDartsBy(bringPlayerTo(m, 0, 40), 0, 'D20');
    const s = computeState(m);
    expect(s.setsWon).toEqual([2, 0]);
    expect(s.winner).toBe(0);
    expect(s.legWinners).toEqual([
      { set: 0, leg: 0, playerIndex: 0 },
      { set: 1, leg: 0, playerIndex: 0 },
    ]);
  });
});

describe('visitTotal', () => {
  it('addiert die Summe wie eine Aufnahme', () => {
    const m = unwrap(addEvent(start(), { type: 'visitTotal', total: 60, dartsThrown: 3, dartsAtDouble: 0 }));
    const s = computeState(m);
    expect(s.remaining[0]).toBe(441);
    expect(s.currentPlayer).toBe(1);
    expect(s.visits[0]).toMatchObject({
      darts: null,
      total: 60,
      scored: 60,
      bust: false,
      checkout: false,
      dartsThrown: 3,
      dartsAtDouble: 0,
      remainingBefore: 501,
    });
  });

  it('Summe über den Rest ist Bust', () => {
    const m = unwrap(addEvent(start(), { type: 'visitTotal', total: 180, dartsThrown: 3, dartsAtDouble: 0 }));
    const m2 = throwDarts(m, 'MISS', 'MISS', 'MISS');
    const m3 = unwrap(addEvent(m2, { type: 'visitTotal', total: 180, dartsThrown: 3, dartsAtDouble: 0 }));
    const m4 = throwDarts(m3, 'MISS', 'MISS', 'MISS');
    const m5 = unwrap(addEvent(m4, { type: 'visitTotal', total: 180, dartsThrown: 3, dartsAtDouble: 0 }));
    const m6 = throwDarts(m5, 'MISS', 'MISS', 'MISS');
    // Dritte 180 bei Rest 141 wäre negativ: Bust
    const s = computeState(m6);
    expect(s.remaining[0]).toBe(141);
    const m7 = unwrap(addEvent(m6, { type: 'visitTotal', total: 180, dartsThrown: 3, dartsAtDouble: 0 }));
    const s7 = computeState(m7);
    expect(s7.remaining[0]).toBe(141);
    expect(s7.visits.at(-1)).toMatchObject({ bust: true, scored: 0, total: 180 });
  });

  it('Rest 1 bei double-out ist Bust', () => {
    const m = bringToRemaining(start(), 21);
    const m2 = unwrap(addEvent(m, { type: 'visitTotal', total: 20, dartsThrown: 3, dartsAtDouble: 0 }));
    expect(computeState(m2).visits.at(-1)?.bust).toBe(true);
  });

  it('Summe bis 0 ist Checkout und speichert dartsAtDouble', () => {
    const m = bringToRemaining(start(), 40);
    const m2 = unwrap(addEvent(m, { type: 'visitTotal', total: 40, dartsThrown: 2, dartsAtDouble: 2 }));
    const s = computeState(m2);
    expect(s.winner).toBe(0);
    expect(s.visits.at(-1)).toMatchObject({ checkout: true, dartsThrown: 2, dartsAtDouble: 2, scored: 40 });
  });

  it('wird während einer laufenden Dart-Aufnahme abgelehnt', () => {
    const m = throwDarts(start(), 'S20');
    expect(addEvent(m, { type: 'visitTotal', total: 60, dartsThrown: 3, dartsAtDouble: 0 })).toEqual(
      err({ code: 'VISIT_IN_PROGRESS' }),
    );
  });

  it('Double-In: Summe 0 steigt nicht ein', () => {
    const cfg: X01Config = { ...base, inMode: 'double' };
    const m = unwrap(addEvent(start(cfg), { type: 'visitTotal', total: 0, dartsThrown: 3, dartsAtDouble: 0 }));
    expect(computeState(m).hasDoubledIn[0]).toBe(false);
  });

  it('Double-In: Summe > 0 steigt ein', () => {
    const cfg: X01Config = { ...base, inMode: 'double' };
    const m = unwrap(addEvent(start(cfg), { type: 'visitTotal', total: 60, dartsThrown: 3, dartsAtDouble: 0 }));
    const s = computeState(m);
    expect(s.hasDoubledIn[0]).toBe(true);
    expect(s.remaining[0]).toBe(441);
  });
});

describe('visitTotal Plausibilität', () => {
  it('Nicht-Checkout wird mit dartsThrown 3 gespeichert', () => {
    const m = unwrap(addEvent(start(), { type: 'visitTotal', total: 60, dartsThrown: 1, dartsAtDouble: 1 }));
    expect(computeState(m).visits.at(-1)).toMatchObject({ dartsThrown: 3, dartsAtDouble: 1 });
  });

  it('Bust wird mit dartsThrown 3 gespeichert', () => {
    const m = bringToRemaining(start(), 21);
    const m2 = unwrap(addEvent(m, { type: 'visitTotal', total: 20, dartsThrown: 1, dartsAtDouble: 0 }));
    expect(computeState(m2).visits.at(-1)).toMatchObject({ bust: true, dartsThrown: 3 });
  });

  it('unmögliche Summe wird von addEvent abgelehnt', () => {
    expect(addEvent(start(), { type: 'visitTotal', total: 179, dartsThrown: 3, dartsAtDouble: 0 })).toEqual(
      err({ code: 'TOTAL_IMPOSSIBLE', total: 179 }),
    );
  });

  it('Total > 180 wird von addEvent abgelehnt', () => {
    expect(addEvent(start(), { type: 'visitTotal', total: 181, dartsThrown: 3, dartsAtDouble: 0 })).toEqual(
      err({ code: 'TOTAL_OUT_OF_RANGE', total: 181 }),
    );
  });

  it('replayMatch lehnt unmögliche Summe mit dem VisitTotalError ab', () => {
    const bad: X01Event = { type: 'visitTotal', total: 179, dartsThrown: 3, dartsAtDouble: 0 };
    expect(replayMatch(base, 2, [bad])).toEqual(
      err({ code: 'INVALID_EVENT', eventIndex: 0, reason: { code: 'TOTAL_IMPOSSIBLE', total: 179 } }),
    );
  });

  it('replayMatch lehnt Total 181 ab (Bereich, nicht strukturell)', () => {
    const bad: X01Event = { type: 'visitTotal', total: 181, dartsThrown: 3, dartsAtDouble: 0 };
    expect(replayMatch(base, 2, [bad])).toEqual(
      err({ code: 'INVALID_EVENT', eventIndex: 0, reason: { code: 'TOTAL_OUT_OF_RANGE', total: 181 } }),
    );
  });
});

describe('addEvent / undo', () => {
  it('lehnt Ereignisse nach Matchende ab, Match unverändert', () => {
    const m = throwDarts(bringToRemaining(start(), 40), 'D20');
    expect(addEvent(m, { type: 'dart', dart: d('S1') })).toEqual(err({ code: 'MATCH_OVER' }));
    expect(addEvent(m, { type: 'visitTotal', total: 1, dartsThrown: 1, dartsAtDouble: 0 })).toEqual(
      err({ code: 'MATCH_OVER' }),
    );
  });

  it('addEvent verändert das ursprüngliche Match nicht', () => {
    const m = start();
    const m2 = throwDarts(m, 'S1');
    expect(m.events).toHaveLength(0);
    expect(m2.events).toHaveLength(1);
  });

  it('Undo nach Leg-Gewinn stellt Rest und halbe Aufnahme wieder her', () => {
    const cfg: X01Config = { ...base, legsToWinSet: 2 };
    const before = throwDarts(bringToRemaining(start(cfg), 60), 'S20');
    const won = throwDarts(before, 'D20');
    expect(computeState(won).legsWon).toEqual([1, 0]);
    const s = computeState(undo(won));
    expect(s.winner).toBeNull();
    expect(s.legsWon).toEqual([0, 0]);
    expect(s.remaining[0]).toBe(40);
    expect(s.currentPlayer).toBe(0);
    expect(s.currentVisitDarts).toEqual([d('S20')]);
  });

  it('Undo des Satzgewinns stellt den Stand des vorherigen Sets wieder her', () => {
    const cfg: X01Config = { ...base, legsToWinSet: 2, setsToWinMatch: 2 };
    let m = throwDartsBy(bringPlayerTo(start(cfg), 0, 40), 0, 'D20');
    expect(computeState(m).legsWon).toEqual([1, 0]);
    m = throwDartsBy(bringPlayerTo(m, 0, 40), 0, 'D20');
    const won = computeState(m);
    expect(won.setsWon).toEqual([1, 0]);
    expect(won.legsWon).toEqual([0, 0]);
    expect(won.setIndex).toBe(1);
    const s = computeState(undo(m));
    expect(s.setsWon).toEqual([0, 0]);
    expect(s.legsWon).toEqual([1, 0]);
    expect(s.setIndex).toBe(0);
    expect(s.legIndex).toBe(1);
    expect(s.remaining[0]).toBe(40);
    expect(s.currentPlayer).toBe(0);
    expect(s.currentVisitDarts).toEqual([]);
  });

  it('Undo des ersten Darts im neuen Set stellt den Stand direkt nach dem Satzgewinn wieder her', () => {
    const cfg: X01Config = { ...base, legsToWinSet: 1, setsToWinMatch: 2 };
    const afterSet = throwDarts(bringToRemaining(start(cfg), 40), 'D20');
    const s = computeState(undo(throwDarts(afterSet, 'S20')));
    expect(s.setsWon).toEqual([1, 0]);
    expect(s.legsWon).toEqual([0, 0]);
    expect(s.currentPlayer).toBe(1);
    expect(s.remaining).toEqual([501, 501]);
  });

  it('Summeneingabe mit zu wenigen Darts für den Checkout wird abgelehnt', () => {
    const m = bringToRemaining(start(), 100);
    expect(addEvent(m, { type: 'visitTotal', total: 100, dartsThrown: 1, dartsAtDouble: 1 })).toEqual(
      err({ code: 'TOO_FEW_DARTS', remaining: 100, minDarts: 2 }),
    );
  });

  it('Undo nach Matchsieg macht das Match wieder spielbar', () => {
    const m = throwDarts(bringToRemaining(start(), 40), 'D20');
    expect(computeState(m).winner).toBe(0);
    const u = undo(m);
    expect(computeState(u).winner).toBeNull();
    expect(computeState(u).remaining[0]).toBe(40);
  });

  it('Undo auf leerer Ereignisliste liefert dieselbe Liste', () => {
    const m = start();
    expect(undo(m).events).toEqual(m.events);
    expect(undo(m).events).toHaveLength(0);
  });
});

describe('replayMatch', () => {
  const t60: X01Event = { type: 'visitTotal', total: 60, dartsThrown: 3, dartsAtDouble: 0 };
  const dartEvent = (label: string): X01Event => ({ type: 'dart', dart: d(label) });

  it('gültige Ereignisliste ergibt dasselbe Match wie schrittweises addEvent', () => {
    let m = throwDarts(start(), 'T20', 'S5', 'MISS');
    m = unwrap(addEvent(m, t60));
    const r = unwrap(replayMatch(m.config, m.playerCount, m.events));
    expect(r).toEqual(m);
    expect(computeState(r)).toEqual(computeState(m));
  });

  it('leere Liste ergibt ein neues Match', () => {
    expect(unwrap(replayMatch(base, 2, []))).toEqual(start());
  });

  it('Ereignis nach Matchende: INVALID_EVENT mit Index', () => {
    const won = throwDarts(bringToRemaining(start(), 40), 'D20');
    const events = [...won.events, dartEvent('S1')];
    const r = replayMatch(base, 2, events);
    expect(r).toEqual(err({ code: 'INVALID_EVENT', eventIndex: won.events.length, reason: { code: 'MATCH_OVER' } }));
  });

  it('T25 in der Liste: INVALID_EVENT mit TRIPLE_BULL', () => {
    const bad: X01Event = { type: 'dart', dart: { kind: 'hit', number: 25, multiplier: 3 } };
    const r = replayMatch(base, 2, [dartEvent('S1'), bad]);
    expect(r).toEqual(err({ code: 'INVALID_EVENT', eventIndex: 1, reason: { code: 'TRIPLE_BULL' } }));
  });

  it('ungültige Dartzahl: INVALID_EVENT mit INVALID_NUMBER', () => {
    const bad: X01Event = { type: 'dart', dart: { kind: 'hit', number: 21, multiplier: 1 } };
    expect(replayMatch(base, 2, [bad])).toEqual(
      err({ code: 'INVALID_EVENT', eventIndex: 0, reason: { code: 'INVALID_NUMBER', number: 21 } }),
    );
  });

  it('visitTotal bei laufender Aufnahme: INVALID_EVENT mit VISIT_IN_PROGRESS', () => {
    const r = replayMatch(base, 2, [dartEvent('S20'), t60]);
    expect(r).toEqual(err({ code: 'INVALID_EVENT', eventIndex: 1, reason: { code: 'VISIT_IN_PROGRESS' } }));
  });

  it('fehlerhafte Config: ConfigError', () => {
    expect(replayMatch({ ...base, legsToWinSet: 0 }, 2, [])).toEqual(err({ code: 'INVALID_LEGS' }));
  });

  it('fehlerhafte Spielerzahl: ConfigError', () => {
    expect(replayMatch(base, 5, [])).toEqual(err({ code: 'INVALID_PLAYER_COUNT' }));
  });

  const malformed = (e: unknown): X01Event => e as X01Event;
  it.each([
    ['unbekannter Typ', { type: 'foo' }],
    ['unbekannte Dartart', { type: 'dart', dart: { kind: 'x' } }],
    ['Multiplikator 4', { type: 'dart', dart: { kind: 'hit', number: 20, multiplier: 4 } }],
    ['Total negativ', { type: 'visitTotal', total: -1, dartsThrown: 3, dartsAtDouble: 0 }],
    ['Total nicht ganzzahlig', { type: 'visitTotal', total: 1.5, dartsThrown: 3, dartsAtDouble: 0 }],
    ['dartsThrown 0', { type: 'visitTotal', total: 10, dartsThrown: 0, dartsAtDouble: 0 }],
    ['dartsThrown 4', { type: 'visitTotal', total: 10, dartsThrown: 4, dartsAtDouble: 0 }],
    ['dartsAtDouble 4', { type: 'visitTotal', total: 10, dartsThrown: 3, dartsAtDouble: 4 }],
    ['dartsAtDouble -1', { type: 'visitTotal', total: 10, dartsThrown: 3, dartsAtDouble: -1 }],
    ['kein Objekt', null],
  ])('MALFORMED_EVENT: %s', (_name, e) => {
    expect(replayMatch(base, 2, [malformed(e)])).toEqual(
      err({ code: 'INVALID_EVENT', eventIndex: 0, reason: { code: 'MALFORMED_EVENT' } }),
    );
  });
});
