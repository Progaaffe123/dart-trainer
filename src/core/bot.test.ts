import { describe, expect, it } from 'vitest';
import {
  BOT_LEVELS,
  botDart,
  botSkillForLevel,
  chooseTarget,
  throwAt,
  validateBotSkill,
  type BotSkill,
} from './bot';
import { BOARD_ORDER, createDart, dartLabel, dartScore, type Dart } from './dart';
import { seededRng } from './rng';
import { addEvent, computeState, newMatch, type X01Config, type X01Match } from './x01/match';

function d(number: number, multiplier: 1 | 2 | 3): Dart {
  const r = createDart(number, multiplier);
  if (!r.ok) throw new Error('ungültiger Test-Dart');
  return r.value;
}

function at<T>(list: readonly T[], index: number): T {
  return list[index] as T;
}

function isValidDart(x: Dart): boolean {
  if (x.kind === 'miss') return true;
  return createDart(x.number, x.multiplier).ok;
}

const CONFIG: X01Config = {
  startScore: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};

function must(m: ReturnType<typeof newMatch>): X01Match {
  if (!m.ok) throw new Error('Match ungültig');
  return m.value;
}

describe('validateBotSkill', () => {
  it('akzeptiert Werte von 20 bis 110', () => {
    expect(validateBotSkill({ targetAverage: 20 }).ok).toBe(true);
    expect(validateBotSkill({ targetAverage: 110 }).ok).toBe(true);
    expect(validateBotSkill({ targetAverage: 60.5 }).ok).toBe(true);
  });

  it.each([5, 19.9, 110.1, 200, Number.NaN, Number.POSITIVE_INFINITY])('lehnt %s ab', (v) => {
    const r = validateBotSkill({ targetAverage: v });
    expect(r).toEqual({ ok: false, error: { code: 'INVALID_BOT_SKILL' } });
  });
});

describe('Bot-Stufen', () => {
  it('bietet Leicht (35), Schwer (55) und Profi (80) in dieser Reihenfolge', () => {
    expect(BOT_LEVELS).toEqual([
      { level: 'leicht', label: 'Leicht', targetAverage: 35 },
      { level: 'schwer', label: 'Schwer', targetAverage: 55 },
      { level: 'profi', label: 'Profi', targetAverage: 80 },
    ]);
  });

  it.each([
    ['leicht', 35],
    ['schwer', 55],
    ['profi', 80],
  ] as const)('Stufe %s hat eine gültige Spielstärke mit Ziel-Average %i', (level, targetAverage) => {
    const skill = botSkillForLevel(level);
    expect(skill).toEqual({ targetAverage });
    expect(validateBotSkill(skill).ok).toBe(true);
  });
});

describe('chooseTarget', () => {
  it('wirft bei 501 auf T20', () => {
    expect(chooseTarget(501, 3, 'double', 'straight', true)).toEqual(d(20, 3));
  });

  it('wirft bei 40 und drei Darts auf D20', () => {
    expect(chooseTarget(40, 3, 'double', 'straight', true)).toEqual(d(20, 2));
  });

  it('nimmt den ersten Dart des Checkout-Vorschlags', () => {
    expect(chooseTarget(170, 3, 'double', 'straight', true)).toEqual(d(20, 3));
    expect(chooseTarget(50, 1, 'double', 'straight', true)).toEqual(d(25, 2));
  });

  it('zielt vor dem Double-In auf D20', () => {
    expect(chooseTarget(501, 3, 'double', 'double', false)).toEqual(d(20, 2));
    expect(chooseTarget(501, 3, 'double', 'double', true)).toEqual(d(20, 3));
  });

  it('baut bei Rest <= 61 ohne Finish ein bevorzugtes Doppel auf', () => {
    // 41 mit einem Dart: S1 -> 40 (D20)
    expect(chooseTarget(41, 1, 'double', 'straight', true)).toEqual(d(1, 1));
    // 33 mit einem Dart: S1 -> 32 (D16)
    expect(chooseTarget(33, 1, 'double', 'straight', true)).toEqual(d(1, 1));
    // 57 mit einem Dart: S17 -> 40 (D20)
    expect(chooseTarget(57, 1, 'double', 'straight', true)).toEqual(d(17, 1));
  });

  it('lässt bei Double-Out nie einen Rest unter 2 übrig', () => {
    for (let r = 2; r <= 170; r += 1) {
      for (const left of [1, 2, 3] as const) {
        const t = chooseTarget(r, left, 'double', 'straight', true);
        if (t.kind === 'hit' && t.multiplier !== 2) {
          const rest = r - dartScore(t);
          expect(rest === 0 || rest >= 2 || left > 1).toBe(true);
        }
      }
    }
  });

  it('geht bei Rest 61 und einem Dart auf Bull-Aufbau (S11 -> 50), nicht auf T20', () => {
    expect(chooseTarget(61, 1, 'double', 'straight', true)).toEqual(d(11, 1));
  });

  it('liefert immer einen gültigen Dart', () => {
    for (const out of ['double', 'single', 'master'] as const) {
      for (let r = 1; r <= 501; r += 1) {
        for (const left of [1, 2, 3] as const) {
          expect(isValidDart(chooseTarget(r, left, out, 'straight', true))).toBe(true);
        }
      }
    }
  });
});

