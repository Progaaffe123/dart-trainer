import { describe, expect, it } from 'vitest';
import { ds } from '../core/games/testDarts';
import { DOUBLES_IN_ORDER } from '../core/games/doubles';
import type { GameConfig } from '../core/games/game';
import { err, ok } from '../core/result';
import type { X01Event } from '../core/x01/match';
import { createInMemoryStore } from './inMemoryRepositories';
import type { Participant, StoredGame, StoredMatch } from './ports';
import { StatsService, TREND_GAMES, type PlayerOverview } from './statsService';

const ANDY: Participant = { kind: 'human', playerId: 'andy' };
const BOT: Participant = { kind: 'bot', name: 'Bot', skill: { targetAverage: 50 } };

function at(day: number) {
  const time = new Date(Date.UTC(2026, 11, day, 12)).toISOString();
  return { createdAt: time, updatedAt: time, finishedAt: time, abortedAt: null };
}

/** 301 in 7 Darts: 180, 81, Checkout auf D20. */
const WIN = 'T20 T20 T20 T20 S20 S1 D20';

function storedMatch(day: number, events: X01Event[], change: Partial<StoredMatch> = {}): StoredMatch {
  return {
    schemaVersion: 2,
    id: `m${String(day)}`,
    ...at(day),
    participants: [ANDY],
    match: {
      config: { startScore: 301, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 },
      playerCount: 1,
      events,
    },
    eventOrigins: events.map(() => 'human'),
    ...change,
  };
}

function thrown(labels: string): X01Event[] {
  return ds(labels).map((dart) => ({ type: 'dart', dart }));
}

function storedGame(day: number, config: GameConfig, labels: string, change: Partial<StoredGame> = {}): StoredGame {
  const darts = ds(labels);
  return {
    schemaVersion: 1,
    id: `g${String(day)}`,
    ...at(day),
    participants: [ANDY],
    game: { config, playerCount: 1, darts },
    eventOrigins: darts.map(() => 'human'),
    ...change,
  };
}

async function setup(matches: StoredMatch[], games: StoredGame[] = []) {
  const store = createInMemoryStore();
  for (const m of matches) expect((await store.matches.save(m)).ok).toBe(true);
  for (const g of games) expect((await store.games.save(g)).ok).toBe(true);
  return { store, service: new StatsService(store.matches, store.games) };
}

async function overview(matches: StoredMatch[], games: StoredGame[] = []): Promise<PlayerOverview> {
  const { service } = await setup(matches, games);
  const r = await service.overview('andy');
  if (!r.ok) throw new Error('Testaufbau');
  return r.value;
}

const SCORING: GameConfig = { type: 'scoring', target: 20, visits: 5 };
const ONES = Array.from({ length: 15 }, () => 'S1').join(' ');
const TWENTIES = Array.from({ length: 15 }, () => 'S20').join(' ');

