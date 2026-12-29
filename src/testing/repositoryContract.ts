import { beforeEach, describe, expect, it } from 'vitest';
import type {
  BackupRepository,
  DataSet,
  GameRepository,
  MatchRepository,
  Player,
  PlayerRepository,
  SettingsRepository,
  StoredGame,
  StoredMatch,
} from '../app/ports';
import { addEvent, newMatch, type X01Config, type X01Match } from '../core/x01/match';
import { createDart, MISS } from '../core/dart';

const CONFIG: X01Config = { startScore: 501, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 };

function matchWithDarts(count: number): X01Match {
  const fresh = newMatch(CONFIG, 2);
  if (!fresh.ok) throw new Error('Testaufbau: Match ungültig');
  let m: X01Match = fresh.value;
  const dart = createDart(20, 3);
  if (!dart.ok) throw new Error('Testaufbau: Dart ungültig');
  for (let i = 0; i < count; i += 1) {
    const r = addEvent(m, { type: 'dart', dart: dart.value });
    if (!r.ok) throw new Error('Testaufbau: Ereignis ungültig');
    m = r.value;
  }
  return m;
}

export function storedMatch(id: string, overrides: Partial<StoredMatch> = {}): StoredMatch {
  const match = matchWithDarts(2);
  return {
    schemaVersion: 2,
    id,
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:05:00.000Z',
    finishedAt: null,
    abortedAt: null,
    participants: [
      { kind: 'human', playerId: 'p1' },
      { kind: 'bot', name: 'Bot', skill: { targetAverage: 60 } },
    ],
    match,
    eventOrigins: ['human', 'human'],
    ...overrides,
  };
}

export function storedGame(id: string, overrides: Partial<StoredGame> = {}): StoredGame {
  return {
    schemaVersion: 1,
    id,
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:05:00.000Z',
    finishedAt: null,
    abortedAt: null,
    participants: [
      { kind: 'human', playerId: 'p1' },
      { kind: 'bot', name: 'Bot', skill: { targetAverage: 55 } },
    ],
    game: { config: { type: 'cricket' }, playerCount: 2, darts: [{ kind: 'hit', number: 20, multiplier: 3 }, MISS] },
    eventOrigins: ['human', 'human'],
    ...overrides,
  };
}

export interface RepositoryFixture {
  players: PlayerRepository;
  matches: MatchRepository;
  games: GameRepository;
  settings: SettingsRepository;
  backup: BackupRepository;
}

