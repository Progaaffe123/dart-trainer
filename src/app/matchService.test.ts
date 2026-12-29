import { describe, expect, it } from 'vitest';
import { createDart, MISS, type Dart } from '../core/dart';
import { err, ok, type Result } from '../core/result';
import { seededRng } from '../core/rng';
import { computeState, type X01Config } from '../core/x01/match';
import { describeAppError, type AppError } from './appError';
import { createInMemoryStore } from './inMemoryRepositories';
import { MatchService } from './matchService';
import type { MatchRepository, Participant, StorageError, StoredMatch } from './ports';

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
  name: 'Bot',
  skill: { targetAverage: 60 },
};

function d(number: number, multiplier: 1 | 2 | 3): Dart {
  const r = createDart(number, multiplier);
  if (!r.ok) throw new Error('ungültiger Test-Dart');
  return r.value;
}

function unwrap<T, E>(r: Result<T, E>): T {
  if (!r.ok) throw new Error(`unerwarteter Fehler: ${JSON.stringify(r.error)}`);
  return r.value;
}

function expectError<T>(r: Result<T, AppError>): AppError {
  if (r.ok) throw new Error('Fehler erwartet');
  return r.error;
}

function setup(repoWrap?: (r: MatchRepository) => MatchRepository) {
  const store = createInMemoryStore();
  const repo = repoWrap ? repoWrap(store.matches) : store.matches;
  let n = 0;
  let tick = 0;
  const service = new MatchService(
    repo,
    seededRng(7),
    () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)),
    () => `m${String(++n)}`,
  );
  return { service, store: store.matches };
}

const failingSave = (r: MatchRepository): MatchRepository => ({
  ...r,
  save: () => Promise.resolve(err<StorageError>({ code: 'QUOTA_EXCEEDED', message: 'Speicher voll' })),
});

async function startMatch(
  service: MatchService,
  participants: Participant[],
  config: X01Config = CONFIG,
): Promise<StoredMatch> {
  return unwrap(await service.start(config, participants));
}

describe('start', () => {
  it('speichert ein neues Match mit leeren Ereignissen', async () => {
    const { service, store } = setup();
    const m = await startMatch(service, [HUMAN, BOT]);
    expect(m.id).toBe('m1');
    expect(m.finishedAt).toBeNull();
    expect(m.schemaVersion).toBe(2);
    expect(m.abortedAt).toBeNull();
    expect(m.match.events).toEqual([]);
    expect(m.eventOrigins).toEqual([]);
    expect(m.createdAt).toBe(m.updatedAt);
    expect(unwrap(await store.get('m1'))).toEqual(m);
  });

  const invalid: [string, Participant[]][] = [
    ['keine Teilnehmer', []],
    ['fünf Teilnehmer', [HUMAN, HUMAN, HUMAN, HUMAN, HUMAN]],
    ['leere playerId', [{ kind: 'human', playerId: '  ' }]],
    ['ungültiger Bot', [{ kind: 'bot', name: 'x', skill: { targetAverage: 500 } }]],
  ];
  it.each(invalid)('lehnt %s ab', async (_n, participants) => {
    const { service, store } = setup();
    const e = expectError(await service.start(CONFIG, participants));
    expect(e.code).toBe('INVALID_SETUP');
    expect(unwrap(await store.findUnfinished()).match).toBeNull();
  });

  it.each([
    [{ ...CONFIG, legsToWinSet: 0 }],
    [{ ...CONFIG, setsToWinMatch: 0 }],
    [{ ...CONFIG, startScore: 400 as 501 }],
  ])('lehnt ungültige Konfiguration ab', async (config) => {
    const { service } = setup();
    const e = expectError(await service.start(config, [HUMAN]));
    expect(e.code).toBe('INVALID_SETUP');
    expect(describeAppError(e)).not.toBe('');
  });

  it('meldet Speicherfehler', async () => {
    const { service } = setup(failingSave);
    const e = expectError(await service.start(CONFIG, [HUMAN]));
    expect(e.code).toBe('STORAGE');
  });
});

