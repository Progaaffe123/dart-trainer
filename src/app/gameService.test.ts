import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart, type Multiplier } from '../core/dart';
import { DOUBLES_IN_ORDER } from '../core/games/doubles';
import type { GameConfig } from '../core/games/game';
import { err } from '../core/result';
import { seededRng } from '../core/rng';
import { GameService } from './gameService';
import { createInMemoryStore } from './inMemoryRepositories';
import type { GameRepository, Participant, StoredGame } from './ports';

const ANDY: Participant = { kind: 'human', playerId: 'andy' };
const BEA: Participant = { kind: 'human', playerId: 'bea' };
const BOT: Participant = { kind: 'bot', name: 'Bot', skill: { targetAverage: 55 } };
const CRICKET: GameConfig = { type: 'cricket' };
const CLOCK: GameConfig = { type: 'aroundTheClock', field: 'any' };
const DOUBLES: GameConfig = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER };
const CHECK_IN: GameConfig = { type: 'checkIn', target: 16, attempts: 10 };
const SCORING: GameConfig = { type: 'scoring', target: 20, visits: 5 };

function hit(number: number, multiplier: Multiplier = 1): Dart {
  const r = createDart(number, multiplier);
  if (!r.ok) throw new Error('Testaufbau');
  return r.value;
}

function setup(games: GameRepository = createInMemoryStore().games) {
  let n = 0;
  let minute = 0;
  const service = new GameService(
    games,
    seededRng(1),
    () => new Date(Date.UTC(2026, 11, 29, 10, (minute += 1))),
    () => `g${String((n += 1))}`,
  );
  const start = async (config: GameConfig, participants: Participant[] = [ANDY]): Promise<StoredGame> => {
    const r = await service.start(config, participants);
    if (!r.ok) throw new Error('Testaufbau: Start');
    return r.value;
  };
  /** Spielt ein Punkte-Training zu Ende; jeder Dart ist ein Single auf `number`. */
  const finishScoring = async (number: number, participant = ANDY, config = SCORING): Promise<StoredGame> => {
    let game = await start(config, [participant]);
    while (game.finishedAt === null) {
      const r = await service.throwDart(game.id, hit(number));
      if (!r.ok) throw new Error('Testaufbau: Wurf');
      game = r.value;
    }
    return game;
  };
  return { games, service, start, finishScoring };
}

describe('GameService.start', () => {
  it('speichert ein neues Spiel sofort', async () => {
    const { service, start } = setup();
    const game = await start(CRICKET, [ANDY, BOT]);
    expect(game).toMatchObject({
      schemaVersion: 1,
      finishedAt: null,
      abortedAt: null,
      participants: [ANDY, BOT],
      game: { config: CRICKET, playerCount: 2, darts: [] },
      eventOrigins: [],
    });
    expect(await service.load(game.id)).toEqual({ ok: true, value: game });
  });

  it.each<[string, GameConfig, Participant[], string]>([
    ['Cricket allein', CRICKET, [ANDY], '2 bis 4 Teilnehmer'],
    ['Cricket zu fünft', CRICKET, [ANDY, BOT, BOT, BOT, BOT], '2 bis 4 Teilnehmer'],
    ['Training zu zweit', CLOCK, [ANDY, BEA], 'allein'],
    ['nur Bots', CRICKET, [BOT, BOT], 'menschlicher Spieler'],
    ['Bot-Stärke', CRICKET, [ANDY, { kind: 'bot', name: 'B', skill: { targetAverage: 5 } }], 'Stärke des Bots'],
    ['leere Kennung', CLOCK, [{ kind: 'human', playerId: ' ' }], 'keine Kennung'],
  ])('lehnt ab: %s', async (_, config, participants, reason) => {
    const r = await setup().service.start(config, participants);
    expect(r).toMatchObject({ ok: false, error: { code: 'INVALID_SETUP' } });
    if (!r.ok && r.error.code === 'INVALID_SETUP') expect(r.error.reason).toContain(reason);
  });
});

describe('Doppel-Training: Reihenfolge', () => {
  const sequenceOf = (g: StoredGame) => (g.game.config.type === 'doubles' ? g.game.config.sequence : []);

  it('„zufällig“ lost bei jedem Start neu aus und speichert die Reihenfolge', async () => {
    const { service, start } = setup();
    const first = await start({ ...DOUBLES, order: 'random' });
    const again = await start(first.game.config);
    expect([...sequenceOf(first)].sort((a, b) => a - b)).toEqual(DOUBLES_IN_ORDER);
    expect(sequenceOf(first)).not.toEqual(DOUBLES_IN_ORDER);
    expect(sequenceOf(again)).not.toEqual(sequenceOf(first));
    expect(await service.load(first.id)).toEqual({ ok: true, value: first });
  });

  it('„der Reihe nach“ bleibt der Reihe nach', async () => {
    const { start } = setup();
    expect(sequenceOf(await start(DOUBLES))).toEqual(DOUBLES_IN_ORDER);
  });
});

