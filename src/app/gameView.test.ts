import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart, type Multiplier } from '../core/dart';
import { DOUBLES_IN_ORDER } from '../core/games/doubles';
import type { GameConfig } from '../core/games/game';
import { storedGame } from '../testing/repositoryContract';
import { buildGameView, describeRecord, formatResult, gameTitle, summarizeGameConfig } from './gameView';
import type { Participant } from './ports';

const players = [{ id: 'p1', name: 'Andy', createdAt: '' }];
const ANDY: Participant = { kind: 'human', playerId: 'p1' };
const BOT: Participant = { kind: 'bot', name: 'Bot (Leicht)', skill: { targetAverage: 24 } };

function hit(number: number, multiplier: Multiplier = 1): Dart {
  const r = createDart(number, multiplier);
  if (!r.ok) throw new Error('Testaufbau');
  return r.value;
}

const DOUBLES: GameConfig = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER };
const CHECK_IN: GameConfig = { type: 'checkIn', target: 16, attempts: 10 };

function view(config: GameConfig, darts: Dart[], participants: Participant[] = [ANDY]) {
  return buildGameView(
    storedGame('g', {
      participants,
      game: { config, playerCount: participants.length, darts },
      eventOrigins: darts.map(() => 'human' as const),
    }),
    players,
  );
}

describe('Titel und Regeln', () => {
  it.each<[GameConfig, string, string]>([
    [{ type: 'aroundTheClock', field: 'any' }, 'Around the Clock', 'Jedes Feld zählt'],
    [{ type: 'aroundTheClock', field: 'double' }, 'Around the Clock', 'Nur Double'],
    [{ type: 'aroundTheClock', field: 'triple' }, 'Around the Clock', 'Nur Triple'],
    [{ type: 'scoring', target: 19, visits: 10 }, 'Punkte-Training', 'Triple 19 · 10 Aufnahmen'],
    [DOUBLES, 'Doppel-Training', 'Der Reihe nach · 3 Darts pro Doppel'],
    [{ ...DOUBLES, order: 'random', dartsPerDouble: 6 }, 'Doppel-Training', 'Zufällig · 6 Darts pro Doppel'],
    [CHECK_IN, 'Check-in-Training', 'D16 · 10 Versuche'],
    [{ ...CHECK_IN, target: 25 }, 'Check-in-Training', 'Bull · 10 Versuche'],
    [{ type: 'bobs27' }, "Bob's 27", 'D1 bis D20 und Bull'],
    [{ type: 'ladder', rounds: 10 }, '121er-Leiter', '10 Versuche'],
    [{ type: 'cricket' }, 'Cricket', '15 bis 20 und Bull'],
  ])('%o', (config, title, summary) => {
    expect(gameTitle(config.type)).toBe(title);
    expect(summarizeGameConfig(config)).toBe(summary);
  });
});

describe('Doppel-Training', () => {
  it('zeigt das Doppel, den wievielten Dart und die Treffer', () => {
    const v = view(DOUBLES, [hit(1, 2), MISS, MISS, hit(2, 2)]);
    expect(v).toMatchObject({ headline: { label: 'Ziel', value: 'D2' }, visit: ['✓'], result: null, breakdown: [] });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Doppel', value: '2/21' },
      { label: 'Dart', value: '2/3' },
      { label: 'Treffer', value: '2' },
      { label: 'Trefferquote', value: '50 %' },
    ]);
  });

  it('ohne Darts gibt es keine Quote; Bull heißt „Bull“', () => {
    const v = view({ ...DOUBLES, order: 'random', sequence: [...DOUBLES_IN_ORDER].reverse() }, []);
    expect(v).toMatchObject({ headline: { value: 'Bull' } });
    expect(v.type !== 'cricket' && v.values.at(-1)).toEqual({ label: 'Trefferquote', value: '—' });
  });

  it('am Ende steht jedes Doppel einzeln', () => {
    const v = view(DOUBLES, [hit(1, 2), hit(1, 2), ...Array.from({ length: 60 }, () => MISS), hit(25, 2)]);
    expect(v).toMatchObject({ over: true, result: 3, headline: { label: 'Treffer', value: '3' } });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Treffer', value: '3' },
      { label: 'Trefferquote', value: '5 %' },
      { label: 'Darts', value: '63' },
    ]);
    const breakdown = v.type === 'cricket' ? [] : v.breakdown;
    expect(breakdown).toHaveLength(21);
    expect(breakdown[0]).toEqual({ label: 'D1', value: '2/3' });
    expect(breakdown[1]).toEqual({ label: 'D2', value: '0/3' });
    expect(breakdown[20]).toEqual({ label: 'Bull', value: '1/3' });
  });
});