describe('throwDart', () => {
  it('speichert vor der Rückgabe und führt eventOrigins parallel', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN, BOT]);
    const r = unwrap(await service.throwDart('m1', d(20, 3)));
    expect(r.match.events).toHaveLength(1);
    expect(r.eventOrigins).toEqual(['human']);
    const saved = unwrap(await store.get('m1'));
    expect(saved).toEqual(r);
    expect(saved.updatedAt > saved.createdAt).toBe(true);
  });

  it('meldet Spielfehler als GAME', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN]);
    const e = expectError(await service.enterVisitTotal('m1', 999, 3, 0));
    expect(e.code).toBe('GAME');
    expect(describeAppError(e)).toMatch(/Punkt|Summe|Aufnahme/);
  });

  it('meldet unbekanntes Match als STORAGE', async () => {
    const { service } = setup();
    const e = expectError(await service.throwDart('fehlt', MISS));
    expect(e).toMatchObject({ code: 'STORAGE', error: { code: 'NOT_FOUND' } });
  });

  it('Speicherfehler: STORAGE mit deutscher Meldung, Repo unverändert', async () => {
    let failing = false;
    const { service, store } = setup((r) => ({
      ...r,
      save: (m) =>
        failing
          ? Promise.resolve(
              err<StorageError>({
                code: 'QUOTA_EXCEEDED',
                message: 'Speicher voll',
              }),
            )
          : r.save(m),
    }));
    await startMatch(service, [HUMAN]);
    failing = true;
    const e = expectError(await service.throwDart('m1', d(20, 1)));
    expect(e.code).toBe('STORAGE');
    expect(describeAppError(e)).toContain('Speicher voll');
    expect(unwrap(await store.get('m1')).match.events).toEqual([]);
  });

  it('verarbeitet zwei ungewartete Aufrufe der Reihe nach', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN]);
    const [a, b] = await Promise.all([service.throwDart('m1', d(20, 1)), service.throwDart('m1', d(5, 1))]);
    expect(a.ok && b.ok).toBe(true);
    const saved = unwrap(await store.get('m1'));
    expect(saved.match.events).toEqual([
      { type: 'dart', dart: d(20, 1) },
      { type: 'dart', dart: d(5, 1) },
    ]);
    expect(saved.eventOrigins).toEqual(['human', 'human']);
  });

  it('die Warteschlange läuft nach einem Fehler weiter', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN]);
    const [a, b] = await Promise.all([service.throwDart('fehlt', MISS), service.throwDart('m1', MISS)]);
    expect(a.ok).toBe(false);
    expect(b.ok).toBe(true);
  });

  it('setzt finishedAt beim Matchende', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN], {
      ...CONFIG,
      startScore: 301,
      outMode: 'single',
    });
    const first = unwrap(await service.enterVisitTotal('m1', 180, 3, 0));
    expect(first.finishedAt).toBeNull();
    const last = unwrap(await service.enterVisitTotal('m1', 121, 3, 1));
    expect(computeState(last.match).winner).toBe(0);
    expect(last.finishedAt).toBe(last.updatedAt);
    expect(unwrap(await store.get('m1')).finishedAt).not.toBeNull();
  });
});

describe('Eingaben eines Menschen, während der Bot am Zug ist', () => {
  it.each([
    ['ein Dart', (s: MatchService) => s.throwDart('m1', d(20, 1))],
    ['eine Summe', (s: MatchService) => s.enterVisitTotal('m1', 60, 3, 0)],
  ])('%s wird abgelehnt und nicht gespeichert', async (_name, enter) => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN, BOT]);
    unwrap(await service.enterVisitTotal('m1', 60, 3, 0));
    const before = unwrap(await store.get('m1'));
    expect(expectError(await enter(service))).toEqual({ code: 'NOT_HUMAN_TURN' });
    expect(unwrap(await store.get('m1'))).toEqual(before);
  });
});

describe('enterVisitTotal', () => {
  it('speichert die Summe als menschliches Ereignis', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN, BOT]);
    const r = unwrap(await service.enterVisitTotal('m1', 60, 3, 0));
    expect(r.match.events).toEqual([{ type: 'visitTotal', total: 60, dartsThrown: 3, dartsAtDouble: 0 }]);
    expect(r.eventOrigins).toEqual(['human']);
  });
});