describe('GameService: werfen', () => {
  it('Getroffen/Daneben beim Doppel- und Check-in-Training, auch über den Wechsel des Ziels', async () => {
    const { service, start } = setup();
    const { id } = await start(DOUBLES);
    await Promise.all([true, false, true, true].map((hitIt) => service.recordAttempt(id, hitIt)));
    const doubles = await service.load(id);
    expect(doubles.ok && doubles.value.game.darts).toEqual([hit(1, 2), MISS, hit(1, 2), hit(2, 2)]);
    const checkIn = await start(CHECK_IN);
    const r = await service.recordAttempt(checkIn.id, true);
    expect(r.ok && r.value.game.darts).toEqual([hit(16, 2)]);
  });

  it('speichert jeden Dart mit Herkunft', async () => {
    const { service, start } = setup();
    const { id } = await start(CRICKET, [ANDY, BEA]);
    await service.throwDart(id, hit(20, 3));
    const r = await service.load(id);
    expect(r.ok && r.value.game.darts).toEqual([hit(20, 3)]);
    expect(r.ok && r.value.eventOrigins).toEqual(['human']);
  });

  it('meldet einen Speicherfehler und zählt den Dart nicht', async () => {
    const { games, service, start } = setup();
    const { id } = await start(CLOCK);
    const real = games.save.bind(games);
    games.save = () => Promise.resolve(err({ code: 'QUOTA_EXCEEDED', message: 'voll' }));
    expect(await service.throwDart(id, hit(1))).toEqual({
      ok: false,
      error: { code: 'STORAGE', error: { code: 'QUOTA_EXCEEDED', message: 'voll' } },
    });
    games.save = real;
    const r = await service.load(id);
    expect(r.ok && r.value.game.darts).toEqual([]);
  });

  it('nimmt nach dem Ende keine Darts mehr an und setzt den Beendet-Zeitpunkt', async () => {
    const { service, finishScoring } = setup();
    const done = await finishScoring(20);
    expect(done.finishedAt).toBe(done.updatedAt);
    expect(await service.throwDart(done.id, MISS)).toEqual({
      ok: false,
      error: { code: 'GAME', error: { code: 'MATCH_OVER' } },
    });
  });

  it('schnelle Eingaben laufen nacheinander, keine geht verloren', async () => {
    const { service, start } = setup();
    const { id } = await start(CLOCK);
    await Promise.all([service.recordAttempt(id, true), service.recordAttempt(id, true), service.recordAttempt(id, false)]);
    const r = await service.load(id);
    // Die Zielzahl wird erst beim Buchen bestimmt: der zweite Treffer gilt der 2.
    expect(r.ok && r.value.game.darts).toEqual([hit(1), hit(2), MISS]);
  });

  it.each([
    ['double', 2],
    ['triple', 3],
  ] as const)('ein Treffer in der Variante %s zählt als dieses Feld', async (field, multiplier) => {
    const { service, start } = setup();
    const { id } = await start({ type: 'aroundTheClock', field });
    const r = await service.recordAttempt(id, true);
    expect(r.ok && r.value.game.darts).toEqual([hit(1, multiplier)]);
  });

  it('Treffer/Daneben gibt es nur bei Übungen mit festem Ziel', async () => {
    const { service, start } = setup();
    const { id } = await start(SCORING);
    expect(await service.recordAttempt(id, true)).toMatchObject({ ok: false, error: { code: 'INVALID_SETUP' } });
  });

  it('Treffer nach der 20 wird als beendet gemeldet', async () => {
    const { service, start } = setup();
    const { id } = await start(CLOCK);
    for (let i = 0; i < 20; i += 1) await service.recordAttempt(id, true);
    expect(await service.recordAttempt(id, true)).toMatchObject({ ok: false, error: { error: { code: 'MATCH_OVER' } } });
  });
});