describe('Check-in-Training', () => {
  it('zeigt Doppel, Versuch und Quote der fertigen Versuche', () => {
    const v = view(CHECK_IN, [hit(16, 2), MISS, MISS, MISS, MISS, hit(16, 2), MISS]);
    expect(v).toMatchObject({ headline: { label: 'Ziel', value: 'D16' }, visit: ['✗'], result: null, breakdown: [] });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Versuch', value: '4/10' },
      { label: 'Check-ins', value: '2' },
      { label: 'Mit dem 1. Dart', value: '1' },
      { label: 'Quote', value: '67 %' },
    ]);
  });

  it('vor dem ersten fertigen Versuch gibt es keine Quote', () => {
    const v = view(CHECK_IN, [MISS]);
    expect(v.type !== 'cricket' && v.values.at(-1)).toEqual({ label: 'Quote', value: '—' });
  });

  it('am Ende zählen alle Versuche', () => {
    const v = view(CHECK_IN, [...Array.from({ length: 9 }, () => hit(16, 2)), MISS, MISS, MISS]);
    expect(v).toMatchObject({ over: true, result: 9, headline: { label: 'Check-ins', value: '9' } });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Check-ins', value: '9/10' },
      { label: 'Mit dem 1. Dart', value: '9' },
      { label: 'Quote', value: '90 %' },
      { label: 'Darts', value: '12' },
    ]);
  });
});

describe("Bob's 27", () => {
  const misses = (n: number) => Array.from({ length: n }, () => MISS);

  it('zeigt Doppel, Punkte und Trefferquote', () => {
    const v = view({ type: 'bobs27' }, [hit(1, 2), MISS, MISS, hit(2, 2)]);
    expect(v).toMatchObject({ headline: { label: 'Ziel', value: 'D2' }, visit: ['✓'], result: null, breakdown: [] });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Punkte', value: '33' },
      { label: 'Doppel', value: '2/21' },
      { label: 'Treffer', value: '2' },
      { label: 'Trefferquote', value: '50 %' },
    ]);
  });

  it('wer unter null fällt, ist ausgeschieden und sieht, wo', () => {
    const v = view({ type: 'bobs27' }, misses(15));
    expect(v).toMatchObject({
      over: true,
      result: 0,
      heading: 'Ausgeschieden bei D5',
      headline: { label: 'Punkte', value: '0' },
    });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Letztes Doppel', value: 'D5 (5/21)' },
      { label: 'Treffer', value: '0' },
      { label: 'Trefferquote', value: '0 %' },
      { label: 'Darts', value: '15' },
    ]);
    expect(v.type !== 'cricket' && v.breakdown.map((b) => b.label)).toEqual(['D1', 'D2', 'D3', 'D4', 'D5']);
  });

  it('am Ende stehen die Punkte und jedes Doppel', () => {
    const darts = [...Array.from({ length: 20 }, (_, i) => i + 1), 25].flatMap((n) => [hit(n, 2), MISS, MISS]);
    const v = view({ type: 'bobs27' }, darts);
    expect(v).toMatchObject({ over: true, result: 497, heading: 'Geschafft!', headline: { value: '497' } });
    expect(v.type !== 'cricket' && v.breakdown.at(-1)).toEqual({ label: 'Bull', value: '1/3' });
  });
});