describe('playBotDart', () => {
  /** Wirft Bot-Darts, bis der Bot nicht mehr am Zug ist. */
  async function botVisit(service: MatchService): Promise<StoredMatch> {
    let r = unwrap(await service.playBotDart('m1'));
    for (let i = 0; i < 2 && computeState(r.match).currentVisitDarts.length > 0; i++) {
      r = unwrap(await service.playBotDart('m1'));
    }
    return r;
  }

  it('lehnt ab, wenn ein Mensch am Zug ist', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN, BOT]);
    expect(expectError(await service.playBotDart('m1'))).toEqual({ code: 'NOT_BOT_TURN' });
  });

  it('lehnt ab, wenn das Match beendet ist', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN, BOT], { ...CONFIG, startScore: 301, outMode: 'single' });
    unwrap(await service.enterVisitTotal('m1', 180, 3, 0));
    await botVisit(service);
    unwrap(await service.enterVisitTotal('m1', 121, 3, 1));
    expect(expectError(await service.playBotDart('m1'))).toEqual({ code: 'NOT_BOT_TURN' });
  });

  it('meldet ein unbekanntes Match', async () => {
    const { service } = setup();
    expect(expectError(await service.playBotDart('fehlt')).code).toBe('STORAGE');
  });

  it('wirft genau einen Dart, speichert ihn mit Ursprung bot und gibt das Match zurück', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN, BOT]);
    unwrap(await service.enterVisitTotal('m1', 60, 3, 0));
    const r = unwrap(await service.playBotDart('m1'));
    expect(r.match.events).toHaveLength(2);
    expect(r.eventOrigins).toEqual(['human', 'bot']);
    expect(computeState(r.match).currentVisitDarts).toHaveLength(1);
    expect(computeState(r.match).currentPlayer).toBe(1);
    expect(unwrap(await store.get('m1'))).toEqual(r);
  });

  it('gibt nach dem dritten Dart den Zug weiter', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN, BOT]);
    unwrap(await service.enterVisitTotal('m1', 60, 3, 0));
    const r = await botVisit(service);
    expect(r.eventOrigins).toEqual(['human', 'bot', 'bot', 'bot']);
    expect(computeState(r.match).currentPlayer).toBe(0);
    expect(expectError(await service.playBotDart('m1')).code).toBe('NOT_BOT_TURN');
  });

  it('Speicherfehler lässt das Repo unverändert', async () => {
    let failing = false;
    const { service, store } = setup((r) => ({
      ...r,
      save: (m) => (failing ? Promise.resolve(err<StorageError>({ code: 'UNKNOWN', message: 'kaputt' })) : r.save(m)),
    }));
    await startMatch(service, [HUMAN, BOT]);
    unwrap(await service.enterVisitTotal('m1', 60, 3, 0));
    failing = true;
    expect(expectError(await service.playBotDart('m1')).code).toBe('STORAGE');
    expect(unwrap(await store.get('m1')).match.events).toHaveLength(1);
  });

  it('setzt finishedAt beim Matchende', async () => {
    const { service } = setup();
    await startMatch(service, [BOT], { ...CONFIG, startScore: 301, outMode: 'single' });
    let r = unwrap(await service.playBotDart('m1'));
    for (let i = 0; i < 600 && r.finishedAt === null; i++) {
      r = unwrap(await service.playBotDart('m1'));
    }
    expect(r.finishedAt).not.toBeNull();
    expect(computeState(r.match).winner).toBe(0);
  });

  it('Undo in einer halb geworfenen Bot-Aufnahme entfernt die Bot-Darts und die letzte menschliche Eingabe', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN, BOT]);
    for (let i = 0; i < 3; i++) unwrap(await service.throwDart('m1', d(20, 1)));
    unwrap(await service.playBotDart('m1'));
    unwrap(await service.playBotDart('m1'));
    const r = unwrap(await service.undo('m1'));
    expect(r.eventOrigins).toEqual(['human', 'human']);
    expect(r.match.events).toHaveLength(2);
    expect(computeState(r.match).currentPlayer).toBe(0);
    expect(unwrap(await store.get('m1'))).toEqual(r);
  });
});

