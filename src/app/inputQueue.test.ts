import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart } from '../core/dart';
import { err, ok } from '../core/result';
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
    failed: (input, failure, lost, dropped) =>
      log.push(
        `failed ${input.label} ${'error' in failure ? failure.error.code : failure.thrown} lost ${String(lost)}` +
          (dropped.length > 0 ? ` [${dropped.map((d) => d.kind).join(',')}]` : ''),
      ),
    discarded: ({ dropped, undone }, reason) =>
      log.push(`discarded ${reason} [${dropped.join(' ')}] undone [${undone.join(' ')}]`),
  };
  const queue = new InputQueue(report);
  const score = (label: string, dart: Dart = MISS) => ({
    kind: 'score' as const,
    name: label,
    label,
    run: () => service.throwDart('m', dart),
  });
  const undo = () => ({ kind: 'undo' as const, name: 'undo', label: 'undo', run: () => service.undo('m') });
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

  it('startet die nächste Eingabe erst, wenn die langsame vorige erfolgreich fertig ist', async () => {
    const { queue, service } = await setup();
    const loaded = await service.load('m');
    if (!loaded.ok) throw new Error('laden');
    const order: string[] = [];
    let finish: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const fake = (label: string, wait: Promise<void>) => ({
      kind: 'score' as const,
      name: label,
      label,
      run: async () => {
        order.push(`start ${label}`);
        await wait;
        order.push(`ende ${label}`);
        return ok(loaded.value);
      },
    });
    queue.push(fake('a', gate));
    queue.push(fake('b', Promise.resolve()));
    await new Promise((r) => setTimeout(r, 10));
    expect(order).toEqual(['start a']);
    finish();
    await new Promise((r) => setTimeout(r, 10));
    expect(order).toEqual(['start a', 'ende a', 'start b', 'ende b']);
  });

  it('verwirft nach einem Fehler alle weiteren und nennt ihre Anzahl', async () => {
    const { queue, score, undo, idle, results, events } = await setup();
    queue.push(score('a'));
    queue.push({ kind: 'score', name: 'b', label: 'b', run: () => Promise.resolve(err({ code: 'NOT_BOT_TURN' })) });
    queue.push(score('c'));
    queue.push(undo());
    await idle();
    expect(results()).toEqual(['saved a 1', 'failed b NOT_BOT_TURN lost 2 [score,undo]']);
    expect(await events()).toBe(1);
  });

  it('meldet eine Ausnahme wie einen Fehler und nimmt danach neue Eingaben an', async () => {
    const { queue, score, idle, results } = await setup();
    queue.push({ kind: 'score', name: 'a', label: 'a', run: () => Promise.reject(new Error('boom')) });
    queue.push(score('b'));
    await idle();
    queue.push(score('c'));
    await idle();
    expect(results()).toEqual(['failed a boom lost 1 [score]', 'saved c 1']);
  });

  it('verwirft Darts, sobald der Bot am Zug ist, und nennt sie', async () => {
    const { queue, score, idle, results, events } = await setup([HUMAN, BOT]);
    for (const label of ['a', 'b', 'c', 'd', 'e']) queue.push(score(label));
    await idle();
    expect(results()).toEqual(['saved a 1', 'saved b 2', 'saved c 3', 'discarded botTurn [d e] undone []']);
    expect(await events()).toBe(3);
  });

  it('Rückgängig direkt hinter verworfenen Darts nimmt nur den letzten davon zurück', async () => {
    const { queue, score, undo, idle, results, events } = await setup([HUMAN, BOT]);
    for (const label of ['a', 'b', 'c', 'd', 'e']) queue.push(score(label));
    queue.push(undo());
    await idle();
    expect(results().slice(3)).toEqual(['discarded botTurn [d] undone [e]']);
    expect(await events()).toBe(3);
  });

  it('erst das Rückgängig nach dem letzten verworfenen Dart trifft einen gezählten', async () => {
    const { queue, score, undo, idle, results, events } = await setup([HUMAN, BOT]);
    for (const label of ['a', 'b', 'c', 'd']) queue.push(score(label));
    queue.push(undo());
    queue.push(undo());
    queue.push(score('e'));
    await idle();
    expect(results().slice(3)).toEqual(['discarded botTurn [] undone [d]', 'saved undo 2', 'saved e 3']);
    expect(await events()).toBe(3);
  });

  it('behandelt eine Eingabe, die erst beim Speichern auf den Bot-Zug trifft, als verworfen', async () => {
    const { queue, score, idle, results, events } = await setup([BOT, HUMAN]);
    queue.push(score('a'));
    queue.push(score('b'));
    await idle();
    expect(results()).toEqual(['discarded botTurn [a b] undone []']);
    expect(await events()).toBe(0);
  });

  it('nimmt eine so verworfene Eingabe mit dem folgenden Rückgängig zurück', async () => {
    const { queue, score, undo, idle, results } = await setup([BOT, HUMAN]);
    queue.push(score('a'));
    queue.push(undo());
    await idle();
    expect(results()).toEqual(['discarded botTurn [] undone [a]']);
  });

  it('verwirft Darts nach einem Bust mit weniger als drei Darts', async () => {
    const { queue, score, idle, results } = await setup([HUMAN, HUMAN]);
    const throws = [T20, T20, T20, MISS, MISS, MISS, T20, T20];
    throws.forEach((dart, i) => {
      queue.push(score(String(i), dart));
    });
    queue.push(score('zu viel'));
    await idle();
    expect(results().slice(-2)).toEqual(['saved 7 8', 'discarded visitEnded [zu viel] undone []']);
  });

  it('behält nach einem Bust mit dem dritten Dart die Tipps des nächsten Spielers', async () => {
    const { queue, score, idle, results } = await setup([HUMAN, HUMAN]);
    // Rest 121: Miss, T20, T20 -> Rest 1 = Bust mit dem dritten Dart.
    const throws = [T20, T20, T20, MISS, MISS, MISS, MISS, T20, T20];
    throws.forEach((dart, i) => {
      queue.push(score(String(i), dart));
    });
    queue.push(score('Ben'));
    await idle();
    expect(results().slice(-2)).toEqual(['saved 8 9', 'saved Ben 10']);
  });

  it('verwirft nach einer normal beendeten Aufnahme nichts: der nächste Spieler ist dran', async () => {
    const { queue, score, idle, results } = await setup([HUMAN, HUMAN]);
    for (const label of ['a', 'b', 'c', 'd']) queue.push(score(label));
    await idle();
    expect(results()).toEqual(['saved a 1', 'saved b 2', 'saved c 3', 'saved d 4']);
  });
});
