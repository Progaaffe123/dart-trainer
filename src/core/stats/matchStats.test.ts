import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart, type Multiplier } from '../dart';
import type { Result } from '../result';
import type { X01Config } from '../x01/config';
import { addEvent, computeState, newMatch, type X01Event, type X01Match } from '../x01/match';
import { computeMatchStats, legScoringAverage } from './matchStats';

const base: X01Config = {
  startScore: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};

function unwrap<T, E>(r: Result<T, E>): T {
  if (!r.ok) {
    throw new Error(`unexpected error ${JSON.stringify(r.error)}`);
  }
  return r.value;
}

function d(label: string): Dart {
  if (label === 'MISS') {
    return MISS;
  }
  const m = { S: 1, D: 2, T: 3 }[label.charAt(0)] as Multiplier;
  return unwrap(createDart(Number(label.slice(1)), m));
}

function play(config: X01Config, players: number, events: X01Event[]): X01Match {
  return events.reduce((m, e) => unwrap(addEvent(m, e)), unwrap(newMatch(config, players)));
}

function darts(...labels: string[]): X01Event[] {
  return labels.map((l) => ({ type: 'dart', dart: d(l) }));
}

function total(value: number, dartsAtDouble: 0 | 1 | 2 | 3 = 0, dartsThrown: 1 | 2 | 3 = 3): X01Event {
  return { type: 'visitTotal', total: value, dartsThrown, dartsAtDouble };
}

function stats(config: X01Config, players: number, events: X01Event[]) {
  const m = play(config, players, events);
  return computeMatchStats(computeState(m), config);
}

const misses = darts('MISS', 'MISS', 'MISS');