describe('undo', () => {
  it('entfernt Bot-Darts und den letzten menschlichen Dart', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN, BOT]);
    unwrap(await service.throwDart('m1', d(20, 1)));
    unwrap(await service.throwDart('m1', d(20, 1)));
    unwrap(await service.throwDart('m1', d(20, 1)));
    for (let i = 0; i < 3; i++) unwrap(await service.playBotDart('m1'));
    const r = unwrap(await service.undo('m1'));
    expect(r.match.events).toHaveLength(2);
    expect(r.eventOrigins).toEqual(['human', 'human']);
    expect(unwrap(await store.get('m1'))).toEqual(r);
  });

  it('ohne menschliche Ereignisse bleibt das Match unverändert', async () => {
    const { service } = setup();
    const m = await startMatch(service, [HUMAN]);
    expect(unwrap(await service.undo('m1'))).toEqual(m);
  });

  it('öffnet ein beendetes Match wieder (finishedAt null)', async () => {
    const { service, store } = setup();
    await startMatch(service, [HUMAN], {
      ...CONFIG,
      startScore: 301,
      outMode: 'single',
    });
    unwrap(await service.enterVisitTotal('m1', 180, 3, 0));
    unwrap(await service.enterVisitTotal('m1', 121, 3, 1));
    const r = unwrap(await service.undo('m1'));
    expect(r.finishedAt).toBeNull();
    expect(unwrap(await store.get('m1')).finishedAt).toBeNull();
  });

  it('Speicherfehler lässt das Repo unverändert', async () => {
    let failing = false;
    const { service, store } = setup((r) => ({
      ...r,
      save: (m) => (failing ? Promise.resolve(err<StorageError>({ code: 'UNKNOWN', message: 'kaputt' })) : r.save(m)),
    }));
    await startMatch(service, [HUMAN]);
    unwrap(await service.throwDart('m1', d(20, 1)));
    failing = true;
    expect(expectError(await service.undo('m1')).code).toBe('STORAGE');
    expect(unwrap(await store.get('m1')).match.events).toHaveLength(1);
  });

  it('meldet unbekanntes Match', async () => {
    const { service } = setup();
    expect(expectError(await service.undo('fehlt')).code).toBe('STORAGE');
  });
});

describe('abort', () => {
  it('markiert das Spiel als abgebrochen, behält alle Darts und speichert vor der Rückgabe', async () => {
    const { service, store } = setup();
    const m = await startMatch(service, [HUMAN, BOT]);
    await service.throwDart(m.id, d(20, 3));
    const aborted = unwrap(await service.abort(m.id));
    expect(aborted.abortedAt).toBe(aborted.updatedAt);
    expect(aborted.abortedAt).not.toBeNull();
    expect(aborted.finishedAt).toBeNull();
    expect(aborted.match.events).toHaveLength(1);
    expect(aborted.eventOrigins).toEqual(['human']);
    expect(unwrap(await store.get(m.id))).toEqual(aborted);
  });

  it('ein abgebrochenes Spiel wird nicht mehr zum Fortsetzen angeboten', async () => {
    const { service } = setup();
    const m = await startMatch(service, [HUMAN, BOT]);
    await service.abort(m.id);
    expect(unwrap(await service.resume()).match).toBeNull();
  });

  it('nochmals abbrechen ändert nichts', async () => {
    const { service } = setup();
    const m = await startMatch(service, [HUMAN]);
    const first = unwrap(await service.abort(m.id));
    expect(unwrap(await service.abort(m.id))).toEqual(first);
  });

  it('lehnt ein beendetes Spiel ab und lässt es unverändert', async () => {
    const { service, store } = setup();
    const m = await startMatch(service, [HUMAN], { ...CONFIG, startScore: 301, outMode: 'single' });
    for (const dart of [d(20, 3), d(20, 3), d(20, 3), d(20, 3), d(20, 3), d(1, 1)]) {
      await service.throwDart(m.id, dart);
    }
    const finished = unwrap(await store.get(m.id));
    expect(finished.finishedAt).not.toBeNull();
    expect(expectError(await service.abort(m.id))).toEqual({ code: 'GAME', error: { code: 'MATCH_OVER' } });
    expect(unwrap(await store.get(m.id))).toEqual(finished);
  });

  it('Speicherfehler: STORAGE, das Spiel läuft unverändert weiter', async () => {
    const { service, store } = setup();
    const m = await startMatch(service, [HUMAN]);
    const failing = new MatchService(failingSave(store), seededRng(1), () => new Date(), () => 'x');
    expect(expectError(await failing.abort(m.id)).code).toBe('STORAGE');
    expect(unwrap(await store.get(m.id)).abortedAt).toBeNull();
  });

  it('meldet ein unbekanntes Spiel', async () => {
    const { service } = setup();
    expect(expectError(await service.abort('nix')).code).toBe('STORAGE');
  });

  it('nach dem Abbrechen zählt keine Eingabe mehr', async () => {
    const { service, store } = setup();
    const human = await startMatch(service, [HUMAN, BOT]);
    await service.throwDart(human.id, d(20, 3));
    await service.abort(human.id);
    const before = unwrap(await store.get(human.id));
    expect(expectError(await service.throwDart(human.id, d(20, 3)))).toEqual({ code: 'MATCH_ABORTED' });
    expect(expectError(await service.enterVisitTotal(human.id, 60, 3, 0))).toEqual({ code: 'MATCH_ABORTED' });
    expect(expectError(await service.undo(human.id))).toEqual({ code: 'MATCH_ABORTED' });
    expect(unwrap(await store.get(human.id))).toEqual(before);

    const bot = await startMatch(service, [BOT, HUMAN]);
    await service.abort(bot.id);
    expect(expectError(await service.playBotDart(bot.id))).toEqual({ code: 'MATCH_ABORTED' });
    expect(describeAppError({ code: 'MATCH_ABORTED' })).toBe(
      'Das Spiel wurde abgebrochen. Eingaben werden nicht mehr gezählt.',
    );
  });
});

