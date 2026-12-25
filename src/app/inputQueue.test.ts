import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart } from '../core/dart';
import { err } from '../core/result';
import { seededRng } from '../core/rng';
import type { X01Config } from '../core/x01/match';
import { InputQueue, type QueueReport } from './inputQueue';
import { createInMemoryStore } from './inMemoryRepositories';
import { MatchService } from './matchService';
import type { Participant } from './ports';

const CONFIG: X01Config = {
  startScore: 301,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};
const HUMAN: Participant = { kind: 'human', playerId: 'p1' };
const BOT: Participant = { kind: 'bot', name: 'Bot', skill: { targetAverage: 55 } };

const t20Dart = createDart(20, 3);
if (!t20Dart.ok) throw new Error('ungültiger Dart');
const T20: Dart = t20Dart.value;

async function setup(participants: Participant[] = [HUMAN]) {
  const store = createInMemoryStore();
  const service = new MatchService(
    store.matches,
    seededRng(1),
    () => new Date(0),
    () => 'm',
  );
  const started = await service.start(CONFIG, participants);
  if (!started.ok) throw new Error('Start');
  const log: string[] = [];
  const report: QueueReport = {
    size: (n) => log.push(`size ${String(n)}`),
    saved: (input, stored) => log.push(`saved ${input.label} ${String(stored.match.events.length)}`),
    failed: (input, failure, lost) =>
      log.push(
        `failed ${input.label} ${'error' in failure ? failure.error.code : failure.thrown} lost ${String(lost)}`,
      ),
    discarded: (count, reason) => log.push(`discarded ${String(count)} ${reason}`),
  };
  const queue = new InputQueue(report);
  const score = (label: string, dart: Dart = MISS) => ({
    kind: 'score' as const,
    label,
    run: () => service.throwDart('m', dart),
  });
  const undo = () => ({ kind: 'undo' as const, label: 'undo', run: () => service.undo('m') });
  const events = async (): Promise<number> => {
    const r = await service.load('m');
    if (!r.ok) throw new Error('laden');
    return r.value.match.events.length;
  };
  /** Wartet, bis die Warteschlange leer ist. */
  const idle = async () => {
    for (let i = 0; i < 100 && queue.size > 0; i += 1) await new Promise((r) => setTimeout(r, 0));
  };
  const results = () => log.filter((l) => !l.startsWith('size'));
  return { queue, service, log, results, score, undo, events, idle };
}

describe('InputQueue', () => {
  it('führt alle Eingaben nacheinander in der Reihenfolge aus und meldet die Länge', async () => {
    const { queue, score, idle, log } = await setup();
    queue.push(score('a'));
    queue.push(score('b'));
    queue.push(score('c'));
    expect(queue.size).toBe(3);
    await idle();
    expect(log).toEqual([
      'size 1',
      'size 2',
      'size 3',
      'saved a 1',
      'size 2',
      'saved b 2',
      'size 1',
      'saved c 3',
      'size 0',
    ]);
  });

  it('startet die nächste Eingabe erst, wenn die vorige fertig ist', async () => {
    const { queue, idle } = await setup();
    const order: string[] = [];
    const slow = (label: string, ms: number) => ({
      kind: 'score' as const,
      label,
      run: async () => {
        order.push(`start ${label}`);
        await new Promise((r) => setTimeout(r, ms));
        order.push(`ende ${label}`);
        return err({ code: 'NOT_BOT_TURN' as const });
      },
    });
    queue.push(slow('a', 5));
    queue.push(slow('b', 0));
    await new Promise((r) => setTimeout(r, 20));
    await idle();
    expect(order).toEqual(['start a', 'ende a']);
  });

  it('verwirft nach einem Fehler alle weiteren und nennt ihre Anzahl', async () => {
    const { queue, score, undo, idle, results, events } = await setup();
    queue.push(score('a'));
    queue.push({ kind: 'score', label: 'b', run: () => Promise.resolve(err({ code: 'NOT_BOT_TURN' })) });
    queue.push(score('c'));
    queue.push(undo());
    await idle();
    expect(results()).toEqual(['saved a 1', 'failed b NOT_BOT_TURN lost 2']);
    expect(await events()).toBe(1);
  });

  it('meldet eine Ausnahme wie einen Fehler und nimmt danach neue Eingaben an', async () => {
    const { queue, score, idle, results } = await setup();
    queue.push({ kind: 'score', label: 'a', run: () => Promise.reject(new Error('boom')) });
    queue.push(score('b'));
    await idle();
    queue.push(score('c'));
    await idle();
    expect(results()).toEqual(['failed a boom lost 1', 'saved c 1']);
  });

  it('verwirft Darts, sobald der Bot am Zug ist, führt ein späteres Rückgängig aber aus', async () => {
    const { queue, score, undo, idle, results, events } = await setup([HUMAN, BOT]);
    for (const label of ['a', 'b', 'c', 'd', 'e']) queue.push(score(label));
    queue.push(undo());
    await idle();
    expect(results()).toEqual(['saved a 1', 'saved b 2', 'saved c 3', 'discarded 2 botTurn', 'saved undo 2']);
    expect(await events()).toBe(2);
  });

  it('verwirft Darts nach einem Bust', async () => {
    const { queue, score, idle, results } = await setup([HUMAN, HUMAN]);
    const throws = [T20, T20, T20, MISS, MISS, MISS, T20, T20];
    throws.forEach((dart, i) => {
      queue.push(score(String(i), dart));
    });
    queue.push(score('zu viel'));
    await idle();
    expect(results().slice(-2)).toEqual(['saved 7 8', 'discarded 1 visitEnded']);
  });

  it('verwirft nach einer normal beendeten Aufnahme nichts: der nächste Spieler ist dran', async () => {
    const { queue, score, idle, results } = await setup([HUMAN, HUMAN]);
    for (const label of ['a', 'b', 'c', 'd']) queue.push(score(label));
    await idle();
    expect(results()).toEqual(['saved a 1', 'saved b 2', 'saved c 3', 'saved d 4']);
  });
});
