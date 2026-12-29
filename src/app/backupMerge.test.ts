import { describe, expect, it } from 'vitest';
import { storedGame, storedMatch } from '../testing/repositoryContract';
import { changesNothing, mergeData } from './backupMerge';
import type { DataSet, Player } from './ports';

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
      summary: { playersAdded: 1, gamesAdded: 2, gamesUpdated: 0, gamesKept: 0, settingsTaken: true },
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
    expect(r.summary).toEqual({ playersAdded: 0, gamesAdded: 0, gamesUpdated: 0, gamesKept: 2, settingsTaken: false });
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
});