describe('computeMatchStats', () => {
  it('berechnet einen 9-Darter exakt', () => {
    const s = stats(base, 2, [
      ...darts('T20', 'T20', 'T20'),
      ...misses,
      ...darts('T20', 'T20', 'T20'),
      ...misses,
      ...darts('T20', 'T19', 'D12'),
    ]);
    expect(s[0]).toEqual({
      dartsThrown: 9,
      pointsScored: 501,
      threeDartAverage: 167,
      first9Average: 167,
      scoringAverage: 167,
      bestLegScoringAverage: 167,
      checkoutAttempts: 1,
      checkoutHits: 1,
      checkoutRate: 1,
      highestVisit: 180,
      highestFinish: 141,
      bestLegDarts: 9,
      legsWon: 1,
      count60plus: 0,
      count100plus: 0,
      count140plus: 1,
      count180: 2,
    });
    expect(s[1]).toMatchObject({
      dartsThrown: 6,
      pointsScored: 0,
      threeDartAverage: 0,
      first9Average: 0,
      checkoutRate: null,
      highestFinish: null,
      bestLegDarts: null,
      legsWon: 0,
    });
  });

  it('zählt Checkout-Versuche bei Dart-Eingabe (S20 S10 D5 bei Rest 40)', () => {
    const s = stats(base, 2, [
      total(180),
      total(0),
      total(180),
      total(0),
      total(101),
      total(0),
      ...darts('S20', 'S10', 'D5'),
    ]);
    expect(s[0]?.checkoutAttempts).toBe(3);
    expect(s[0]?.checkoutHits).toBe(1);
    expect(s[0]?.checkoutRate).toBeCloseTo(1 / 3);
    expect(s[0]?.highestFinish).toBe(40);
  });

  it('liefert für Spieler ohne Würfe Durchschnitt 0 und Quoten null', () => {
    const s = stats(base, 2, []);
    expect(s).toHaveLength(2);
    for (const p of s) {
      expect(p).toEqual({
        dartsThrown: 0,
        pointsScored: 0,
        threeDartAverage: 0,
        first9Average: null,
        scoringAverage: null,
        bestLegScoringAverage: null,
        checkoutAttempts: 0,
        checkoutHits: 0,
        checkoutRate: null,
        highestVisit: null,
      highestFinish: null,
        bestLegDarts: null,
        legsWon: 0,
        count60plus: 0,
        count100plus: 0,
        count140plus: 0,
        count180: 0,
      });
    }
  });

  it('zählt die laufende Aufnahme nicht mit', () => {
    const s = stats(base, 1, darts('T20', 'T20'));
    expect(s[0]?.dartsThrown).toBe(0);
    expect(s[0]?.first9Average).toBeNull();
  });

  it('zählt eine Bust-Aufnahme mit den tatsächlich geworfenen Darts und 0 Punkten', () => {
    const cfg: X01Config = { ...base, startScore: 301 };
    const s = stats(cfg, 2, [total(180), total(0), ...darts('T20', 'T20')]);
    // 121 - 60 = 61 - 60 = 1 -> Bust nach 2 Darts
    expect(s[0]?.dartsThrown).toBe(5);
    expect(s[0]?.pointsScored).toBe(180);
    expect(s[0]?.threeDartAverage).toBe(108);
  });

  it('zählt eine Summen-Bust-Aufnahme als 3 Darts mit 0 Punkten', () => {
    const cfg: X01Config = { ...base, startScore: 301 };
    const s = stats(cfg, 2, [total(180), total(0), total(180)]);
    expect(s[0]?.dartsThrown).toBe(6);
    expect(s[0]?.pointsScored).toBe(180);
    expect(s[0]?.count180).toBe(1); // nur die erste Aufnahme; der Bust (scored 0) zählt nicht
  });

  it('wertet Summeneingabe mit dartsAtDouble aus', () => {
    const s = stats(base, 2, [total(180), total(0), total(180), total(0), total(41), total(0), total(100, 2, 3)]);
    expect(s[0]?.checkoutAttempts).toBe(2);
    expect(s[0]?.checkoutHits).toBe(1);
    expect(s[0]?.checkoutRate).toBe(0.5);
    expect(s[0]?.highestFinish).toBe(100);
  });

  it('teilt die Bänder exklusiv auf scored ein', () => {
    const cfg: X01Config = { ...base, startScore: 701 };
    const s = stats(cfg, 2, [
      total(59),
      total(140),
      total(60),
      total(177),
      total(99),
      total(180),
      total(100),
      total(0),
      total(139),
      total(0),
    ]);
    expect(s[0]).toMatchObject({ count60plus: 2, count100plus: 2, count140plus: 0, count180: 0 });
    expect(s[1]).toMatchObject({ count60plus: 0, count100plus: 0, count140plus: 2, count180: 1 });
  });

  it('bildet First-9 über mehrere Legs aus den ersten 3 Aufnahmen je Leg', () => {
    const cfg: X01Config = { ...base, startScore: 301, legsToWinSet: 2 };
    const s = stats(cfg, 2, [
      // Leg 0: Spieler 0 beginnt und gewinnt mit der vierten Aufnahme
      total(100),
      total(0),
      total(100),
      total(0),
      total(81),
      total(0),
      total(20, 1, 1),
      // Leg 1: Spieler 1 beginnt und gewinnt
      total(100),
      total(50),
      total(100),
      total(50),
      total(81),
      total(50),
      total(20, 1, 1),
    ]);
    expect(s[0]?.first9Average).toBeCloseTo((281 + 150) / 18 * 3);
    expect(s[1]?.first9Average).toBeCloseTo((0 + 281) / 18 * 3);
    expect(s[0]).toMatchObject({ legsWon: 1, bestLegDarts: 10, highestFinish: 20 });
    expect(s[1]).toMatchObject({ legsWon: 1, bestLegDarts: 10, highestFinish: 20 });
  });
});