describe('throwAt', () => {
  const targets: Dart[] = [d(20, 3), d(20, 2), d(20, 1), d(25, 2), d(25, 1), d(1, 3), d(3, 2), d(12, 1)];

  it('liefert 10 000 gültige Darts', () => {
    const rng = seededRng(7);
    for (const avg of [20, 60, 110]) {
      const skill: BotSkill = { targetAverage: avg };
      for (let i = 0; i < 10_000; i += 1) {
        const t = at(targets, i % targets.length);
        expect(isValidDart(throwAt(t, skill, rng))).toBe(true);
      }
    }
  });

  it('trifft mit höherem Average häufiger das Ziel', () => {
    const count = (avg: number): number => {
      const rng = seededRng(3);
      let hits = 0;
      for (let i = 0; i < 5000; i += 1) {
        const r = throwAt(d(20, 3), { targetAverage: avg }, rng);
        if (r.kind === 'hit' && r.number === 20 && r.multiplier === 3) hits += 1;
      }
      return hits;
    };
    expect(count(100)).toBeGreaterThan(count(60));
    expect(count(60)).toBeGreaterThan(count(25));
  });

  it('trifft Nachbarzahlen laut BOARD_ORDER oder dieselbe Zahl', () => {
    const rng = seededRng(11);
    const allowed = new Set([20, 1, 5]);
    for (let i = 0; i < 2000; i += 1) {
      const r = throwAt(d(20, 3), { targetAverage: 40 }, rng);
      if (r.kind === 'hit') expect(allowed.has(r.number)).toBe(true);
    }
    expect(BOARD_ORDER[0]).toBe(20);
  });

  it('streut Bull-Würfe auf Bull, 25 oder Singles', () => {
    const rng = seededRng(5);
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i += 1) {
      const r = throwAt(d(25, 2), { targetAverage: 40 }, rng);
      seen.add(r.kind === 'miss' ? 'miss' : `${String(r.number === 25)}-${String(r.multiplier)}`);
    }
    expect(seen.has('true-2')).toBe(true);
    expect(seen.has('true-1')).toBe(true);
    expect(seen.has('false-1')).toBe(true);
  });

  it('wirft bei Doppeln auch Fehlwürfe außerhalb', () => {
    const rng = seededRng(9);
    let misses = 0;
    for (let i = 0; i < 3000; i += 1) {
      if (throwAt(d(16, 2), { targetAverage: 40 }, rng).kind === 'miss') misses += 1;
    }
    expect(misses).toBeGreaterThan(0);
  });

  it('wirft ein Miss-Ziel unverändert als Miss', () => {
    expect(throwAt({ kind: 'miss' }, { targetAverage: 60 }, seededRng(1))).toEqual({ kind: 'miss' });
  });
});

