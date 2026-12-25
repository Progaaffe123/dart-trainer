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
import { BOARD_ORDER, createDart, dartScore, type Dart } from './dart';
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

describe('Kalibrierung (501, Double-Out, 300 Legs)', () => {
  const results = new Map<number, { avg: number; dartsPerLeg: number }>();

  it.each([40, 60, 80, 100])('Average %i liegt innerhalb von 12 %%', (target) => {
    const r = simulateAverage(target, CONFIG, 300, 2024 + target);
    results.set(target, r);
    expect(r.avg).toBeGreaterThan(target * 0.88);
    expect(r.avg).toBeLessThan(target * 1.12);
  });

  it('stärkere Bots brauchen weniger Darts pro Leg', () => {
    const order = [40, 60, 80, 100].map((t) => results.get(t)?.dartsPerLeg ?? Number.NaN);
    expect(order.every((v) => Number.isFinite(v))).toBe(true);
    for (let i = 1; i < order.length; i += 1) {
      expect(at(order, i)).toBeLessThan(at(order, i - 1));
    }
  });

  it('funktioniert auch mit Double-In', () => {
    const r = simulateAverage(60, { ...CONFIG, inMode: 'double' }, 20, 99);
    expect(r.dartsPerLeg).toBeGreaterThan(10);
  });
});
