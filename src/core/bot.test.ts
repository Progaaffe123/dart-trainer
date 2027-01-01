import { describe, expect, it } from 'vitest';
import { suggestCheckout } from './checkout';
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
  it('bietet Leicht (24), Schwer (55) und Profi (80) in dieser Reihenfolge', () => {
    expect(BOT_LEVELS).toEqual([
      { level: 'leicht', label: 'Leicht', targetAverage: 24 },
      { level: 'schwer', label: 'Schwer', targetAverage: 55 },
      { level: 'profi', label: 'Profi', targetAverage: 80 },
    ]);
  });

  it.each([
    ['leicht', 24],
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

  it('landet meist bis zu zwei Felder neben der Zahl, selten auch irgendwo', () => {
    const rng = seededRng(11);
    const expected = [-2, -1, 0, 1, 2].map((step) => at(BOARD_ORDER, (step + BOARD_ORDER.length) % BOARD_ORDER.length));
    let near = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i += 1) {
      const r = throwAt(d(20, 3), { targetAverage: 40 }, rng);
      if (r.kind !== 'hit') continue;
      seen.add(r.number);
      if (expected.includes(r.number)) near += 1;
    }
    expect(near / 5000).toBeGreaterThanOrEqual(0.88);
    expect(expected.every((n) => seen.has(n))).toBe(true);
    expect(seen.size).toBeGreaterThan(expected.length);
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
    });

    it('verzieht gelegentlich weiter, aber selten', () => {
      expect(share(dist, 'S18', 'S12')).toBeGreaterThan(0);
      expect(share(dist, 'S18', 'S12')).toBeLessThan(0.08);
    });
  });

  // Schwer und Profi streuen wie Leicht, nur viel seltener: ab und zu zwei Felder daneben oder
  // irgendwo (auch eine niedrige Zahl wie die 3), Schwer selten ganz neben die Scheibe.
  describe.each([
    { level: 'schwer', far: [0.06, 0.1], off: [0.001, 0.01] },
    { level: 'profi', far: [0.02, 0.04], off: [0, 0] },
  ] as const)('Stufe $level streut natürlich', ({ level, far, off }) => {
    const dist = distribution(d(20, 3), botSkillForLevel(level).targetAverage, 101);
    const away = 1 - share(dist, 'T20', 'S20', 'D20', 'S1', 'S5', 'T1', 'T5', 'D1', 'D5', 'MISS');

    it('landet im vorgesehenen Anteil zwei und mehr Felder daneben oder irgendwo', () => {
      expect(away).toBeGreaterThanOrEqual(far[0]);
      expect(away).toBeLessThanOrEqual(far[1]);
    });

    it('trifft auch mal eine niedrige Zahl weit weg (S3)', () => {
      expect(share(dist, 'S3')).toBeGreaterThan(0);
    });

    it('wirft nur im vorgesehenen Anteil neben die Scheibe', () => {
      expect(share(dist, 'MISS')).toBeGreaterThanOrEqual(off[0]);
      expect(share(dist, 'MISS')).toBeLessThanOrEqual(off[1]);
    });

    it('streut auch beim Aufbau-Single (S16) selten irgendwohin', () => {
      const setup = distribution(d(16, 1), botSkillForLevel(level).targetAverage, 108);
      const elsewhere = 1 - share(setup, 'S16', 'T16', 'D16', 'S8', 'S7');
      expect(elsewhere).toBeGreaterThan(0);
      expect(elsewhere).toBeLessThan(0.03);
    });
  });

  it('Profi verfehlt T20 auch in die direkten Nachbarn S1 und S5, öfter als zwei Felder weit', () => {
    const dist = distribution(d(20, 3), botSkillForLevel('profi').targetAverage, 109);
    for (const neighbour of ['S1', 'S5']) {
      expect(share(dist, neighbour), neighbour).toBeGreaterThan(0.01);
      for (const wide of ['S18', 'S12']) {
        expect(share(dist, neighbour), `${neighbour} > ${wide}`).toBeGreaterThan(share(dist, wide));
      }
    }
  });

  // Die Anteile beim Zielen auf ein Triple werden aufaddiert; der Rest geht an die direkten Nachbarn.
  // Summieren sich die übrigen Anteile auf 1 oder mehr, verschwinden S1/S5 – für keinen Average.
  it('lässt bei jedem Average von 20 bis 110 Platz für den Nachbarn im Single', () => {
    const rng = seededRng(110);
    const index20 = BOARD_ORDER.indexOf(20);
    const left = at(BOARD_ORDER, (index20 + BOARD_ORDER.length - 1) % BOARD_ORDER.length);
    const right = at(BOARD_ORDER, index20 + 1);
    for (let average = 20; average <= 110; average += 1) {
      let neighbours = 0;
      for (let i = 0; i < 4000; i += 1) {
        const r = throwAt(d(20, 3), { targetAverage: average }, rng);
        if (r.kind === 'hit' && r.multiplier === 1 && (r.number === left || r.number === right)) neighbours += 1;
      }
      expect(neighbours / 4000, `Ø ${String(average)}`).toBeGreaterThanOrEqual(0.01);
    }
  });

  // Leicht ist ein Anfänger: kaum Triple, kaum Doppel, viel Streuung über die ganze Scheibe.
  describe('Stufe leicht (Anfänger) auf T20', () => {
    const dist = distribution(d(20, 3), botSkillForLevel('leicht').targetAverage, 101);
    const aimed = share(dist, 'T20', 'S20', 'D20');
    const near = share(dist, 'S1', 'S5', 'T1', 'T5', 'D1', 'D5');
    const off = share(dist, 'MISS');

    it('trifft das Triple höchstens in 3 % der Würfe', () => {
      expect(share(dist, 'T20')).toBeGreaterThan(0);
      expect(share(dist, 'T20')).toBeLessThanOrEqual(0.03);
    });

    it('trifft die angepeilte Zahl (jeder Ring) nur in 30 bis 40 %', () => {
      expect(aimed).toBeGreaterThanOrEqual(0.3);
      expect(aimed).toBeLessThanOrEqual(0.4);
    });

    it('landet oft zwei und mehr Felder daneben oder irgendwo auf der Scheibe', () => {
      const elsewhere = 1 - aimed - near - off;
      expect(elsewhere).toBeGreaterThanOrEqual(0.25);
      const numbers = new Set([...dist.keys()].filter((label) => label !== 'MISS').map((label) => label.slice(1)));
      expect(numbers.size).toBeGreaterThanOrEqual(15);
    });

    it('wirft 5 bis 10 % ganz neben die Scheibe', () => {
      expect(off).toBeGreaterThanOrEqual(0.05);
      expect(off).toBeLessThanOrEqual(0.1);
    });

    it('trifft öfter S20 als jeden Nachbarn einzeln', () => {
      expect(share(dist, 'S20')).toBeGreaterThan(share(dist, 'S1'));
      expect(share(dist, 'S20')).toBeGreaterThan(share(dist, 'S5'));
    });

    it('landet so gut wie nie im Doppelring', () => {
      const doubles = [...dist].filter(([label]) => label.startsWith('D') || label === 'BULL');
      expect(doubles.reduce((sum, [, p]) => sum + p, 0)).toBeLessThan(0.01);
    });
  });

  describe.each([
    { level: 'leicht', double: [0.06, 0.08], bull: [0.015, 0.035] },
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

  it.each([80, 110])('Ø %i: auf ein Triple gibt es nie einen Miss', (average) => {
    for (const number of [20, 19, 3]) {
      expect(share(distribution(d(number, 3), average, 102), 'MISS')).toBe(0);
    }
  });

  // Ø 20 liegt unterhalb von Leicht (Anfänger-Streuung): deutlich öfter neben der Scheibe als Ø 35.
  it('Ø 20 (gespeicherter Altwert): 5 bis 12 % ganz neben die Scheibe', () => {
    for (const number of [20, 19, 3]) {
      const miss = share(distribution(d(number, 3), 20, 102), 'MISS');
      expect(miss).toBeGreaterThanOrEqual(0.05);
      expect(miss).toBeLessThanOrEqual(0.12);
    }
  });

  it.each([35])('Ø %i (früheres Leicht): selten ganz neben die Scheibe', (average) => {
    for (const number of [20, 19, 3]) {
      const miss = share(distribution(d(number, 3), average, 102), 'MISS');
      expect(miss).toBeGreaterThan(0);
      expect(miss).toBeLessThan(0.03);
    }
  });

  it('auf ein Doppel: fast immer Treffer, Single innen, außerhalb oder Nachbarn', () => {
    const dist = distribution(d(20, 2), 55, 103);
    for (const label of ['D20', 'S20', 'MISS', 'D1', 'D5', 'S1', 'S5']) {
      expect(share(dist, label), label).toBeGreaterThan(0);
    }
    // Der Rest ist die kleine Streuung irgendwohin auf die Scheibe.
    expect(share(dist, 'D20', 'S20', 'MISS', 'D1', 'D5', 'S1', 'S5')).toBeGreaterThanOrEqual(0.95);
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

/** Nummern aller Darts aus Aufnahmen, die in der Scoring-Phase (Rest > 170) begannen. */
function scoringNumbers(targetAverage: number, legs: number, seed: number): number[] {
  const rng = seededRng(seed);
  const numbers: number[] = [];
  for (let leg = 0; leg < legs; leg += 1) {
    let m = must(newMatch(CONFIG, 1));
    let s = computeState(m);
    while (s.winner === null) {
      const added = addEvent(m, { type: 'dart', dart: botDart(s, 0, CONFIG, { targetAverage }, rng) });
      if (!added.ok) throw new Error('Event');
      m = added.value;
      s = computeState(m);
    }
    for (const visit of s.visits.filter((v) => v.remainingBefore > 170)) {
      for (const dart of visit.darts ?? []) numbers.push(dart.kind === 'miss' ? 0 : dart.number);
    }
  }
  return numbers;
}

const portion = (numbers: readonly number[], ...wanted: number[]): number =>
  numbers.filter((n) => wanted.includes(n)).length / numbers.length;

describe('Abwechslung beim Scoren', () => {
  it.each([
    ['leicht', 0.3],
    ['schwer', 0.5],
  ] as const)('%s wirft über 300 Legs auch spürbar auf die 19 und 18', (level, around20) => {
    const numbers = scoringNumbers(botSkillForLevel(level).targetAverage, 300, 31);
    expect(portion(numbers, 19, 3, 7)).toBeGreaterThanOrEqual(0.1);
    expect(portion(numbers, 19)).toBeGreaterThanOrEqual(0.05);
    expect(portion(numbers, 18, 4)).toBeGreaterThanOrEqual(0.04);
    // Der Anfänger streut über die ganze Scheibe, landet also seltener rund um die 20.
    expect(portion(numbers, 20, 1, 5)).toBeGreaterThanOrEqual(around20);
  });

  it('Leicht wirft nicht nur 20, 19 und 18: viele Darts landen woanders', () => {
    const numbers = scoringNumbers(botSkillForLevel('leicht').targetAverage, 300, 34);
    expect(portion(numbers, 20, 19, 18)).toBeLessThan(0.45);
    expect(new Set(numbers).size).toBe(21);
  });

  it('schwächere Stufen wechseln häufiger von der 20 weg', () => {
    const away = BOT_LEVELS.map((l) => portion(scoringNumbers(l.targetAverage, 200, 32), 19, 3, 7));
    expect(at(away, 0)).toBeGreaterThan(at(away, 1));
    expect(at(away, 1)).toBeGreaterThan(at(away, 2));
    expect(at(away, 2)).toBeGreaterThan(0.02);
  });

  /** Zustand mit `darts` in der laufenden Aufnahme. */
  function midVisit(...darts: Dart[]) {
    let m = must(newMatch(CONFIG, 1));
    for (const dart of darts) {
      const added = addEvent(m, { type: 'dart', dart });
      if (!added.ok) throw new Error('Event');
      m = added.value;
    }
    return computeState(m);
  }

  /** rng nahe 1: kein Ausreißer, kein Kleben; der Wurf landet in der Nachbarschaft des Ziels. */
  const aimedAt = (first: Dart): Set<number> => {
    const rng = seededRng(33);
    const state = midVisit(first);
    const numbers = new Set<number>();
    for (let i = 0; i < 400; i += 1) {
      const dart = botDart(state, 0, CONFIG, { targetAverage: 110 }, rng);
      if (dart.kind === 'hit' && dart.multiplier === 3) numbers.add(dart.number);
    }
    return numbers;
  };

  it.each([
    [19, 19],
    [3, 19],
    [7, 19],
    [18, 18],
    [4, 18],
    [1, 20],
    [12, 20],
  ])('bleibt nach einem ersten Dart in der %i beim Ziel T%i', (first, target) => {
    const hit = aimedAt(d(first, first === target ? 3 : 1));
    expect(hit.has(target)).toBe(true);
    expect([19, 18, 20].filter((n) => n !== target && hit.has(n))).toEqual([]);
  });

  it('bleibt nach einer S20 bei T20', () => {
    const hit = aimedAt(d(20, 1));
    expect(hit.has(20)).toBe(true);
    expect([19, 18].filter((n) => hit.has(n))).toEqual([]);
  });

  /** Anteil der Darts im Bereich der 19 (19, 3, 7) bei vielen Würfen aus `state`. */
  const area19 = (state: ReturnType<typeof midVisit>, targetAverage: number, seed: number): number => {
    const rng = seededRng(seed);
    let n = 0;
    for (let i = 0; i < 4000; i += 1) {
      const dart = botDart(state, 0, CONFIG, { targetAverage }, rng);
      if (dart.kind === 'hit' && [19, 3, 7].includes(dart.number)) n += 1;
    }
    return n / 4000;
  };

  it('Profi wechselt auf T19, wenn ein Dart in T20 steckt (Gruppe blockiert), sonst selten', () => {
    const profi = botSkillForLevel('profi').targetAverage;
    expect(area19(midVisit(d(20, 3)), profi, 35)).toBeGreaterThanOrEqual(0.2);
    expect(area19(midVisit(), profi, 36)).toBeLessThanOrEqual(0.1);
  });

  it('Schwer weicht wegen einer blockierten T20 seltener aus als Profi', () => {
    const schwer = area19(midVisit(d(20, 3)), botSkillForLevel('schwer').targetAverage, 38);
    expect(schwer).toBeGreaterThanOrEqual(0.05);
    expect(schwer).toBeLessThanOrEqual(0.2);
    expect(schwer).toBeLessThan(area19(midVisit(d(20, 3)), botSkillForLevel('profi').targetAverage, 38));
  });

  it.each(['schwer', 'profi'] as const)('%s bleibt nach dem Ausweichen von T20 auf T19 für den Rest der Aufnahme bei T19', (level) => {
    const targetAverage = botSkillForLevel(level).targetAverage;
    // Nach T20 und T19 zielt der dritte Dart auf T19; fast alles landet im Bereich der 19.
    expect(area19(midVisit(d(20, 3), d(19, 3)), targetAverage, 39)).toBeGreaterThanOrEqual(0.85);
  });

  it('Leicht wechselt nicht wegen einer blockierten T20', () => {
    const leicht = botSkillForLevel('leicht').targetAverage;
    expect(area19(midVisit(d(20, 3)), leicht, 37)).toBeLessThan(0.1);
  });

  it('wirft die Gruppe manchmal an dieselbe falsche Stelle', () => {
    const state = midVisit(d(5, 1));
    expect(botDart(state, 0, CONFIG, { targetAverage: 55 }, () => 0)).toEqual(d(5, 1));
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

/** Darts von der ersten Finish-Möglichkeit (Rest mit Checkout-Weg) bis zum Checkout, je Leg. */
function finishPhase(targetAverage: number, legs: number, seed: number): number[] {
  const rng = seededRng(seed);
  const result: number[] = [];
  for (let leg = 0; leg < legs; leg += 1) {
    let m = must(newMatch(CONFIG, 1));
    let s = computeState(m);
    let darts = 0;
    let first = -1;
    while (s.winner === null) {
      const left = (3 - s.currentVisitDarts.length) as 1 | 2 | 3;
      if (first < 0 && suggestCheckout(at(s.remaining, 0), left, 'double') !== null) first = darts;
      const added = addEvent(m, { type: 'dart', dart: botDart(s, 0, CONFIG, { targetAverage }, rng) });
      if (!added.ok) throw new Error('Event');
      m = added.value;
      s = computeState(m);
      darts += 1;
    }
    result.push(darts - first);
  }
  return result;
}

/** Fingerabdruck aller Darts über ganze Legs: ändert sich bei jeder Abweichung im Wurf. */
function fingerprint(targetAverage: number, legs: number, seed: number): string {
  const rng = seededRng(seed);
  let hash = 2166136261;
  let darts = 0;
  for (let leg = 0; leg < legs; leg += 1) {
    let m = must(newMatch(CONFIG, 1));
    let s = computeState(m);
    while (s.winner === null) {
      const dart = botDart(s, 0, CONFIG, { targetAverage }, rng);
      for (const ch of dartLabel(dart)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
      const added = addEvent(m, { type: 'dart', dart });
      if (!added.ok) throw new Error('Event');
      m = added.value;
      s = computeState(m);
      darts += 1;
    }
  }
  return `${String(darts)}:${hash.toString(16)}`;
}

// Andy ist mit Leicht zufrieden: Leicht (und gespeicherte Werte bis Ø 24) werfen exakt wie bisher.
describe('Leicht bleibt unverändert', () => {
  it.each([
    [24, '2743:5352cb46'],
    [20, '3772:7a4a20'],
  ])('Ø %i wirft dieselbe Folge wie bisher', (targetAverage, expected) => {
    expect(fingerprint(targetAverage, 50, 4711)).toBe(expected);
  });
});

describe('Finish-Phase', () => {
  it('Leicht braucht ab der ersten Finish-Möglichkeit im Schnitt mindestens 22 Darts', () => {
    const phase = finishPhase(botSkillForLevel('leicht').targetAverage, 300, 41);
    expect(phase.reduce((a, b) => a + b, 0) / phase.length).toBeGreaterThanOrEqual(22);
    expect(Math.min(...phase)).toBeGreaterThanOrEqual(1);
  });
});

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