describe('Streumodell', () => {
  const THROWS = 20_000;

  /** Anteil jedes Ergebnisses (z. B. "T20", "S1", "MISS") bei vielen Würfen auf `target`. */
  function distribution(target: Dart, targetAverage: number, seed: number): Map<string, number> {
    const rng = seededRng(seed);
    const counts = new Map<string, number>();
    for (let i = 0; i < THROWS; i += 1) {
      const label = dartLabel(throwAt(target, { targetAverage }, rng));
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return new Map([...counts].map(([label, n]) => [label, n / THROWS]));
  }

  const share = (dist: Map<string, number>, ...labels: string[]): number =>
    labels.reduce((sum, label) => sum + (dist.get(label) ?? 0), 0);

  describe.each([
    { level: 'leicht', min: 0.03, max: 0.07 },
    { level: 'schwer', min: 0.09, max: 0.15 },
    { level: 'profi', min: 0.22, max: 0.32 },
  ] as const)('Stufe $level auf T20', ({ level, min, max }) => {
    const dist = distribution(d(20, 3), botSkillForLevel(level).targetAverage, 101);

    it('trifft das Triple nur im vorgesehenen Bereich', () => {
      expect(share(dist, 'T20')).toBeGreaterThanOrEqual(min);
      expect(share(dist, 'T20')).toBeLessThanOrEqual(max);
    });

    it('landet so gut wie nie im Doppelring', () => {
      const doubles = [...dist].filter(([label]) => label.startsWith('D') || label === 'BULL');
      expect(doubles.reduce((sum, [, p]) => sum + p, 0)).toBeLessThan(0.01);
    });

    it('wirft meist das Single derselben Zahl, sonst Nachbarn', () => {
      expect(share(dist, 'S20')).toBeGreaterThan(share(dist, 'S1'));
      expect(share(dist, 'S20')).toBeGreaterThan(share(dist, 'S5'));
      expect(share(dist, 'T1', 'T5')).toBeLessThan(share(dist, 'T20'));
      expect(share(dist, 'T20', 'S20', 'S1', 'S5', 'T1', 'T5', 'D20')).toBeCloseTo(1, 10);
    });
  });

  describe.each([
    { level: 'leicht', double: [0.08, 0.13], bull: [0.02, 0.05] },
    { level: 'schwer', double: [0.18, 0.26], bull: [0.06, 0.1] },
    { level: 'profi', double: [0.34, 0.42], bull: [0.12, 0.18] },
  ] as const)('Stufe $level auf Doppel und Bull', ({ level, double, bull }) => {
    const { targetAverage } = botSkillForLevel(level);

    it.each([
      { number: 20, seed: 105 },
      { number: 16, seed: 107 },
    ])('trifft D$number im vorgesehenen Bereich', ({ number, seed }) => {
      const rate = share(distribution(d(number, 2), targetAverage, seed), `D${String(number)}`);
      expect(rate).toBeGreaterThanOrEqual(double[0]);
      expect(rate).toBeLessThanOrEqual(double[1]);
    });

    it('trifft Bull im vorgesehenen Bereich', () => {
      const rate = share(distribution(d(25, 2), targetAverage, 106), 'BULL');
      expect(rate).toBeGreaterThanOrEqual(bull[0]);
      expect(rate).toBeLessThanOrEqual(bull[1]);
    });
  });

  it.each([20, 35, 55, 80, 110])('Ø %i: auf ein Triple gibt es nie einen Miss', (average) => {
    for (const number of [20, 19, 3]) {
      expect(share(distribution(d(number, 3), average, 102), 'MISS')).toBe(0);
    }
  });

  it('auf ein Doppel: Treffer, Single innen, außerhalb oder Nachbarn', () => {
    const dist = distribution(d(20, 2), 55, 103);
    for (const label of ['D20', 'S20', 'MISS', 'D1', 'D5', 'S1', 'S5']) {
      expect(share(dist, label), label).toBeGreaterThan(0);
    }
    expect(share(dist, 'D20', 'S20', 'MISS', 'D1', 'D5', 'S1', 'S5')).toBeCloseTo(1, 10);
  });

  it.each([d(25, 2), d(25, 1)])('auf Bull (%o): nur Bull, 25 oder ein Single', (target) => {
    const dist = distribution(target, 55, 104);
    expect(share(dist, 'BULL')).toBeGreaterThan(0);
    expect(share(dist, '25')).toBeGreaterThan(0);
    const other = [...dist.keys()].filter((label) => label !== 'BULL' && label !== '25');
    expect(other.length).toBeGreaterThan(0);
    expect(other.every((label) => label.startsWith('S'))).toBe(true);
  });
});

describe('botDart', () => {
  const skill: BotSkill = { targetAverage: 60 };

  it('wirft einen gültigen Dart für den aktuellen Spieler', () => {
    const m = must(newMatch(CONFIG, 2));
    const s = computeState(m);
    expect(isValidDart(botDart(s, 0, CONFIG, skill, seededRng(1)))).toBe(true);
  });

  it('berücksichtigt die verbleibenden Darts der Aufnahme', () => {
    let m = must(newMatch(CONFIG, 1));
    // 501 -> 461 nach zwei Darts: Rest 441 mit 1 Dart -> weiter T20
    const added = addEvent(m, { type: 'dart', dart: d(20, 2) });
    if (!added.ok) throw new Error('Event');
    m = added.value;
    const s = computeState(m);
    expect(s.currentVisitDarts).toHaveLength(1);
    expect(isValidDart(botDart(s, 0, CONFIG, skill, seededRng(2)))).toBe(true);
  });

  it('wirft einen Programmierfehler, wenn der Spieler nicht dran ist', () => {
    const s = computeState(must(newMatch(CONFIG, 2)));
    expect(() => botDart(s, 1, CONFIG, skill, seededRng(1))).toThrow(/nicht am Zug/);
  });

  it('wirft einen Programmierfehler nach Matchende', () => {
    const one: X01Config = { ...CONFIG, startScore: 301 };
    let m = must(newMatch(one, 1));
    const rng = seededRng(4);
    for (let i = 0; i < 2000 && computeState(m).winner === null; i += 1) {
      const s = computeState(m);
      const added = addEvent(m, { type: 'dart', dart: botDart(s, 0, one, { targetAverage: 100 }, rng) });
      if (!added.ok) throw new Error('Event');
      m = added.value;
    }
    const s = computeState(m);
    expect(s.winner).toBe(0);
    expect(() => botDart(s, 0, one, skill, rng)).toThrow(/beendet/);
  });
});

function simulateAverage(targetAverage: number, config: X01Config, legs: number, seed: number): { avg: number; dartsPerLeg: number } {
  const rng = seededRng(seed);
  const skill: BotSkill = { targetAverage };
  let darts = 0;
  for (let leg = 0; leg < legs; leg += 1) {
    let m = must(newMatch(config, 1));
    let s = computeState(m);
    while (s.winner === null) {
      const dart = botDart(s, 0, config, skill, rng);
      const added = addEvent(m, { type: 'dart', dart });
      if (!added.ok) throw new Error('Bot warf einen unzulässigen Dart');
      m = added.value;
      s = computeState(m);
      darts += 1;
    }
  }
  return { avg: ((legs * config.startScore) / darts) * 3, dartsPerLeg: darts / legs };
}

describe('Kalibrierung (501, Double-Out)', () => {
  it.each(BOT_LEVELS)('$label: Average liegt innerhalb von 10 %', ({ targetAverage }) => {
    const r = simulateAverage(targetAverage, CONFIG, 300, 2024 + targetAverage);
    expect(r.avg).toBeGreaterThan(targetAverage * 0.9);
    expect(r.avg).toBeLessThan(targetAverage * 1.1);
  });

  it('stärkere Stufen brauchen weniger Darts pro Leg', () => {
    const order = BOT_LEVELS.map((l) => simulateAverage(l.targetAverage, CONFIG, 100, 7).dartsPerLeg);
    for (let i = 1; i < order.length; i += 1) {
      expect(at(order, i)).toBeLessThan(at(order, i - 1));
    }
  });

  // Gespeicherte Spiele dürfen jeden Average von 20 bis 110 enthalten; 65 und 95 waren Werte des
  // früheren Reglers und liegen zwischen zwei Stützstellen.
  it.each([65, 95])('alter Spielstand mit Ø %i bleibt innerhalb von 10 %%', (target) => {
    const r = simulateAverage(target, CONFIG, 300, 2024 + target);
    expect(r.avg).toBeGreaterThan(target * 0.9);
    expect(r.avg).toBeLessThan(target * 1.1);
  });

  it.each([20, 110])('alter Spielstand mit Ø %i bleibt innerhalb von 15 %%', (target) => {
    const r = simulateAverage(target, CONFIG, 100, 2024 + target);
    expect(r.avg).toBeGreaterThan(target * 0.85);
    expect(r.avg).toBeLessThan(target * 1.15);
  });

  it('funktioniert auch mit Double-In', () => {
    const r = simulateAverage(55, { ...CONFIG, inMode: 'double' }, 20, 99);
    expect(r.dartsPerLeg).toBeGreaterThan(10);
  });
});