describe('StatsService', () => {
  it('ist ohne Spiele leer', async () => {
    const o = await overview([]);
    expect(o).toMatchObject({ games: 0, skipped: 0, doubles: [], records: [], bests: [] });
    expect(o.average).toEqual({ overall: null, points: [] });
    expect(o.checkoutRate).toEqual({ overall: null, points: [] });
    expect(o.hits.all.darts).toBe(0);
  });

  it('fasst Treffer zusammen, getrennt nach Spielart und nur vom gewählten Spieler', async () => {
    const cricket = storedGame(3, { type: 'cricket' }, '', {
      participants: [BOT, ANDY],
      game: {
        config: { type: 'cricket' },
        playerCount: 2,
        darts: ds(`0 0 0 T20 T19 T18 0 0 0 T17 T16 T15 0 0 0 BULL 25`),
      },
      eventOrigins: ['bot', 'bot', 'bot', 'human', 'human', 'human', 'bot', 'bot', 'bot', 'human', 'human', 'human', 'bot', 'bot', 'bot', 'human', 'human'],
    });
    const other = storedGame(4, SCORING, ONES, { participants: [{ kind: 'human', playerId: 'bea' }] });
    const o = await overview([storedMatch(1, thrown(WIN))], [storedGame(2, SCORING, TWENTIES), cricket, other]);
    expect(o.games).toBe(3);
    expect([o.hits.x01.darts, o.hits.training.darts, o.hits.cricket.darts, o.hits.all.darts]).toEqual([7, 15, 8, 30]);
    expect(o.hits.cricket.misses.count).toBe(0);
  });

  it('zeigt Average und Checkout-Quote im Verlauf, ältestes Spiel zuerst', async () => {
    const o = await overview([
      storedMatch(2, thrown(WIN)),
      storedMatch(1, thrown('T20 T20 T20 T20 S20 S1 0 0 0 D20')),
    ]);
    expect(o.average.points.map((p) => p.date)).toEqual(['2026-12-01T12:00:00.000Z', '2026-12-02T12:00:00.000Z']);
    expect(o.average.points[0]?.value).toBeCloseTo(90.3);
    expect(o.average.points[1]?.value).toBeCloseTo(129);
    // Gesamt über alle Darts, nicht der Mittelwert der Spiele: 602 Punkte mit 17 Darts.
    expect(o.average.overall).toBeCloseTo((602 / 17) * 3);
    expect(o.checkoutRate.points.map((p) => p.value)).toEqual([0.25, 1]);
    expect(o.checkoutRate.overall).toBeCloseTo(2 / 5);
  });

  it('lässt Spiele ohne Checkout-Versuch aus dessen Verlauf', async () => {
    const lost = storedMatch(1, thrown('S1 S1 S1 T20 T20 T20 S1 S1 S1 T20 S20 S1 S1 S1 S1 D20'), {
      participants: [ANDY, BOT],
    });
    const o = await overview([{ ...lost, match: { ...lost.match, playerCount: 2 } }]);
    expect(o.average.points).toHaveLength(1);
    expect(o.checkoutRate).toEqual({ overall: null, points: [] });
  });

  it('nennt die Bestwerte; das beste Leg je Startpunktzahl, weil 301 und 501 nicht vergleichbar sind', async () => {
    const long = storedMatch(2, thrown('T20 T20 T20 T20 T20 T20 T20 T19 D12'));
    const o = await overview([
      storedMatch(1, thrown(WIN)),
      { ...long, match: { ...long.match, config: { ...long.match.config, startScore: 501 } } },
      storedMatch(3, thrown('S20 S20 S20 T20 T20 T20 S1 S20 D20')),
    ]);
    expect(o.bests).toEqual([
      { label: 'Höchste Aufnahme', value: '180' },
      { label: 'Höchstes Finish', value: '141' },
      { label: 'Bester 3-Dart-Ø', value: '167.0' },
      { label: 'Höchster Ø bis 100 (Leg)', value: '167.0' },
      { label: 'Bestes Leg 301', value: '7 Darts' },
      { label: 'Bestes Leg 501', value: '9 Darts' },
      { label: '180', value: '4×' },
      { label: '140–179', value: '1×' },
      { label: '100–139', value: '0×' },
      { label: '60–99', value: '3×' },
    ]);
  });

  it('zählt Siege mit Single-Out nicht zur Checkout-Quote: Dort gibt es keine Versuche auf Doppel', async () => {
    const single = storedMatch(2, thrown(WIN));
    const o = await overview([
      storedMatch(1, thrown('T20 T20 T20 T20 S20 S1 0 0 0 D20')),
      { ...single, match: { ...single.match, config: { ...single.match.config, outMode: 'single' } } },
    ]);
    expect(o.checkoutRate.overall).toBe(0.25);
    expect(o.checkoutRate.points).toHaveLength(1);
  });

  it('begrenzt den Verlauf auf die letzten Spiele, der Gesamtwert zählt alle', async () => {
    const matches = Array.from({ length: TREND_GAMES + 1 }, (_, i) => storedMatch(i + 1, thrown(WIN)));
    const o = await overview(matches);
    expect(o.average.points).toHaveLength(TREND_GAMES);
    expect(o.average.points[0]?.date).toBe(matches[1]?.finishedAt);
    expect(o.games).toBe(TREND_GAMES + 1);
  });

  it('zählt Doppel aus X01 und Training zusammen', async () => {
    const order: GameConfig = { type: 'checkIn', target: 20, attempts: 10 };
    const o = await overview(
      [storedMatch(1, thrown(WIN))],
      [storedGame(2, order, Array.from({ length: 10 }, () => '0 0 0').join(' '))],
    );
    expect(o.doubles).toEqual([{ label: 'D20', hits: 1, darts: 31, rate: 1 / 31, share: '3 %' }]);
  });

  it('nennt je Training und Regeln den Rekord, auch bei ausgeloster Reihenfolge nur einmal', async () => {
    const doubles = (sequence: readonly number[]): GameConfig => ({
      type: 'doubles',
      order: 'random',
      dartsPerDouble: 3,
      sequence,
    });
    const reversed = [...DOUBLES_IN_ORDER].reverse();
    const misses = Array.from({ length: 62 }, () => '0').join(' ');
    const o = await overview(
      [],
      [
        storedGame(1, SCORING, ONES),
        storedGame(2, SCORING, TWENTIES),
        storedGame(3, { ...SCORING, target: 19 }, ONES),
        storedGame(4, doubles(DOUBLES_IN_ORDER), `${misses} 0`),
        storedGame(5, doubles(reversed), `BULL ${misses}`),
      ],
    );
    expect(o.records).toEqual([
      { title: 'Doppel-Training', rules: 'Zufällig · 3 Darts pro Doppel', result: '1 Treffer' },
      { title: 'Punkte-Training', rules: 'Triple 19 · 5 Aufnahmen', result: '15 Punkte' },
      { title: 'Punkte-Training', rules: 'Triple 20 · 5 Aufnahmen', result: '300 Punkte' },
    ]);
  });

  it("wertet Bob's 27 und die 121er-Leiter mit aus", async () => {
    const nine = Array.from({ length: 9 }, () => '0').join(' ');
    const o = await overview(
      [],
      [
        storedGame(1, { type: 'bobs27' }, Array.from({ length: 15 }, () => '0').join(' ')),
        storedGame(2, { type: 'ladder', rounds: 5 }, `T20 T11 D14 ${nine} ${nine} ${nine} ${nine}`),
      ],
    );
    expect(o.records).toEqual([
      { title: '121er-Leiter', rules: '5 Versuche', result: '121er-Finish' },
      { title: "Bob's 27", rules: 'D1 bis D20 und Bull', result: '0 Punkte' },
    ]);
    expect(o.hits.training.darts).toBe(54);
    expect(o.doubles.map((d) => `${d.label} ${String(d.hits)}/${String(d.darts)}`)).toEqual([
      'D1 0/3',
      'D2 0/3',
      'D3 0/3',
      'D4 0/3',
      'D5 0/3',
      'D14 1/1',
    ]);
  });

  it('zählt laufende und abgebrochene Spiele nicht', async () => {
    const o = await overview(
      [storedMatch(1, thrown('S20'), { finishedAt: null })],
      [storedGame(2, SCORING, 'S20', { finishedAt: null, abortedAt: at(2).createdAt })],
    );
    expect(o.games).toBe(0);
    expect(o.hits.all.darts).toBe(0);
  });

  it('meldet nicht lesbare Spiele und Speicherfehler', async () => {
    const { store, service } = await setup([]);
    const skipped = [{ id: 'x', message: 'kaputt' }];
    store.matches.listFinished = () => Promise.resolve(ok({ matches: [], skipped }));
    store.games.listFinished = () => Promise.resolve(ok({ games: [], skipped }));
    expect(await service.overview('andy')).toMatchObject({ ok: true, value: { skipped: 2 } });

    const error = { code: 'UNKNOWN', message: 'Lesefehler.' } as const;
    store.games.listFinished = () => Promise.resolve(err(error));
    expect(await service.overview('andy')).toEqual(err({ code: 'STORAGE', error }));
    store.matches.listFinished = () => Promise.resolve(err(error));
    expect(await service.overview('andy')).toEqual(err({ code: 'STORAGE', error }));
  });
});
