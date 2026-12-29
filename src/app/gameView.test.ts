import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart, type Multiplier } from '../core/dart';
import type { GameConfig } from '../core/games/game';
import { storedGame } from '../testing/repositoryContract';
import { buildGameView, describeRecord, gameTitle, summarizeGameConfig } from './gameView';
import type { Participant } from './ports';

const players = [{ id: 'p1', name: 'Andy', createdAt: '' }];
const ANDY: Participant = { kind: 'human', playerId: 'p1' };
const BOT: Participant = { kind: 'bot', name: 'Bot (Leicht)', skill: { targetAverage: 24 } };

function hit(number: number, multiplier: Multiplier = 1): Dart {
  const r = createDart(number, multiplier);
  if (!r.ok) throw new Error('Testaufbau');
  return r.value;
}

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
    [{ type: 'cricket' }, 'Cricket', '15 bis 20 und Bull'],
  ])('%o', (config, title, summary) => {
    expect(gameTitle(config.type)).toBe(title);
    expect(summarizeGameConfig(config)).toBe(summary);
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