describe('121er-Leiter', () => {
  const LADDER: GameConfig = { type: 'ladder', rounds: 5 };
  const CHECK_121 = [hit(20, 3), hit(11, 3), hit(14, 2)];
  const NINE = Array.from({ length: 9 }, () => MISS);
  const values = (v: ReturnType<typeof view>) => (v.type === 'cricket' ? [] : v.values);

  it('zeigt Rest, Versuch, Aufnahme und einen Vorschlag', () => {
    const v = view(LADDER, [hit(20, 3)]);
    expect(v).toMatchObject({ headline: { label: 'Rest', value: '61' }, visit: ['T20'], result: null, breakdown: [] });
    expect(v.type !== 'cricket' && v.suggestion?.split(' ')).toHaveLength(2);
    expect(values(v)).toEqual([
      { label: 'Finish', value: '121' },
      { label: 'Versuch', value: '1/5' },
      { label: 'Aufnahme', value: '1/3' },
      { label: 'Gecheckt', value: '0' },
    ]);
  });

  it('sagt bis zum nächsten Dart, warum der Rest gesprungen ist', () => {
    const toForty = [hit(20, 3), hit(1), hit(20)];
    expect(view(LADDER, toForty)).toMatchObject({ visitEnd: null });
    expect(view(LADDER, [...toForty, hit(20, 3)])).toMatchObject({ visitEnd: 'Bust', headline: { value: '40' } });
    expect(view(LADDER, [...toForty, hit(20, 2)])).toMatchObject({ visitEnd: 'Gecheckt!', headline: { value: '122' } });
    expect(view(LADDER, [...toForty, hit(20, 3), MISS])).toMatchObject({ visitEnd: null });
  });

  it('nennt nach dem ersten Versuch die Quote', () => {
    expect(values(view(LADDER, [...CHECK_121, ...NINE])).at(-1)).toEqual({ label: 'Gecheckt', value: '1 (50 %)' });
  });

  it('ohne möglichen Checkout in dieser Aufnahme gibt es keinen Vorschlag', () => {
    expect(view(LADDER, [MISS])).toMatchObject({ suggestion: '' });
  });

  it('nur die laufende Leiter hat eine Zeile für den Vorschlag', () => {
    expect(view({ type: 'scoring', target: 20, visits: 5 }, [])).toMatchObject({ suggestion: null });
    expect(view(LADDER, Array.from({ length: 45 }, () => MISS))).toMatchObject({ suggestion: null });
  });

  it('richtet den Vorschlag nach dem Lieblingsdoppel', () => {
    // Rest 52, drei Darts in der neuen Aufnahme.
    const stored = storedGame('g', {
      participants: [ANDY],
      game: { config: LADDER, playerCount: 1, darts: [hit(20, 3), hit(9), MISS] },
      eventOrigins: ['human', 'human', 'human'],
    });
    const suggestion = (preferredDouble: number | null) => {
      const v = buildGameView(stored, players, { preferredDouble });
      return v.type === 'cricket' ? null : v.suggestion;
    };
    expect(suggestion(20)).toBe('S12 D20');
    expect(suggestion(16)).toBe('S20 D16');
  });

  it('am Ende steht das höchste Finish', () => {
    const v = view(LADDER, [...CHECK_121, ...NINE, ...NINE, ...NINE, ...NINE]);
    expect(v).toMatchObject({ over: true, result: 121, heading: 'Geschafft!' });
    expect(values(v)).toEqual([
      { label: 'Höchstes Finish', value: '121' },
      { label: 'Gecheckt', value: '1/5' },
      { label: 'Quote', value: '20 %' },
      { label: 'Darts', value: '39' },
    ]);
  });

  it('ohne Checkout gibt es kein höchstes Finish', () => {
    const v = view(LADDER, [...NINE, ...NINE, ...NINE, ...NINE, ...NINE]);
    expect(v).toMatchObject({ result: 0, heading: 'Kein Checkout', headline: { value: '—' } });
  });
});

