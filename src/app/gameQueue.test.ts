import { describe, expect, it } from 'vitest';
import { MISS, type Dart } from '../core/dart';
import { ds } from '../core/games/testDarts';
import type { GameConfig } from '../core/games/game';
import { seededRng } from '../core/rng';
import { GameService } from './gameService';
import { createInMemoryStore } from './inMemoryRepositories';
import { GameQueue } from './inputQueue';
import type { Participant } from './ports';

const ANDY: Participant = { kind: 'human', playerId: 'p1' };
const BOT: Participant = { kind: 'bot', name: 'Bot', skill: { targetAverage: 55 } };

async function setup(config: GameConfig, participants: Participant[]) {
  const service = new GameService(createInMemoryStore().games, seededRng(1), () => new Date(0), () => 'g');
  if (!(await service.start(config, participants)).ok) throw new Error('Testaufbau');
  const log: string[] = [];
  const queue = new GameQueue({
    size: () => undefined,
    saved: (input, stored) => log.push(`${input.name}:${String(stored.game.darts.length)}`),
    failed: (input) => log.push(`failed ${input.name}`),
    discarded: ({ dropped, undone }, reason) => log.push(`${reason} [${dropped.join(' ')}] [${undone.join(' ')}]`),
  });
  const score = (name: string, dart: Dart = MISS) => {
    queue.push({ kind: 'score', name, label: name, run: () => service.throwDart('g', dart) });
  };
  const undo = () => {
    queue.push({ kind: 'undo', name: 'undo', label: 'undo', run: () => service.undo('g') });
  };
  const idle = async () => {
    for (let i = 0; i < 200 && queue.size > 0; i += 1) await new Promise((r) => setTimeout(r, 0));
  };
  return { log, score, undo, idle };
}

describe('GameQueue', () => {
  it('verwirft Darts, die für den Bot-Zug getippt wurden, und meldet sie', async () => {
    const { log, score, undo, idle } = await setup({ type: 'cricket' }, [ANDY, BOT]);
    for (const n of ['a', 'b', 'c', 'd', 'e']) score(n);
    undo();
    await idle();
    expect(log).toEqual(['a:1', 'b:2', 'c:3', 'botTurn [d] [e]']);
  });

  it('unter Menschen zählen Darts nach der Aufnahme für den Nächsten', async () => {
    const { log, score, idle } = await setup({ type: 'cricket' }, [ANDY, { kind: 'human', playerId: 'p2' }]);
    for (const n of ['a', 'b', 'c', 'd']) score(n);
    await idle();
    expect(log).toEqual(['a:1', 'b:2', 'c:3', 'd:4']);
  });

  it.each([
    ['Bust', 'T20'],
    ['Checkout', 'D20'],
  ])('121er-Leiter: verwirft Tipps nach einem frühen %s und meldet sie, danach geht es weiter', async (_, last) => {
    const { log, score, idle } = await setup({ type: 'ladder', rounds: 5 }, [ANDY]);
    ds(`T20 S1 S20 ${last} S20 S20`).forEach((dart, i) => {
      score(String(i + 1), dart);
    });
    await idle();
    expect(log.slice(-2)).toEqual(['4:4', 'visitEnded [5 6] []']);
    score('neu');
    await idle();
    expect(log.at(-1)).toBe('neu:5');
  });

  it('121er-Leiter: nach einem Bust mit dem dritten Dart gelten Tipps der nächsten Aufnahme', async () => {
    const { log, score, idle } = await setup({ type: 'ladder', rounds: 5 }, [ANDY]);
    ds('T20 S1 S20 0 0 T20 S20').forEach((dart, i) => {
      score(String(i + 1), dart);
    });
    await idle();
    expect(log.slice(-2)).toEqual(['6:6', '7:7']);
  });

  it('verwirft Darts nach dem Spielende', async () => {
    const { log, score, idle } = await setup({ type: 'scoring', target: 20, visits: 5 }, [ANDY]);
    for (let i = 1; i <= 16; i += 1) score(`w${String(i)}`);
    await idle();
    expect(log.slice(-2)).toEqual(['w15:15', 'gameEnded [w16] []']);
  });
});
