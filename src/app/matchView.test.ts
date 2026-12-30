import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart } from '../core/dart';
import { seededRng } from '../core/rng';
import { addEvent, computeState, type X01Config } from '../core/x01/match';
import { createInMemoryStore } from './inMemoryRepositories';
import { MatchService } from './matchService';
import { buildCheckoutView, buildMatchView, isBotCheckout } from './matchView';
import type { Participant, Player, StoredMatch } from './ports';

const CONFIG: X01Config = {
  startScore: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};
const HUMAN: Participant = { kind: 'human', playerId: 'p1' };
const BOT: Participant = {
  kind: 'bot',
  name: 'Bot (Ø 60)',
  skill: { targetAverage: 60 },
};
const PLAYERS: Player[] = [{ id: 'p1', name: 'Andy', createdAt: '2026-01-01T00:00:00.000Z' }];

function d(n: number, m: 1 | 2 | 3): Dart {
  const r = createDart(n, m);
  if (!r.ok) throw new Error('ungültiger Dart');
  return r.value;
}

async function build(
  participants: Participant[],
  darts: Dart[] = [],
  config: X01Config = CONFIG,
): Promise<{ stored: StoredMatch; service: MatchService }> {
  const store = createInMemoryStore();
  const service = new MatchService(
    store.matches,
    seededRng(3),
    () => new Date('2026-01-01T00:00:00.000Z'),
    () => 'm1',
  );
  const started = await service.start(config, participants);
  if (!started.ok) throw new Error('Start fehlgeschlagen');
  let stored = started.value;
  for (const dart of darts) {
    if (stored.participants[computeState(stored.match).currentPlayer]?.kind === 'bot') {
      // Bot-Darts mit vorgegebenem Feld direkt buchen; throwDart ist Menschen vorbehalten.
      const added = addEvent(stored.match, { type: 'dart', dart });
      if (!added.ok) throw new Error('Wurf fehlgeschlagen');
      stored = { ...stored, match: added.value, eventOrigins: [...stored.eventOrigins, 'bot'] };
      if (!(await store.matches.save(stored)).ok) throw new Error('Speichern fehlgeschlagen');
    } else {
      const r = await service.throwDart('m1', dart);
      if (!r.ok) throw new Error('Wurf fehlgeschlagen');
      stored = r.value;
    }
  }
  return { stored, service };
}