describe('Ergebnisse in Worten', () => {
  it('Einzahl und Mehrzahl', () => {
    expect(formatResult('doubles', 1)).toBe('1 Treffer');
    expect(formatResult('checkIn', 1)).toBe('1 Check-in');
    expect(formatResult('checkIn', 0)).toBe('0 Check-ins');
    expect(formatResult('scoring', 1)).toBe('1 Punkt');
  });

  it('ein Gleichstand bei 0 ist kein eingestellter Rekord', () => {
    expect(describeRecord('bobs27', 0, 0)).toBe('Dein Rekord bleibt bei 0 Punkten.');
    expect(describeRecord('bobs27', 0, null)).toBe('Dein erstes Ergebnis mit diesen Regeln.');
  });

  it('die Leiter nennt das Finish statt Punkten', () => {
    expect(formatResult('ladder', 124)).toBe('124er-Finish');
    expect(formatResult('ladder', 0)).toBe('Kein Checkout');
    expect(describeRecord('ladder', 124, 122)).toBe('Neuer Rekord! Bisher war es ein 122er-Finish.');
    expect(describeRecord('ladder', 121, 0)).toBe('Neuer Rekord! Bisher hattest du noch keinen Checkout.');
    expect(describeRecord('ladder', 122, 122)).toBe('Rekord eingestellt: 122er-Finish.');
    expect(describeRecord('ladder', 0, 122)).toBe('Dein Rekord bleibt ein 122er-Finish.');
    expect(describeRecord('ladder', 0, 0)).toBe('Auch diesmal kein Checkout.');
    expect(describeRecord('ladder', 0, null)).toBe('Dein erstes Ergebnis mit diesen Regeln.');
  });

  it('Rekord bei Treffern und Check-ins: mehr ist besser', () => {
    expect(describeRecord('doubles', 12, 9)).toBe('Neuer Rekord! Bisher waren es 9 Treffer.');
    expect(describeRecord('doubles', 2, 1)).toBe('Neuer Rekord! Bisher war es 1 Treffer.');
    expect(describeRecord('doubles', 5, 9)).toBe('Dein Rekord bleibt bei 9 Treffern.');
    expect(describeRecord('checkIn', 5, 9)).toBe('Dein Rekord bleibt bei 9 Check-ins.');
    expect(describeRecord('checkIn', 0, 1)).toBe('Dein Rekord bleibt bei 1 Check-in.');
    expect(describeRecord('doubles', 0, 1)).toBe('Dein Rekord bleibt bei 1 Treffer.');
  });
});

describe('Around the Clock', () => {
  it('zeigt Zielfeld, Fortschritt und Treffer der Aufnahme', () => {
    const v = view({ type: 'aroundTheClock', field: 'double' }, [hit(1, 2), MISS]);
    expect(v).toMatchObject({
      type: 'aroundTheClock',
      playerName: 'Andy',
      headline: { label: 'Ziel', value: 'D2' },
      visit: ['✓', '✗'],
      over: false,
      result: null,
    });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Geschafft', value: '1/20' },
      { label: 'Darts', value: '2' },
      { label: 'Trefferquote', value: '50 %' },
    ]);
  });

  it('ohne Darts gibt es noch keine Quote; „jedes Feld“ zeigt nur die Zahl', () => {
    const v = view({ type: 'aroundTheClock', field: 'any' }, []);
    expect(v).toMatchObject({ headline: { value: '1' }, visit: [] });
    expect(v.type !== 'cricket' && v.values[2]).toEqual({ label: 'Trefferquote', value: '—' });
  });

  it('am Ende steht das Ergebnis in Darts', () => {
    const darts = Array.from({ length: 20 }, (_, i) => hit(i + 1, 3));
    expect(view({ type: 'aroundTheClock', field: 'triple' }, darts)).toMatchObject({
      over: true,
      result: 20,
      headline: { label: 'Darts', value: '20' },
    });
  });
});

describe('Punkte-Training', () => {
  it('zeigt Punkte, Aufnahme, Schnitt, Triple-Quote und beste Aufnahme', () => {
    const v = view({ type: 'scoring', target: 20, visits: 5 }, [hit(20, 3), hit(20), hit(5), MISS]);
    expect(v).toMatchObject({ headline: { label: 'Punkte', value: '85' }, visit: ['0'], over: false, result: null });
    expect(v.type !== 'cricket' && v.values).toEqual([
      { label: 'Aufnahme', value: '2/5' },
      { label: 'Ø pro Aufnahme', value: '63.8' },
      { label: 'T20 getroffen', value: '1 (25 %)' },
      { label: 'Beste Aufnahme', value: '85' },
    ]);
  });
});