describe('load', () => {
  it('liefert das gespeicherte Match', async () => {
    const { service } = setup();
    const m = await startMatch(service, [HUMAN]);
    expect(unwrap(await service.load(m.id))).toEqual(m);
  });

  it('meldet ein unbekanntes Match als STORAGE-Fehler', async () => {
    const { service } = setup();
    const e = expectError(await service.load('gibt-es-nicht'));
    expect(e).toMatchObject({ code: 'STORAGE', error: { code: 'NOT_FOUND' } });
  });
});

describe('resume', () => {
  it('liefert null ohne unfertiges Match', async () => {
    const { service } = setup();
    expect(unwrap(await service.resume())).toEqual({ match: null, skipped: [] });
  });

  it('liefert ein unfertiges Match mit halber Aufnahme', async () => {
    const { service } = setup();
    await startMatch(service, [HUMAN, BOT]);
    unwrap(await service.throwDart('m1', d(20, 3)));
    const r = unwrap(await service.resume());
    expect(r.match?.id).toBe('m1');
    expect(r.match === null ? [] : computeState(r.match.match).currentVisitDarts).toEqual([d(20, 3)]);
    expect(r.skipped).toEqual([]);
  });

  it('reicht übersprungene Datensätze durch und liefert trotzdem das gültige Spiel', async () => {
    const skipped = [{ id: 'kaputt', message: 'Datensatz beschädigt.' }];
    const { service } = setup((r) => ({
      ...r,
      findUnfinished: async () => {
        const real = await r.findUnfinished();
        return real.ok ? ok({ ...real.value, skipped }) : real;
      },
    }));
    await startMatch(service, [HUMAN, BOT]);
    const r = unwrap(await service.resume());
    expect(r.match?.id).toBe('m1');
    expect(r.skipped).toEqual(skipped);
  });

  it('reicht Speicherfehler als STORAGE durch', async () => {
    const { service } = setup((r) => ({
      ...r,
      findUnfinished: () => Promise.resolve(err<StorageError>({ code: 'STORAGE_UNAVAILABLE', message: 'weg' })),
    }));
    expect(expectError(await service.resume())).toMatchObject({
      code: 'STORAGE',
    });
  });
});

describe('describeAppError', () => {
  const storage: StorageError = { code: 'UNKNOWN', message: 'Details' };
  it.each<AppError>([
    { code: 'GAME', error: { code: 'MATCH_OVER' } },
    { code: 'GAME', error: { code: 'VISIT_IN_PROGRESS' } },
    { code: 'GAME', error: { code: 'TOTAL_OUT_OF_RANGE', total: 200 } },
    { code: 'GAME', error: { code: 'TOTAL_IMPOSSIBLE', total: 179 } },
    { code: 'GAME', error: { code: 'CHECKOUT_IMPOSSIBLE', remaining: 169 } },
    { code: 'GAME', error: { code: 'INVALID_DART_COUNTS' } },
    { code: 'STORAGE', error: storage },
    { code: 'NOT_BOT_TURN' },
    { code: 'NOT_HUMAN_TURN' },
    { code: 'INVALID_SETUP', reason: 'Grund' },
  ])('beschreibt %j auf Deutsch', (e) => {
    const text = describeAppError(e);
    expect(text.length).toBeGreaterThan(10);
    expect(text).not.toMatch(/[A-Z_]{6,}/);
  });

  it('nennt Details bei Speicher- und Setup-Fehlern', () => {
    expect(describeAppError({ code: 'STORAGE', error: storage })).toContain('Details');
    expect(describeAppError({ code: 'INVALID_SETUP', reason: 'Grund' })).toContain('Grund');
  });
});