describe('scoringAverage (Ø bis 100: nur Aufnahmen mit Restpunktzahl über 100 zu Beginn)', () => {
  const x701: X01Config = { ...base, startScore: 701 };
  const x301: X01Config = { ...base, startScore: 301 };

  it('bleibt beim langen Doppel-1-Werfen unverändert, während der normale Average sinkt', () => {
    // 3×180 (Rest 161), 159 (Rest 2), danach wird D1 oft verfehlt
    const scoring = [total(180), total(180), total(180), total(159)];
    const hunting = Array.from({ length: 10 }, () => misses).flat();
    const before = stats(x701, 1, scoring)[0];
    const after = stats(x701, 1, [...scoring, ...hunting])[0];
    expect(before?.scoringAverage).toBe(174.75);
    expect(after?.scoringAverage).toBe(174.75);
    expect(before?.threeDartAverage).toBe(174.75);
    expect(after?.threeDartAverage).toBeCloseTo((699 / 42) * 3);
  });

  it('schließt eine Aufnahme ab genau 100 Rest aus', () => {
    // 301 -> 121 -> 100; die dritte Aufnahme beginnt bei 100
    const s = stats(x301, 1, [total(180), total(21), total(60)]);
    expect(s[0]?.scoringAverage).toBe(100.5);
  });

  it('zählt eine Aufnahme ab 101 Rest mit', () => {
    // 301 -> 121 -> 101; die dritte Aufnahme beginnt bei 101
    const s = stats(x301, 1, [total(180), total(20), total(60)]);
    expect(s[0]?.scoringAverage).toBeCloseTo((260 / 9) * 3);
  });

  it('zählt einen Bust über 100 mit 0 Punkten und seinen Darts', () => {
    const s = stats(x301, 1, [total(180), total(180)]);
    expect(s[0]?.scoringAverage).toBe(90);
  });

  it('rechnet mit den tatsächlich geworfenen Darts einer Bust-Aufnahme', () => {
    // 301 -> 121; T20, T20 (Rest 1) = Bust nach 2 Darts
    const s = stats(x301, 1, [total(180), ...darts('T20', 'T20')]);
    expect(s[0]?.scoringAverage).toBe(108);
  });

  it('ist je Spieler null, solange er keine passende Aufnahme hat', () => {
    const s = stats(x301, 2, [total(180)]);
    expect(s[0]?.scoringAverage).toBe(180);
    expect(s[1]?.scoringAverage).toBeNull();
  });
});

describe('höchste Aufnahme', () => {
  const best = (events: X01Event[]): number | null | undefined => {
    const match = play(base, 1, events);
    return computeMatchStats(computeState(match), base)[0]?.highestVisit;
  };

  it('ist ohne abgeschlossene Aufnahme leer', () => {
    expect(best([])).toBeNull();
    expect(best(darts('T20'))).toBeNull();
  });

  it('nimmt Einzeldarts und Summeneingaben, überworfene Aufnahmen zählen nicht', () => {
    expect(best([...darts('S20', 'S20', 'S20'), total(100)])).toBe(100);
    expect(best([total(180), total(180), total(100), ...darts('T20')])).toBe(180);
    // Rest 41 nach vier Aufnahmen; 60 überwirft.
    expect(best([total(100), total(120), total(120), total(120), ...darts('T20')])).toBe(120);
  });
});

describe('Ø bis 100 je Leg', () => {
  const config: X01Config = { ...base, startScore: 301, legsToWinSet: 2 };
  // Leg 1: 180, dann ab 121 Rest 81 (zählt), Checkout ab 40 (zählt nicht). Leg 2: 60, 60, 100, ab 81 nicht mehr.
  const first = darts('T20', 'T20', 'T20', 'T20', 'S20', 'S1', 'D20');
  const second = [total(60), total(60), total(100)];
  const both = play(config, 1, [...first, ...second]);

  it('beginnt in jedem Leg neu', () => {
    const state = computeState(both);
    expect(legScoringAverage(state, 0, 0, 0)).toBe(130.5);
    expect(legScoringAverage(state, 0, 0, 1)).toBeCloseTo(220 / 3);
  });

  it('ist ohne passende Aufnahme leer', () => {
    const state = computeState(play(config, 1, first));
    expect(legScoringAverage(state, 0, 0, 1)).toBeNull();
  });

  it('zählt am Ende zusammen und nennt den höchsten Leg-Wert', () => {
    const [stats] = computeMatchStats(computeState(both), config);
    expect(stats?.scoringAverage).toBeCloseTo((481 / 15) * 3);
    expect(stats?.bestLegScoringAverage).toBe(130.5);
  });
});