describe('Cricket', () => {
  it('zeigt Treffer als Zeichen, Punkte und wer dran ist', () => {
    const v = view({ type: 'cricket' }, [hit(20, 3), hit(20), hit(19, 2), hit(18)], [ANDY, BOT]);
    if (v.type !== 'cricket') throw new Error('Cricket erwartet');
    expect(v.currentPlayer).toBe(1);
    expect(v.isBotTurn).toBe(true);
    expect(v.winnerName).toBeNull();
    expect(v.players.map((p) => [p.name, p.isBot, p.points, p.visit])).toEqual([
      ['Andy', false, 20, ['T20', 'S20', 'D19']],
      ['Bot (Leicht)', true, 0, ['S18']],
    ]);
    expect(v.players[0]).toMatchObject({ dartsThrown: 3, closed: 1, marksPerRound: '6.0' });
    expect(v.rows.map((r) => r.label)).toEqual(['20', '19', '18', '17', '16', '15', 'Bull']);
    expect(v.rows[0]).toEqual({ label: '20', marks: [3, 0], dead: false });
    expect(v.rows[1]?.marks).toEqual([2, 0]);
  });

  it('zeigt die laufende Aufnahme, bis zum ersten Dart die des vorigen Spielers', () => {
    const shown = (darts: Dart[]) => {
      const v = view({ type: 'cricket' }, darts, [ANDY, BOT]);
      return v.type === 'cricket' ? v.shownVisit : null;
    };
    expect(shown([])).toEqual({ name: 'Andy', darts: [] });
    expect(shown([hit(20)])).toEqual({ name: 'Andy', darts: ['S20'] });
    expect(shown([hit(20), MISS, hit(19)])).toEqual({ name: 'Andy', darts: ['S20', '0', 'S19'] });
    expect(shown([hit(20), MISS, hit(19), hit(18)])).toEqual({ name: 'Bot (Leicht)', darts: ['S18'] });
    expect(shown([hit(20), MISS, hit(19), hit(18), MISS, MISS])).toEqual({ name: 'Bot (Leicht)', darts: ['S18', '0', '0'] });
  });

  it('markiert Zahlen, die alle zu haben', () => {
    const v = view({ type: 'cricket' }, [hit(20, 3), MISS, MISS, hit(20, 3)], [ANDY, BOT]);
    expect(v.type === 'cricket' && v.rows.map((r) => r.dead)).toEqual([true, false, false, false, false, false, false]);
  });

  it('nennt den Gewinner; der Bot ist dann nicht mehr dran', () => {
    const win = [20, 19, 18].map((n) => hit(n, 3));
    const win2 = [17, 16, 15].map((n) => hit(n, 3));
    const pause = [MISS, MISS, MISS];
    const v = view({ type: 'cricket' }, [...pause, ...win, ...pause, ...win2, ...pause, hit(25, 2), hit(25)], [ANDY, BOT]);
    expect(v).toMatchObject({ over: true, isBotTurn: false, winnerName: 'Bot (Leicht)' });
  });

  it('gelöschte Spieler heißen „Unbekannter Spieler“', () => {
    const v = view({ type: 'cricket' }, [], [{ kind: 'human', playerId: 'weg' }, BOT]);
    expect(v.type === 'cricket' && v.players[0]?.name).toBe('Unbekannter Spieler');
  });
});

describe('describeRecord', () => {
  it.each([
    ['scoring', 600, null, 'Dein erstes Ergebnis. Das ist jetzt dein Rekord.'],
    ['scoring', 600, 550, 'Neuer Rekord! Bisher waren es 550 Punkte.'],
    ['scoring', 550, 550, 'Rekord eingestellt: 550 Punkte.'],
    ['scoring', 500, 550, 'Dein Rekord bleibt bei 550 Punkten.'],
    ['aroundTheClock', 40, 45, 'Neuer Rekord! Bisher waren es 45 Darts.'],
    ['aroundTheClock', 50, 45, 'Dein Rekord bleibt bei 45 Darts.'],
  ] as const)('%s: %d bei Rekord %s', (type, result, record, text) => {
    expect(describeRecord(type, result, record)).toBe(text);
  });
});