describe('GameService: Bot, Rückgängig, Abbrechen', () => {
  async function againstBot() {
    const s = setup();
    const { id } = await s.start(CRICKET, [ANDY, BOT]);
    for (let i = 0; i < 3; i += 1) await s.service.throwDart(id, hit(20));
    return { ...s, id };
  }

  it('der Bot wirft nur, wenn er dran ist, und Menschen nicht für ihn', async () => {
    const { service, id, start } = await againstBot();
    expect(await service.throwDart(id, MISS)).toEqual({ ok: false, error: { code: 'NOT_HUMAN_TURN' } });
    const r = await service.playBotDart(id);
    expect(r.ok && r.value.eventOrigins).toEqual(['human', 'human', 'human', 'bot']);
    const other = await start(CRICKET, [ANDY, BOT]);
    expect(await service.playBotDart(other.id)).toEqual({ ok: false, error: { code: 'NOT_BOT_TURN' } });
    const clock = await start(CLOCK);
    expect(await service.playBotDart(clock.id)).toEqual({ ok: false, error: { code: 'NOT_BOT_TURN' } });
  });

  it('Rückgängig nimmt den letzten eigenen Dart samt Bot-Darts zurück', async () => {
    const { service, id } = await againstBot();
    await service.playBotDart(id);
    await service.playBotDart(id);
    const r = await service.undo(id);
    expect(r.ok && r.value.eventOrigins).toEqual(['human', 'human']);
    expect(r.ok && r.value.game.darts).toHaveLength(2);
  });

  it('Rückgängig ohne eigenen Dart ändert nichts', async () => {
    const { service, start } = setup();
    const game = await start(CRICKET, [ANDY, BOT]);
    expect(await service.undo(game.id)).toEqual({ ok: true, value: game });
  });

  it('Rückgängig nach dem Ende macht das Spiel wieder offen', async () => {
    const { service, finishScoring } = setup();
    const done = await finishScoring(20);
    const r = await service.undo(done.id);
    expect(r.ok && r.value.finishedAt).toBeNull();
    const resumed = await service.resume();
    expect(resumed.ok && resumed.value.game?.id).toBe(done.id);
  });

  it('abgebrochene Spiele werden nicht fortgesetzt und nehmen nichts mehr an, die Darts bleiben', async () => {
    const { service, id } = await againstBot();
    const r = await service.abort(id);
    expect(r.ok && r.value.abortedAt).not.toBeNull();
    expect(r.ok && r.value.game.darts).toHaveLength(3);
    expect(await service.abort(id)).toEqual(r);
    expect(await service.playBotDart(id)).toEqual({ ok: false, error: { code: 'MATCH_ABORTED' } });
    expect(await service.resume()).toEqual({ ok: true, value: { game: null, skipped: [] } });
  });

  it('ein beendetes Spiel lässt sich nicht abbrechen', async () => {
    const { service, finishScoring } = setup();
    const done = await finishScoring(20);
    expect(await service.abort(done.id)).toMatchObject({ ok: false, error: { error: { code: 'MATCH_OVER' } } });
  });
});

describe('GameService.record', () => {
  it('ist ohne Ergebnis leer', async () => {
    expect(await setup().service.record(SCORING, 'andy')).toEqual({ ok: true, value: { best: null, skipped: 0 } });
  });

  it('nennt das beste beendete Ergebnis dieses Spielers mit denselben Regeln', async () => {
    const { service, finishScoring, start } = setup();
    await finishScoring(10);
    await finishScoring(12);
    await finishScoring(11);
    await finishScoring(20, BEA);
    await finishScoring(19, ANDY, { type: 'scoring', target: 19, visits: 5 });
    const open = await start(SCORING);
    await service.throwDart(open.id, hit(20, 3));
    expect(await service.record(SCORING, 'andy')).toEqual({ ok: true, value: { best: 180, skipped: 0 } });
  });

  it('kann das eigene Spiel ausnehmen, um es mit dem bisherigen Rekord zu vergleichen', async () => {
    const { service, finishScoring } = setup();
    await finishScoring(10);
    const now = await finishScoring(12);
    expect(await service.record(SCORING, 'andy', now.id)).toEqual({ ok: true, value: { best: 150, skipped: 0 } });
  });

  it('meldet Speicherfehler und die Zahl nicht lesbarer Ergebnisse', async () => {
    const { games, service } = setup();
    games.listFinished = () => Promise.resolve({ ok: true, value: { games: [], skipped: [{ id: 'x', message: 'kaputt' }] } });
    expect(await service.record(SCORING, 'andy')).toEqual({ ok: true, value: { best: null, skipped: 1 } });
    games.listFinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'weg' }));
    expect(await service.record(SCORING, 'andy')).toMatchObject({ ok: false, error: { code: 'STORAGE' } });
  });
});