describe('buildMatchView', () => {
  it('liefert Teilnehmer mit Namen, Rest, Legs, Sets und Bot-Kennzeichen', async () => {
    const { stored } = await build([HUMAN, BOT]);
    const v = buildMatchView(stored, PLAYERS);
    expect(v.participants).toEqual([
      {
        name: 'Andy',
        remaining: 501,
        legsWon: 0,
        setsWon: 0,
        average: 0,
        scoringAverage: null,
        isBot: false,
        visitDarts: [],
        visitSum: null,
        visitBust: false,
        dartsInLeg: 0,
      },
      {
        name: 'Bot (Ø 60)',
        remaining: 501,
        legsWon: 0,
        setsWon: 0,
        average: 0,
        scoringAverage: null,
        isBot: true,
        visitDarts: [],
        visitSum: null,
        visitBust: false,
        dartsInLeg: 0,
      },
    ]);
    expect(v.currentPlayer).toBe(0);
    expect(v.isBotTurn).toBe(false);
    expect(v.winnerIndex).toBeNull();
  });

  it('nennt unbekannte Spieler "Unbekannter Spieler"', async () => {
    const { stored } = await build([HUMAN]);
    expect(buildMatchView(stored, []).participants[0]?.name).toBe('Unbekannter Spieler');
  });

  it('zeigt laufende Aufnahme, verbleibende Darts und live-Average', async () => {
    const { stored } = await build([HUMAN, BOT], [d(20, 3), d(20, 3), d(20, 3)]);
    const v = buildMatchView(stored, PLAYERS);
    expect(v.participants[0]?.remaining).toBe(321);
    expect(v.participants[0]?.average).toBe(180);
    expect(v.currentPlayer).toBe(1);
    expect(v.isBotTurn).toBe(true);
    expect(v.currentVisit).toEqual([]);
    expect(v.dartsLeft).toBe(3);
  });

  it('zeigt Darts der laufenden Aufnahme und dartsLeft', async () => {
    const { stored } = await build([HUMAN], [d(20, 3), MISS]);
    const v = buildMatchView(stored, PLAYERS);
    expect(v.currentVisit).toEqual(['T20', 'MISS']);
    expect(v.dartsLeft).toBe(1);
  });

  describe('Aufnahme je Teilnehmer', () => {
    const t20 = d(20, 3);
    const visit = (p: { visitDarts: string[]; visitSum: number | null; visitBust: boolean; dartsInLeg: number }) => ({
      visitDarts: p.visitDarts,
      visitSum: p.visitSum,
      visitBust: p.visitBust,
      dartsInLeg: p.dartsInLeg,
    });
    const visits = (stored: StoredMatch) => buildMatchView(stored, PLAYERS).participants.map(visit);
    const EMPTY = { visitDarts: [], visitSum: null, visitBust: false, dartsInLeg: 0 };

    it('zeigt beim aktiven Spieler die laufende Aufnahme, Miss als 0', async () => {
      const { stored } = await build([HUMAN, BOT], [t20, MISS]);
      expect(visits(stored)).toEqual([{ visitDarts: ['T20', '0'], visitSum: 60, visitBust: false, dartsInLeg: 2 }, EMPTY]);
    });

    it('zeigt bei den anderen die letzte abgeschlossene Aufnahme', async () => {
      const { stored } = await build([HUMAN, BOT], [t20, d(16, 2), d(25, 2)]);
      expect(visits(stored)[0]).toEqual({
        visitDarts: ['T20', 'D16', 'BULL'],
        visitSum: 142,
        visitBust: false,
        dartsInLeg: 3,
      });
    });

    it('leert die Felder, sobald der nächste Zug des Spielers beginnt', async () => {
      const { stored } = await build([HUMAN, BOT], [t20, t20, t20, MISS, MISS, MISS]);
      expect(visits(stored)).toEqual([
        { visitDarts: [], visitSum: null, visitBust: false, dartsInLeg: 3 },
        { visitDarts: ['0', '0', '0'], visitSum: 0, visitBust: false, dartsInLeg: 3 },
      ]);
    });

    it('kennzeichnet einen Bust und zählt seine Darts', async () => {
      const config = { ...CONFIG, startScore: 301 as const };
      const { stored } = await build([HUMAN, BOT], [t20, t20, t20, MISS, MISS, MISS, t20, t20], config);
      expect(visits(stored)[0]).toEqual({ visitDarts: ['T20', 'T20'], visitSum: 120, visitBust: true, dartsInLeg: 5 });
      expect(buildMatchView(stored, PLAYERS).participants[0]?.remaining).toBe(121);
    });

    it('zeigt bei Summeneingabe nur die Summe', async () => {
      const { service } = await build([HUMAN, BOT]);
      const r = await service.enterVisitTotal('m1', 100, 3, 0);
      if (!r.ok) throw new Error('Summe fehlgeschlagen');
      expect(visits(r.value)[0]).toEqual({ visitDarts: [], visitSum: 100, visitBust: false, dartsInLeg: 3 });
    });

    it('zählt die Darts je Leg neu', async () => {
      const config: X01Config = { ...CONFIG, startScore: 301, outMode: 'single', legsToWinSet: 2 };
      // Andy 180, Bot 3x Miss, Andy 121 (Leg gewonnen); Leg 2 beginnt der Bot.
      const darts = [t20, t20, t20, MISS, MISS, MISS, t20, d(19, 3), d(4, 1)];
      const { stored } = await build([HUMAN, BOT], darts, config);
      expect(visits(stored).map((p) => p.dartsInLeg)).toEqual([0, 0]);
      expect(visits(stored)[0]?.visitDarts).toEqual(['T20', 'T19', 'S4']);
    });
  });

  describe('buildCheckoutView', () => {
    const t20 = d(20, 3);
    const config: X01Config = { ...CONFIG, startScore: 301, outMode: 'single', legsToWinSet: 2 };
    // Andy 180 (Rest 121), Ben 3x Miss, Andy T20 T19 S4 (Leg gewonnen).
    const legWon = [t20, t20, t20, MISS, MISS, MISS, t20, d(19, 3), d(4, 1)];

    it('ist null, wenn zuletzt nicht ausgecheckt wurde', async () => {
      for (const darts of [[], [t20], [t20, t20, t20], [...legWon, t20]]) {
        const { stored } = await build([HUMAN, BOT], darts, config);
        expect(buildCheckoutView(stored, PLAYERS)).toBeNull();
      }
    });

    it('zeigt den Stand beim Leg-Gewinn, bevor das nächste Leg beginnt', async () => {
      const { stored } = await build([HUMAN, BOT], legWon, config);
      const v = buildCheckoutView(stored, PLAYERS);
      expect(v?.participants[0]).toMatchObject({
        remaining: 0,
        visitDarts: ['T20', 'T19', 'S4'],
        visitSum: 121,
        visitBust: false,
        dartsInLeg: 6,
        legsWon: 1,
      });
      expect(v?.participants[1]).toMatchObject({ remaining: 301, visitDarts: ['0', '0', '0'], dartsInLeg: 3 });
      expect(v).toMatchObject({ currentPlayer: 0, isBotTurn: false, winnerIndex: null, checkout: null, currentVisit: [] });
    });

    it('zeigt beim Spielgewinn die Gewinner-Aufnahme statt der Zusammenfassung', async () => {
      const { stored } = await build([HUMAN, BOT], legWon, { ...config, legsToWinSet: 1 });
      const v = buildCheckoutView(stored, PLAYERS);
      expect(v?.winnerIndex).toBeNull();
      expect(v?.participants[0]).toMatchObject({ remaining: 0, visitSum: 121 });
    });

    it('zeigt auch einen Checkout per Summeneingabe', async () => {
      const { service } = await build([HUMAN], [t20, t20, t20], config);
      const r = await service.enterVisitTotal('m1', 121, 3, 0);
      if (!r.ok) throw new Error('Summe fehlgeschlagen');
      expect(buildCheckoutView(r.value, PLAYERS)?.participants[0]).toMatchObject({
        remaining: 0,
        visitDarts: [],
        visitSum: 121,
        dartsInLeg: 6,
      });
    });
  });

  describe('isBotCheckout', () => {
    const t20 = d(20, 3);
    const config: X01Config = { ...CONFIG, startScore: 301, outMode: 'single' };

    it('ist false nach dem Checkout eines Menschen und ohne Checkout', async () => {
      const human = await build([HUMAN, BOT], [t20, t20, t20, MISS, MISS, MISS, t20, d(19, 3), d(4, 1)], config);
      expect(isBotCheckout(human.stored)).toBe(false);
      const fresh = await build([BOT, HUMAN], [], config);
      expect(isBotCheckout(fresh.stored)).toBe(false);
    });

    it('ist true direkt nach dem Checkout eines Bots und danach wieder false', async () => {
      const bot = { ...config, legsToWinSet: 2 };
      // Die Darts werden direkt gebucht, der erste Teilnehmer ist der Bot.
      const won = await build([BOT, HUMAN], [t20, t20, t20, MISS, MISS, MISS, t20, d(19, 3), d(4, 1)], bot);
      expect(isBotCheckout(won.stored)).toBe(true);
      const next = await won.service.throwDart('m1', t20);
      if (!next.ok) throw new Error('Wurf fehlgeschlagen');
      expect(isBotCheckout(next.value)).toBe(false);
    });
  });

  describe('Checkout-Vorschlag', () => {
    const t20x3 = [d(20, 3), d(20, 3), d(20, 3)];

    it('liefert Labels für den aktiven Spieler', async () => {
      const { stored } = await build([HUMAN], [...t20x3, ...t20x3]);
      expect(buildMatchView(stored, PLAYERS).participants[0]?.remaining).toBe(141);
      expect(buildMatchView(stored, PLAYERS).checkout).toEqual(['T20', 'T19', 'D12']);
    });

    it('berücksichtigt die verbleibenden Darts der Aufnahme', async () => {
      const { stored } = await build([HUMAN], [...t20x3, ...t20x3, d(20, 3)]);
      expect(buildMatchView(stored, PLAYERS).checkout).toEqual(['T19', 'D12']);
    });

    const to52 = [d(19, 3), d(20, 1), d(12, 1)];

    it('führt einen Menschen mit Lieblingsdoppel auf dieses Doppel', async () => {
      const { stored } = await build([HUMAN], [...t20x3, ...t20x3, ...to52]);
      expect(buildMatchView(stored, PLAYERS).participants[0]?.remaining).toBe(52);
      expect(buildMatchView(stored, PLAYERS, { preferredDouble: 16 }).checkout).toEqual(['S20', 'D16']);
      expect(buildMatchView(stored, PLAYERS, { preferredDouble: null }).checkout).toEqual(['S12', 'D20']);
    });

    it('der Bot bekommt den Vorschlag ohne Lieblingsdoppel', async () => {
      // Der Bot kommt in drei Aufnahmen auf 52, Andy wirft jeweils drei Fehlwürfe.
      const misses = [MISS, MISS, MISS];
      const { stored } = await build([BOT, HUMAN], [...t20x3, ...misses, ...t20x3, ...misses, ...to52, ...misses]);
      const view = buildMatchView(stored, PLAYERS, { preferredDouble: 16 });
      expect(view.isBotTurn).toBe(true);
      expect(view.participants[0]?.remaining).toBe(52);
      expect(view.checkout).toEqual(['S12', 'D20']);
    });

    it('ist null, wenn kein Finish möglich ist', async () => {
      const { stored } = await build([HUMAN], [...t20x3, d(20, 3), d(20, 3), d(16, 2)]);
      // 501 - 180 - 152 = 169
      expect(buildMatchView(stored, PLAYERS).participants[0]?.remaining).toBe(169);
      expect(buildMatchView(stored, PLAYERS).checkout).toBeNull();
    });

    it('schlägt bei Single-Out ebenfalls vor', async () => {
      const { stored } = await build([HUMAN], [...t20x3, ...t20x3], {
        ...CONFIG,
        outMode: 'single',
      });
      expect(buildMatchView(stored, PLAYERS).checkout).not.toBeNull();
    });

    it('ist null und der Sieger gesetzt, wenn das Spiel vorbei ist', async () => {
      const config: X01Config = {
        ...CONFIG,
        startScore: 301,
        outMode: 'single',
      };
      const { stored } = await build([HUMAN], [...t20x3, d(20, 3), d(19, 3), d(4, 1)], config);
      const v = buildMatchView(stored, PLAYERS);
      expect(v.winnerIndex).toBe(0);
      expect(v.checkout).toBeNull();
      expect(v.participants[0]?.setsWon).toBe(1);
    });
  });

  describe('canFinish', () => {
    const t20x3 = [d(20, 3), d(20, 3), d(20, 3)];

    it('ist true, wenn der Rest zu Beginn der Aufnahme mit drei Darts beendbar ist', async () => {
      const { stored } = await build([HUMAN], [...t20x3, ...t20x3]);
      expect(buildMatchView(stored, PLAYERS).canFinish).toBe(true);
    });

    it('ist false bei Rest 501 und bei nicht beendbarem Rest', async () => {
      const fresh = await build([HUMAN]);
      expect(buildMatchView(fresh.stored, PLAYERS).canFinish).toBe(false);
      const { stored } = await build([HUMAN], [...t20x3, d(20, 3), d(20, 3), d(16, 2)]);
      expect(buildMatchView(stored, PLAYERS).canFinish).toBe(false);
    });

    it('bezieht sich auf den Rest zu Beginn der laufenden Aufnahme', async () => {
      // 141 vor der Aufnahme; nach T20 wären es 81 (immer noch beendbar), nach MISS bleibt 141.
      const { stored } = await build([HUMAN], [...t20x3, ...t20x3, d(20, 3)]);
      expect(buildMatchView(stored, PLAYERS).participants[0]?.remaining).toBe(81);
      expect(buildMatchView(stored, PLAYERS).canFinish).toBe(true);
      // 169 zu Beginn nicht beendbar, auch wenn nach einem Dart (T20 -> 109) beendbar
      const mid = await build([HUMAN], [...t20x3, d(20, 3), d(20, 3), d(16, 2), d(20, 3)]);
      expect(buildMatchView(mid.stored, PLAYERS).participants[0]?.remaining).toBe(109);
      expect(buildMatchView(mid.stored, PLAYERS).canFinish).toBe(false);
    });

    it('ist false mit Double-In und frischem Spiel', async () => {
      const { stored } = await build([HUMAN], [], { ...CONFIG, inMode: 'double' });
      expect(buildMatchView(stored, PLAYERS).canFinish).toBe(false);
    });

    it('berücksichtigt den Out-Modus', async () => {
      // Rest 159 ist mit Double-Out nicht, mit Single-Out aber beendbar
      const darts = [...t20x3, d(20, 3), d(20, 3), d(14, 3)];
      const { stored } = await build([HUMAN], darts);
      expect(buildMatchView(stored, PLAYERS).participants[0]?.remaining).toBe(159);
      expect(buildMatchView(stored, PLAYERS).canFinish).toBe(false);
      const single = await build([HUMAN], darts, { ...CONFIG, outMode: 'single' });
      expect(buildMatchView(single.stored, PLAYERS).canFinish).toBe(true);
    });

    it('ist false, wenn das Spiel vorbei ist', async () => {
      const config: X01Config = { ...CONFIG, startScore: 301, outMode: 'single' };
      const { stored } = await build([HUMAN], [...t20x3, d(20, 3), d(19, 3), d(4, 1)], config);
      expect(buildMatchView(stored, PLAYERS).canFinish).toBe(false);
    });
  });

  describe('minCheckoutDarts und outMode', () => {
    const t20x3 = [d(20, 3), d(20, 3), d(20, 3)];
    const to141 = [...t20x3, ...t20x3];

    it('ist null, wenn kein Checkout in dieser Aufnahme möglich ist', async () => {
      const { stored } = await build([HUMAN]);
      expect(buildMatchView(stored, PLAYERS).minCheckoutDarts).toBeNull();
    });

    it.each<[string, Dart[], number]>([
      ['Rest 141: 3 Darts', to141, 3],
      ['Rest 100: 2 Darts', [...to141, d(20, 1), d(20, 1), d(1, 1)], 2],
      ['Rest 30: 1 Dart', [...to141, d(17, 3), d(20, 3), MISS], 1],
    ])('%s', async (_name, darts, expected) => {
      const { stored } = await build([HUMAN], darts);
      expect(buildMatchView(stored, PLAYERS).minCheckoutDarts).toBe(expected);
    });

    it('bezieht sich auf den Rest zu Beginn der laufenden Aufnahme', async () => {
      // 30 vor der Aufnahme (min 1); nach einem Dart wären es 10
      const { stored } = await build([HUMAN], [...to141, d(17, 3), d(20, 3), MISS, d(20, 1)]);
      expect(buildMatchView(stored, PLAYERS).minCheckoutDarts).toBe(1);
    });

    it('übernimmt den Out-Modus aus der Konfiguration', async () => {
      const master = await build([HUMAN], [], { ...CONFIG, outMode: 'master' });
      expect(buildMatchView(master.stored, PLAYERS).outMode).toBe('master');
      const dbl = await build([HUMAN]);
      expect(buildMatchView(dbl.stored, PLAYERS).outMode).toBe('double');
    });
  });

  it('zeigt Sets nur bei Satzspiel', async () => {
    const single = await build([HUMAN]);
    expect(buildMatchView(single.stored, PLAYERS).showSets).toBe(false);
    const sets = await build([HUMAN], [], { ...CONFIG, setsToWinMatch: 2 });
    expect(buildMatchView(sets.stored, PLAYERS).showSets).toBe(true);
  });

  describe('Konfigurationszusammenfassung', () => {
    it.each<[Partial<X01Config>, string]>([
      [{}, '501 · Double-Out · First to 1 Leg'],
      [
        { inMode: 'double', outMode: 'master', legsToWinSet: 3 },
        '501 · Double-In · Master-Out · First to 3 Legs',
      ],
      [
        {
          startScore: 301,
          outMode: 'single',
          setsToWinMatch: 2,
          legsToWinSet: 2,
        },
        '301 · Single-Out · First to 2 Sets (je 2 Legs)',
      ],
    ])('%j', async (patch, expected) => {
      const { stored } = await build([HUMAN], [], { ...CONFIG, ...patch });
      expect(buildMatchView(stored, PLAYERS).configSummary).toBe(expected);
    });
  });

  it('liefert je Teilnehmer den Ø bis 100 ohne die Aufnahmen ab 100 Rest', async () => {
    const config: X01Config = { ...CONFIG, startScore: 301 };
    const t20 = d(20, 3);
    const nil = [MISS, MISS, MISS];
    // Andy 180 (Rest 121), Bot 3x Miss, Andy 60 (61), Bot 3x Miss, Andy 3x Miss ab Rest 61
    const darts = [t20, t20, t20, ...nil, d(20, 1), d(20, 1), d(20, 1), ...nil, ...nil];
    const { stored } = await build([HUMAN, BOT], darts, config);
    const v = buildMatchView(stored, PLAYERS);
    expect(v.participants[0]?.average).toBeCloseTo((240 / 9) * 3);
    expect(v.participants[0]?.scoringAverage).toBe(120);
    expect(v.participants[1]?.scoringAverage).toBe(0);
  });

  it('beginnt den Ø bis 100 in jedem Leg neu und nennt am Ende alle Legs', async () => {
    const config: X01Config = { ...CONFIG, startScore: 301, legsToWinSet: 2 };
    const t20 = d(20, 3);
    const nil = [MISS, MISS, MISS];
    // Leg 1: Andy 180, 81, Checkout auf D20. Leg 2 beginnt der Bot; Andy wirft 60.
    const leg1 = [t20, t20, t20, ...nil, t20, d(20, 1), d(1, 1), ...nil, d(20, 2)];
    const won = (await build([HUMAN, BOT], leg1, config)).stored;
    expect(buildMatchView(won, PLAYERS).participants[0]?.scoringAverage).toBeNull();
    // Direkt nach dem Checkout steht noch das beendete Leg da.
    expect(buildCheckoutView(won, PLAYERS)?.participants[0]?.scoringAverage).toBe(130.5);

    const { stored } = await build([HUMAN, BOT], [...leg1, ...nil, d(20, 1), d(20, 1), d(20, 1)], config);
    const v = buildMatchView(stored, PLAYERS);
    expect(v.participants[0]?.scoringAverage).toBe(60);
    expect(v.legAverages).toEqual([
      { label: 'Leg 1', averages: [130.5, 0] },
      { label: 'Leg 2', averages: [60, 0] },
    ]);
  });

  it('nennt bei mehreren Sets auch den Satz und läuft vor dem ersten Wurf leer', async () => {
    const config: X01Config = { ...CONFIG, setsToWinMatch: 2 };
    const empty = (await build([HUMAN], [], config)).stored;
    expect(buildMatchView(empty, PLAYERS).legAverages).toEqual([]);
    const { stored } = await build([HUMAN], [MISS, MISS, MISS], config);
    expect(buildMatchView(stored, PLAYERS).legAverages).toEqual([{ label: 'Set 1, Leg 1', averages: [0] }]);
  });

  it('berechnet Statistiken je Teilnehmer', async () => {
    const { stored } = await build([HUMAN, BOT], [d(20, 3), d(20, 3), d(20, 3)]);
    const v = buildMatchView(stored, PLAYERS);
    expect(v.stats).toHaveLength(2);
    expect(v.stats[0]?.count180).toBe(1);
  });
});