/** Vertragstests, die jede Repository-Implementierung erfüllen muss. */
export function describeRepositoryContract(name: string, create: () => Promise<RepositoryFixture> | RepositoryFixture): void {
  describe(`Repository-Vertrag: ${name}`, () => {
    let fx: RepositoryFixture;
    beforeEach(async () => {
      fx = await create();
    });

    describe('players', () => {
      it('liefert anfangs eine leere Liste', async () => {
        expect(await fx.players.list()).toEqual({ ok: true, value: [] });
      });

      it('speichert und listet Spieler, Speichern mit gleicher id überschreibt', async () => {
        const a: Player = { id: 'a', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
        const b: Player = { id: 'b', name: 'Bea', createdAt: '2026-12-21T09:01:00.000Z' };
        expect((await fx.players.save(a)).ok).toBe(true);
        expect((await fx.players.save(b)).ok).toBe(true);
        expect((await fx.players.save({ ...a, name: 'Andreas' })).ok).toBe(true);
        const list = await fx.players.list();
        expect(list.ok && list.value).toEqual([{ ...a, name: 'Andreas' }, b]);
      });

      it('speichert Kopien: Änderung nach dem Speichern verändert nichts', async () => {
        const a: Player = { id: 'a', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
        await fx.players.save(a);
        a.name = 'verändert';
        const list = await fx.players.list();
        expect(list.ok && list.value[0]?.name).toBe('Andy');
      });
    });

    describe('settings', () => {
      it('liefert anfangs null (noch nichts eingestellt)', async () => {
        expect(await fx.settings.load()).toEqual({ ok: true, value: null });
      });

      it('speichert und lädt die Einstellungen, erneutes Speichern überschreibt', async () => {
        expect((await fx.settings.save({ preferredDouble: 16 })).ok).toBe(true);
        expect(await fx.settings.load()).toEqual({ ok: true, value: { preferredDouble: 16 } });
        expect((await fx.settings.save({ preferredDouble: null })).ok).toBe(true);
        expect(await fx.settings.load()).toEqual({ ok: true, value: { preferredDouble: null } });
      });

      it('save lehnt ungültige Einstellungen mit CORRUPT_DATA ab und behält die alten', async () => {
        await fx.settings.save({ preferredDouble: 16 });
        const r = await fx.settings.save({ preferredDouble: 17.5 });
        expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
        expect(await fx.settings.load()).toEqual({ ok: true, value: { preferredDouble: 16 } });
      });
    });

    describe('matches', () => {
      it('Roundtrip: save dann get liefert dasselbe Spiel', async () => {
        const m = storedMatch('m1');
        expect((await fx.matches.save(m)).ok).toBe(true);
        expect(await fx.matches.get('m1')).toEqual({ ok: true, value: m });
      });

      it('get einer unbekannten id liefert NOT_FOUND mit deutscher Meldung', async () => {
        const r = await fx.matches.get('x');
        expect(r.ok).toBe(false);
        if (!r.ok) {
          expect(r.error.code).toBe('NOT_FOUND');
          expect(r.error.message).toContain('x');
        }
      });

      it('save überschreibt den bestehenden Datensatz', async () => {
        await fx.matches.save(storedMatch('m1'));
        await fx.matches.save(storedMatch('m1', { updatedAt: '2026-12-21T11:00:00.000Z' }));
        const r = await fx.matches.get('m1');
        expect(r.ok && r.value.updatedAt).toBe('2026-12-21T11:00:00.000Z');
      });

      it('save lehnt einen nicht ladbaren Datensatz mit CORRUPT_DATA ab und schreibt nichts', async () => {
        const r = await fx.matches.save(storedMatch('m1', { eventOrigins: ['human'] }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe('CORRUPT_DATA');
        const g = await fx.matches.get('m1');
        expect(g.ok).toBe(false);
        if (!g.ok) expect(g.error.code).toBe('NOT_FOUND');
        expect(await fx.matches.findUnfinished()).toEqual({ ok: true, value: { match: null, skipped: [] } });
      });

      it('save eines ungültigen Datensatzes lässt die vorherige gültige Version unverändert', async () => {
        await fx.matches.save(storedMatch('m1'));
        const r = await fx.matches.save(storedMatch('m1', { eventOrigins: [] }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe('CORRUPT_DATA');
        expect(await fx.matches.get('m1')).toEqual({ ok: true, value: storedMatch('m1') });
      });

      it('speichert Kopien: Änderung nach dem Speichern verändert nichts', async () => {
        const m = storedMatch('m1');
        await fx.matches.save(m);
        m.participants.push({ kind: 'human', playerId: 'zzz' });
        m.eventOrigins.length = 0;
        m.updatedAt = 'kaputt';
        const r = await fx.matches.get('m1');
        expect(r).toEqual({ ok: true, value: storedMatch('m1') });
      });

      it('gelesene Werte sind Kopien: Änderung am Ergebnis verändert den Speicher nicht', async () => {
        await fx.matches.save(storedMatch('m1'));
        const first = await fx.matches.get('m1');
        if (first.ok) first.value.participants.length = 0;
        expect(await fx.matches.get('m1')).toEqual({ ok: true, value: storedMatch('m1') });
      });

      it('findUnfinished ohne Spiele liefert null', async () => {
        expect(await fx.matches.findUnfinished()).toEqual({ ok: true, value: { match: null, skipped: [] } });
      });

      it('findUnfinished liefert das zuletzt aktualisierte unfertige Spiel', async () => {
        await fx.matches.save(storedMatch('alt', { updatedAt: '2026-12-21T10:00:00.000Z' }));
        await fx.matches.save(storedMatch('neu', { updatedAt: '2026-12-21T12:00:00.000Z' }));
        await fx.matches.save(storedMatch('mitte', { updatedAt: '2026-12-21T11:00:00.000Z' }));
        await fx.matches.save(
          storedMatch('fertig', { updatedAt: '2026-12-21T13:00:00.000Z', finishedAt: '2026-12-21T13:00:00.000Z' }),
        );
        const r = await fx.matches.findUnfinished();
        expect(r.ok && r.value.match?.id).toBe('neu');
        expect(r.ok && r.value.skipped).toEqual([]);
      });

      it('findUnfinished liefert null, wenn alle Spiele beendet sind', async () => {
        await fx.matches.save(storedMatch('fertig', { finishedAt: '2026-12-21T13:00:00.000Z' }));
        expect(await fx.matches.findUnfinished()).toEqual({ ok: true, value: { match: null, skipped: [] } });
      });

      it('listFinished liefert nur beendete Spiele, zuletzt beendetes zuerst', async () => {
        await fx.matches.save(storedMatch('laufend'));
        await fx.matches.save(storedMatch('f1', { finishedAt: '2026-12-21T10:30:00.000Z' }));
        await fx.matches.save(storedMatch('f2', { finishedAt: '2026-12-21T12:30:00.000Z' }));
        await fx.matches.save(storedMatch('f3', { finishedAt: '2026-12-21T11:30:00.000Z' }));
        const r = await fx.matches.listFinished();
        expect(r.ok && r.value.matches.map((m) => m.id)).toEqual(['f2', 'f3', 'f1']);
        expect(r.ok && r.value.skipped).toEqual([]);
      });

      it('findUnfinished bietet abgebrochene Spiele nicht zum Fortsetzen an', async () => {
        await fx.matches.save(storedMatch('laufend', { updatedAt: '2026-12-21T10:00:00.000Z' }));
        await fx.matches.save(
          storedMatch('abgebrochen', { updatedAt: '2026-12-21T12:00:00.000Z', abortedAt: '2026-12-21T12:00:00.000Z' }),
        );
        const r = await fx.matches.findUnfinished();
        expect(r.ok && r.value.match?.id).toBe('laufend');
      });

      it('listFinished enthält keine abgebrochenen Spiele, get liefert sie samt Darts', async () => {
        const aborted = storedMatch('abgebrochen', { abortedAt: '2026-12-21T12:00:00.000Z' });
        await fx.matches.save(aborted);
        expect(await fx.matches.listFinished()).toEqual({ ok: true, value: { matches: [], skipped: [] } });
        expect(await fx.matches.get('abgebrochen')).toEqual({ ok: true, value: aborted });
      });

      it('listFinished ohne Spiele liefert eine leere Liste', async () => {
        expect(await fx.matches.listFinished()).toEqual({ ok: true, value: { matches: [], skipped: [] } });
      });
    });

    describe('games', () => {
      it('Roundtrip: save dann get liefert dasselbe Spiel, erneutes Speichern überschreibt', async () => {
        expect(await fx.games.save(storedGame('g1'))).toEqual({ ok: true, value: undefined });
        expect(await fx.games.get('g1')).toEqual({ ok: true, value: storedGame('g1') });
        const later = storedGame('g1', { updatedAt: '2026-12-29T11:00:00.000Z' });
        await fx.games.save(later);
        expect(await fx.games.get('g1')).toEqual({ ok: true, value: later });
      });

      it('get einer unbekannten id liefert NOT_FOUND', async () => {
        const r = await fx.games.get('x');
        expect(!r.ok && r.error.code).toBe('NOT_FOUND');
      });

      it('save lehnt einen ungültigen Datensatz ab und behält den alten', async () => {
        await fx.games.save(storedGame('g1'));
        const r = await fx.games.save(storedGame('g1', { eventOrigins: [] }));
        expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
        expect(await fx.games.get('g1')).toEqual({ ok: true, value: storedGame('g1') });
      });

      it('speichert und liefert Kopien', async () => {
        const g = storedGame('g1');
        await fx.games.save(g);
        g.participants.length = 0;
        const first = await fx.games.get('g1');
        if (first.ok) first.value.eventOrigins.length = 0;
        expect(await fx.games.get('g1')).toEqual({ ok: true, value: storedGame('g1') });
      });

      it('findUnfinished liefert das zuletzt aktualisierte laufende Spiel, keine beendeten oder abgebrochenen', async () => {
        expect(await fx.games.findUnfinished()).toEqual({ ok: true, value: { game: null, skipped: [] } });
        await fx.games.save(storedGame('alt', { updatedAt: '2026-12-29T10:00:00.000Z' }));
        await fx.games.save(storedGame('neu', { updatedAt: '2026-12-29T12:00:00.000Z' }));
        await fx.games.save(storedGame('mitte', { updatedAt: '2026-12-29T11:00:00.000Z' }));
        const end = '2026-12-29T13:00:00.000Z';
        await fx.games.save(storedGame('fertig', { updatedAt: end, finishedAt: end }));
        await fx.games.save(storedGame('abgebrochen', { updatedAt: end, abortedAt: end }));
        const r = await fx.games.findUnfinished();
        expect(r.ok && r.value.game?.id).toBe('neu');
      });

      it('listFinished liefert nur beendete Spiele, zuletzt beendetes zuerst', async () => {
        await fx.games.save(storedGame('laufend'));
        await fx.games.save(storedGame('abgebrochen', { abortedAt: '2026-12-29T13:00:00.000Z' }));
        await fx.games.save(storedGame('f1', { finishedAt: '2026-12-29T10:30:00.000Z' }));
        await fx.games.save(storedGame('f2', { finishedAt: '2026-12-29T12:30:00.000Z' }));
        const r = await fx.games.listFinished();
        expect(r.ok && r.value.games.map((g) => g.id)).toEqual(['f2', 'f1']);
        expect(r.ok && r.value.skipped).toEqual([]);
      });
    });

    describe('backup', () => {
      const andy: Player = { id: 'p1', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
      const empty: DataSet = { players: [], matches: [], games: [], settings: null };
      const full: DataSet = {
        players: [andy],
        matches: [storedMatch('m1'), storedMatch('m2', { finishedAt: '2026-12-21T12:00:00.000Z' })],
        games: [storedGame('g1', { abortedAt: '2026-12-29T12:00:00.000Z' })],
        settings: { preferredDouble: 16 },
      };

      it('readAll liefert anfangs leere Daten', async () => {
        expect(await fx.backup.readAll()).toEqual({ ok: true, value: { data: empty, skipped: [] } });
      });

      it('update schreibt alle Datenarten, readAll liefert auch beendete und abgebrochene Spiele', async () => {
        expect(await fx.backup.update(() => full)).toEqual({ ok: true, value: undefined });
        expect(await fx.backup.readAll()).toEqual({ ok: true, value: { data: full, skipped: [] } });
        expect(await fx.players.list()).toEqual({ ok: true, value: [andy] });
        expect(await fx.settings.load()).toEqual({ ok: true, value: { preferredDouble: 16 } });
      });

      it('update bekommt den aktuellen Stand und löscht nichts, was es nicht nennt', async () => {
        await fx.backup.update(() => full);
        const seen: DataSet[] = [];
        await fx.backup.update((current) => {
          seen.push(current);
          return { ...empty, matches: [storedMatch('m3')] };
        });
        expect(seen).toEqual([full]);
        const r = await fx.backup.readAll();
        expect(r.ok && r.value.data).toEqual({ ...full, matches: [...full.matches, storedMatch('m3')] });
      });

      it('update schreibt gar nichts, wenn ein Datensatz ungültig ist', async () => {
        const r = await fx.backup.update(() => ({ ...full, games: [storedGame('g1', { eventOrigins: [] })] }));
        expect(!r.ok && r.error.code).toBe('CORRUPT_DATA');
        expect(await fx.backup.readAll()).toEqual({ ok: true, value: { data: empty, skipped: [] } });
      });

      it('readAll liefert Kopien', async () => {
        await fx.backup.update(() => full);
        const first = await fx.backup.readAll();
        if (first.ok) first.value.data.matches.forEach((m) => (m.participants.length = 0));
        expect(await fx.backup.readAll()).toEqual({ ok: true, value: { data: full, skipped: [] } });
      });
    });
  });
}
