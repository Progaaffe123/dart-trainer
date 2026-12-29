import { describe, expect, it } from 'vitest';
import type { Dart } from '../core/dart';
import { storedGame, storedMatch } from '../testing/repositoryContract';
import { changesNothing, mergeData } from './backupMerge';
import type { DataSet, Player, StoredGame } from './ports';

const player = (id: string, name: string): Player => ({ id, name, createdAt: '2026-12-21T09:00:00.000Z' });
const set = (part: Partial<DataSet> = {}): DataSet => ({ players: [], matches: [], games: [], settings: null, ...part });
const OLD = '2026-12-21T10:00:00.000Z';
const NEW = '2026-12-22T10:00:00.000Z';

describe('mergeData', () => {
  it('übernimmt auf einem leeren Gerät alles', () => {
    const incoming = set({
      players: [player('p1', 'Andy')],
      matches: [storedMatch('m1')],
      games: [storedGame('g1')],
      settings: { preferredDouble: 16 },
    });
    expect(mergeData(set(), incoming)).toEqual({
      write: incoming,
      summary: { playersAdded: 1, gamesAdded: 2, gamesUpdated: 0, gamesRepaired: 0, gamesKept: 0, gamesDiverged: 0, gamesWithoutPlayer: 0, playersMatched: [], settingsTaken: true },
    });
  });

  it('dieselbe Sicherung noch einmal ändert nichts', () => {
    const same = set({
      players: [player('p1', 'Andy')],
      matches: [storedMatch('m1')],
      games: [storedGame('g1')],
      settings: { preferredDouble: 16 },
    });
    const r = mergeData(same, same);
    expect(r.write).toEqual(set());
    expect(r.summary).toEqual({ playersAdded: 0, gamesAdded: 0, gamesUpdated: 0, gamesRepaired: 0, gamesKept: 2, gamesDiverged: 0, gamesWithoutPlayer: 0, playersMatched: [], settingsTaken: false });
    expect(changesNothing(r.summary)).toBe(true);
  });

  it('behält den neueren Stand des Geräts', () => {
    const r = mergeData(
      set({ matches: [storedMatch('m1', { updatedAt: NEW })] }),
      set({ matches: [storedMatch('m1', { updatedAt: OLD })] }),
    );
    expect(r.write.matches).toEqual([]);
    expect(r.summary.gamesKept).toBe(1);
  });

  it('nimmt den neueren Stand aus der Sicherung', () => {
    const newer = storedGame('g1', { updatedAt: NEW });
    const r = mergeData(set({ games: [storedGame('g1', { updatedAt: OLD })] }), set({ games: [newer] }));
    expect(r.write.games).toEqual([newer]);
    expect(r.summary.gamesUpdated).toBe(1);
    expect(changesNothing(r.summary)).toBe(false);
  });

  it('ersetzt nie durch einen Stand mit unlesbarem Datum', () => {
    const r = mergeData(set({ matches: [storedMatch('m1')] }), set({ matches: [storedMatch('m1', { updatedAt: 'zzz' })] }));
    expect(r.write.matches).toEqual([]);
  });

  it('ordnet Spiele eines gleichnamigen Spielers dem vorhandenen zu', () => {
    const r = mergeData(
      set({ players: [player('ipad', 'Andy')] }),
      set({
        players: [player('p1', ' andy ')],
        matches: [storedMatch('m1')],
        games: [storedGame('g1')],
      }),
    );
    expect(r.write.players).toEqual([]);
    expect(r.summary.playersMatched).toEqual(['Andy']);
    expect(r.write.matches[0]?.participants[0]).toEqual({ kind: 'human', playerId: 'ipad' });
    expect(r.write.games[0]?.participants[0]).toEqual({ kind: 'human', playerId: 'ipad' });
    expect(r.write.games[0]?.participants[1]).toMatchObject({ kind: 'bot' });
  });

  it('ein Spieler mit bekannter id bleibt, wie er auf dem Gerät ist', () => {
    const r = mergeData(set({ players: [player('p1', 'Andy')] }), set({ players: [player('p1', 'Andreas')] }));
    expect(r.write.players).toEqual([]);
  });

  it('doppelte Einträge in der Datei: der neueste Stand gewinnt und zählt einmal', () => {
    const r = mergeData(
      set(),
      set({
        players: [player('a', 'Andy'), player('b', 'Andy')],
        matches: [storedMatch('m1', { updatedAt: NEW }), storedMatch('m1', { updatedAt: OLD })],
      }),
    );
    expect(r.write.players).toEqual([player('a', 'Andy')]);
    expect(r.write.matches.map((m) => m.updatedAt)).toEqual([NEW]);
    expect(r.summary.gamesAdded).toBe(1);
  });

  it('behält vorhandene Einstellungen, auch „Keins“', () => {
    const r = mergeData(set({ settings: { preferredDouble: null } }), set({ settings: { preferredDouble: 16 } }));
    expect(r.write.settings).toBeNull();
    expect(r.summary.settingsTaken).toBe(false);
  });

  describe('dasselbe Spiel wurde auf zwei Geräten verschieden weitergeführt', () => {
    const [first, second] = storedGame('g1').game.darts;
    if (first === undefined || second === undefined) throw new Error('Testaufbau');
    const withDarts = (darts: Dart[], part: Partial<StoredGame> = {}): StoredGame =>
      storedGame('g1', {
        game: { ...storedGame('g1').game, darts },
        eventOrigins: darts.map(() => 'human'),
        ...part,
      });
    const merge = (current: StoredGame, incoming: StoredGame) => mergeData(set({ games: [current] }), set({ games: [incoming] }));

    it('ein beendetes Spiel wird nie durch einen später abgebrochenen Stand ersetzt', () => {
      const finished = withDarts([first, second], { updatedAt: OLD, finishedAt: OLD });
      for (const darts of [[first], [first, second]]) {
        const r = merge(finished, withDarts(darts, { updatedAt: NEW, abortedAt: NEW }));
        expect(r.write.games).toEqual([]);
        expect(r.summary).toMatchObject({ gamesKept: 1, gamesDiverged: 0 });
      }
    });

    it('das beendete Spiel aus der Sicherung ersetzt den später abgebrochenen Stand', () => {
      const finished = withDarts([first, second], { updatedAt: OLD, finishedAt: OLD });
      const r = merge(withDarts([first], { updatedAt: NEW, abortedAt: NEW }), finished);
      expect(r.write.games).toEqual([finished]);
    });

    it('ein neuerer Stand mit weniger Darts ersetzt nichts', () => {
      expect(merge(withDarts([first, second], { updatedAt: OLD }), withDarts([first], { updatedAt: NEW })).write.games).toEqual([]);
    });

    it('andere Darts: Der Stand des Geräts bleibt, die Abweichung wird gezählt', () => {
      const r = merge(withDarts([first], { updatedAt: OLD }), withDarts([second, first], { updatedAt: NEW }));
      expect(r.write.games).toEqual([]);
      expect(r.summary).toMatchObject({ gamesKept: 0, gamesDiverged: 1 });
      expect(changesNothing(r.summary)).toBe(true);
    });
  });

  it('zählt Spiele, die auf dem Gerät unlesbar sind und ersetzt werden, getrennt von neuen', () => {
    const r = mergeData(set(), set({ matches: [storedMatch('m1')], games: [storedGame('g1')] }), new Set(['m1']));
    expect(r.summary).toMatchObject({ gamesRepaired: 1, gamesAdded: 1 });
    expect(r.write.matches).toHaveLength(1);
    expect(changesNothing({ ...r.summary, gamesAdded: 0 })).toBe(false);
  });

  it('zählt Spiele, deren Spieler weder in der Sicherung noch auf dem Gerät ist', () => {
    const incoming = set({ matches: [storedMatch('m1')], games: [storedGame('g1')] });
    expect(mergeData(set(), incoming).summary.gamesWithoutPlayer).toBe(2);
    expect(mergeData(set({ players: [player('p1', 'Andy')] }), incoming).summary.gamesWithoutPlayer).toBe(0);
  });
});
