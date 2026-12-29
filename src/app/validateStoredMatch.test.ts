import { describe, expect, it } from 'vitest';
import { storedMatch } from '../testing/repositoryContract';
import { validatePlayer, validateStoredMatch } from './validateStoredMatch';

function plain(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(storedMatch('m1'))) as Record<string, unknown>;
}

function withChange(change: (r: Record<string, unknown>) => void): unknown {
  const r = plain();
  change(r);
  return r;
}

function matchOf(r: Record<string, unknown>): Record<string, unknown> {
  return r.match as Record<string, unknown>;
}

describe('validateStoredMatch', () => {
  it('akzeptiert einen gültigen Datensatz', () => {
    expect(validateStoredMatch(plain())).toEqual({ ok: true, value: storedMatch('m1') });
  });

  it('akzeptiert beendete Spiele (finishedAt als Text)', () => {
    const r = validateStoredMatch(withChange((x) => (x.finishedAt = '2026-12-21T12:00:00.000Z')));
    expect(r.ok && r.value.finishedAt).toBe('2026-12-21T12:00:00.000Z');
  });

  it('akzeptiert abgebrochene Spiele (abortedAt als Text)', () => {
    const r = validateStoredMatch(withChange((x) => (x.abortedAt = '2026-12-21T12:00:00.000Z')));
    expect(r.ok && r.value.abortedAt).toBe('2026-12-21T12:00:00.000Z');
  });

  describe('Migration von Datensatzversion 1', () => {
    const v1 = (change: (r: Record<string, unknown>) => void = () => undefined): unknown =>
      withChange((r) => {
        r.schemaVersion = 1;
        delete r.abortedAt;
        change(r);
      });

    it('liest ein laufendes Spiel der Version 1 als nicht abgebrochenes Spiel der Version 2', () => {
      expect(validateStoredMatch(v1())).toEqual({ ok: true, value: storedMatch('m1') });
    });

    it('übernimmt finishedAt eines beendeten Spiels der Version 1', () => {
      const r = validateStoredMatch(v1((x) => (x.finishedAt = '2026-12-21T12:00:00.000Z')));
      expect(r.ok && r.value).toEqual({ ...storedMatch('m1'), finishedAt: '2026-12-21T12:00:00.000Z' });
    });

    it('prüft auch Datensätze der Version 1 vollständig', () => {
      const r = validateStoredMatch(v1((x) => (x.eventOrigins = [])));
      expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
    });
  });

  const corrupt: [string, unknown][] = [
    ['kein Objekt', 'text'],
    ['null', null],
    ['Array', []],
    ['falsche schemaVersion', withChange((r) => (r.schemaVersion = 3))],
    ['abortedAt fehlt (Version 2)', withChange((r) => delete r.abortedAt)],
    ['abortedAt Zahl', withChange((r) => (r.abortedAt = 3))],
    [
      'abgebrochen und beendet zugleich',
      withChange((r) => {
        r.abortedAt = '2026-12-21T12:00:00.000Z';
        r.finishedAt = '2026-12-21T12:00:00.000Z';
      }),
    ],
    ['fehlende schemaVersion', withChange((r) => delete r.schemaVersion)],
    ['id keine Zeichenkette', withChange((r) => (r.id = 5))],
    ['createdAt fehlt', withChange((r) => delete r.createdAt)],
    ['updatedAt keine Zeichenkette', withChange((r) => (r.updatedAt = 1))],
    ['finishedAt fehlt', withChange((r) => delete r.finishedAt)],
    ['finishedAt Zahl', withChange((r) => (r.finishedAt = 3))],
    ['participants kein Array', withChange((r) => (r.participants = 'x'))],
    ['participants leer', withChange((r) => (r.participants = []))],
    ['participant kein Objekt', withChange((r) => (r.participants = [1, 2]))],
    ['participant unbekannte Art', withChange((r) => (r.participants = [{ kind: 'alien' }, { kind: 'alien' }]))],
    ['human ohne playerId', withChange((r) => (r.participants = [{ kind: 'human' }, { kind: 'human', playerId: 'a' }]))],
    [
      'bot ohne Namen',
      withChange((r) => (r.participants = [{ kind: 'human', playerId: 'a' }, { kind: 'bot', skill: { targetAverage: 60 } }])),
    ],
    [
      'bot ohne Skill',
      withChange((r) => (r.participants = [{ kind: 'human', playerId: 'a' }, { kind: 'bot', name: 'B' }])),
    ],
    [
      'bot mit ungültigem Average',
      withChange(
        (r) =>
          (r.participants = [
            { kind: 'human', playerId: 'a' },
            { kind: 'bot', name: 'B', skill: { targetAverage: 500 } },
          ]),
      ),
    ],
    [
      'bot mit Average als Text',
      withChange(
        (r) =>
          (r.participants = [
            { kind: 'human', playerId: 'a' },
            { kind: 'bot', name: 'B', skill: { targetAverage: '60' } },
          ]),
      ),
    ],
    ['Teilnehmerzahl passt nicht zu playerCount', withChange((r) => (r.participants = [{ kind: 'human', playerId: 'a' }]))],
    ['match fehlt', withChange((r) => delete r.match)],
    ['config fehlt', withChange((r) => delete matchOf(r).config)],
    ['startScore Text', withChange((r) => ((matchOf(r).config as Record<string, unknown>).startScore = '501'))],
    ['startScore ungültig', withChange((r) => ((matchOf(r).config as Record<string, unknown>).startScore = 400))],
    ['inMode unbekannt', withChange((r) => ((matchOf(r).config as Record<string, unknown>).inMode = 'x'))],
    ['outMode unbekannt', withChange((r) => ((matchOf(r).config as Record<string, unknown>).outMode = 3))],
    ['legsToWinSet Text', withChange((r) => ((matchOf(r).config as Record<string, unknown>).legsToWinSet = 'a'))],
    ['setsToWinMatch fehlt', withChange((r) => delete (matchOf(r).config as Record<string, unknown>).setsToWinMatch)],
    ['playerCount Text', withChange((r) => (matchOf(r).playerCount = '2'))],
    ['events kein Array', withChange((r) => (matchOf(r).events = {}))],
    ['Ereignis unbekannt', withChange((r) => (matchOf(r).events = [{ type: 'ufo' }, { type: 'ufo' }]))],
    ['Ereignis verletzt Regeln', withChange((r) => (matchOf(r).events = [{ type: 'visitTotal', total: 999, dartsThrown: 3, dartsAtDouble: 0 }, null]))],
    ['eventOrigins fehlt', withChange((r) => delete r.eventOrigins)],
    ['eventOrigins falsche Länge', withChange((r) => (r.eventOrigins = ['human']))],
    ['eventOrigins ungültiger Wert', withChange((r) => (r.eventOrigins = ['human', 'alien']))],
  ];

  it.each(corrupt)('meldet CORRUPT_DATA mit Spiel-id bei: %s', (_name, raw) => {
    const r = validateStoredMatch(raw, 'm1');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('CORRUPT_DATA');
      expect(r.error.message).toContain('m1');
    }
  });

  it('nennt die id des Datensatzes, auch ohne Hinweis-id', () => {
    const r = validateStoredMatch(withChange((x) => (x.schemaVersion = 9)));
    expect(!r.ok && r.error.message).toContain('m1');
  });

  it('nutzt "unbekannt", wenn keine id ermittelbar ist', () => {
    const r = validateStoredMatch(42);
    expect(!r.ok && r.error.message).toContain('unbekannt');
  });
});

describe('validatePlayer', () => {
  it('akzeptiert gültige Spieler', () => {
    const p = { id: 'a', name: 'Andy', createdAt: 'x' };
    expect(validatePlayer(p)).toEqual({ ok: true, value: p });
  });

  it.each([null, 'x', { id: 'a', name: 'n' }, { id: 1, name: 'n', createdAt: 'x' }, { id: 'a', name: 2, createdAt: 'x' }])(
    'meldet CORRUPT_DATA für %j',
    (raw) => {
      const r = validatePlayer(raw);
      expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
    },
  );
});
