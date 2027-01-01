import { describe, expect, it } from 'vitest';
import { DOUBLES_IN_ORDER } from '../core/games/doubles';
import { MISS } from '../core/dart';
import type { GameConfig } from '../core/games/game';
import { storedGame, storedMatch } from '../testing/repositoryContract';
import { parseBackup, serializeBackup } from './backupFile';
import type { DataSet } from './ports';

const CREATED = '2026-12-29T17:00:00.000Z';
const andy = { id: 'p1', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
const data: DataSet = {
  players: [andy],
  matches: [storedMatch('m1')],
  games: [storedGame('g1')],
  settings: { preferredDouble: 16 },
};

function fileWith(changes: Record<string, unknown>): string {
  return JSON.stringify({ ...(JSON.parse(serializeBackup(data, CREATED)) as Record<string, unknown>), ...changes });
}

describe('Sicherungsdatei', () => {
  it('liest genau das zurück, was gesichert wurde', () => {
    expect(parseBackup(serializeBackup(data, CREATED))).toEqual({
      ok: true,
      value: { createdAt: CREATED, data, unreadable: 0 },
    });
  });

  it('kommt ohne gespeicherte Einstellungen aus', () => {
    const r = parseBackup(serializeBackup({ ...data, settings: null }, CREATED));
    expect(r.ok && r.value.data.settings).toBeNull();
    expect(r.ok && r.value.unreadable).toBe(0);
  });

  it('verträgt ein BOM am Dateianfang', () => {
    expect(parseBackup(`\uFEFF${serializeBackup(data, CREATED)}`).ok).toBe(true);
  });

  it('sichert Doppel- und Check-in-Training samt Darts und ausgeloster Reihenfolge', () => {
    const sequence = [...DOUBLES_IN_ORDER].reverse();
    const darts = [{ kind: 'hit', number: 25, multiplier: 2 } as const, MISS];
    const training = (id: string, config: GameConfig) =>
      storedGame(id, {
        participants: [{ kind: 'human', playerId: 'p1' }],
        game: { config, playerCount: 1, darts },
        eventOrigins: ['human', 'human'],
      });
    const games = [
      training('g1', { type: 'doubles', order: 'random', dartsPerDouble: 6, sequence }),
      training('g2', { type: 'checkIn', target: 16, attempts: 20 }),
    ];
    const r = parseBackup(serializeBackup({ ...data, games }, CREATED));
    expect(r.ok && r.value.data.games).toEqual(games);
    expect(r.ok && r.value.unreadable).toBe(0);
  });

  it("sichert Bob's 27 und die 121er-Leiter samt Darts", () => {
    const training = (id: string, config: GameConfig) =>
      storedGame(id, {
        participants: [{ kind: 'human', playerId: 'p1' }],
        game: { config, playerCount: 1, darts: [{ kind: 'hit', number: 1, multiplier: 2 }, MISS] },
        eventOrigins: ['human', 'human'],
      });
    const games = [training('g1', { type: 'bobs27' }), training('g2', { type: 'ladder', rounds: 20 })];
    const r = parseBackup(serializeBackup({ ...data, games }, CREATED));
    expect(r.ok && r.value.data.games).toEqual(games);
    expect(r.ok && r.value.unreadable).toBe(0);
  });

  it('trägt Version 3, damit eine App ohne diese Übungen zum Aktualisieren auffordert', () => {
    expect(JSON.parse(serializeBackup(data, CREATED))).toMatchObject({ formatVersion: 3 });
  });

  it.each([1, 2])('liest weiterhin Dateien der Version %i', (formatVersion) => {
    expect(parseBackup(fileWith({ formatVersion }))).toEqual({
      ok: true,
      value: { createdAt: CREATED, data, unreadable: 0 },
    });
  });

  it('migriert Spiele älterer Datensatzversionen', () => {
    const v1: Record<string, unknown> = { ...storedMatch('m1'), schemaVersion: 1 };
    delete v1.abortedAt;
    const r = parseBackup(fileWith({ matches: [v1] }));
    expect(r.ok && r.value.data.matches).toEqual([storedMatch('m1')]);
  });

  it('lässt unlesbare Einträge aus, zählt sie und behält den Rest', () => {
    const r = parseBackup(
      fileWith({
        players: [andy, { id: 'x' }],
        matches: [storedMatch('m1'), { ...storedMatch('m2'), eventOrigins: [] }],
        games: [null, storedGame('g1')],
        settings: { preferredDouble: 99 },
      }),
    );
    expect(r).toEqual({ ok: true, value: { createdAt: CREATED, data: { ...data, settings: null }, unreadable: 4 } });
  });

  it.each<[string, string, string]>([
    ['kein JSON', 'hallo', 'NOT_BACKUP'],
    ['abgeschnittene Datei', serializeBackup(data, CREATED).slice(0, -20), 'NOT_BACKUP'],
    ['JSON ohne Objekt', '[]', 'NOT_BACKUP'],
    ['fremde Datei', '{"format":"x"}', 'NOT_BACKUP'],
    ['neuere Version', fileWith({ formatVersion: 4 }), 'NEWER_VERSION'],
    ['unbekannter Abschnitt', fileWith({ turniere: [] }), 'NEWER_VERSION'],
    ['Spiel einer neueren App', fileWith({ matches: [{ ...storedMatch('m1'), schemaVersion: 3 }] }), 'NEWER_VERSION'],
    ['Training einer neueren App', fileWith({ games: [{ ...storedGame('g1'), schemaVersion: 2 }] }), 'NEWER_VERSION'],
    ['Einstellungen einer neueren App', fileWith({ settings: { schemaVersion: 2 } }), 'NEWER_VERSION'],
    ['Version ist keine Zahl', fileWith({ formatVersion: 'x' }), 'DAMAGED'],
    ['Version 0', fileWith({ formatVersion: 0 }), 'DAMAGED'],
    ['kein Datum', fileWith({ createdAt: 'gestern' }), 'DAMAGED'],
    ['Datum fehlt', fileWith({ createdAt: 5 }), 'DAMAGED'],
    ['Spieler fehlen', fileWith({ players: undefined }), 'DAMAGED'],
    ['Spiele fehlen', fileWith({ matches: {} }), 'DAMAGED'],
    ['Trainings fehlen', fileWith({ games: null }), 'DAMAGED'],
    ['Einstellungen fehlen', fileWith({ settings: undefined }), 'DAMAGED'],
  ])('lehnt die ganze Datei ab: %s', (_, text, reason) => {
    expect(parseBackup(text)).toEqual({ ok: false, error: { code: 'INVALID_BACKUP', reason } });
  });
});
