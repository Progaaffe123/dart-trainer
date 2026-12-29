import { describe, expect, it } from 'vitest';
import { storedGame } from '../testing/repositoryContract';
import { validateStoredGame } from './validateStoredGame';

describe('validateStoredGame', () => {
  it('akzeptiert einen gültigen Datensatz unverändert', () => {
    expect(validateStoredGame(storedGame('g1'))).toEqual({ ok: true, value: storedGame('g1') });
  });

  const base = storedGame('g1');
  const { game } = base;
  it.each<[string, unknown, string]>([
    ['kein Datensatz', 'x', 'kein Datensatz'],
    ['unbekannte Version', { ...base, schemaVersion: 2 }, 'unbekannte Datensatzversion'],
    ['fehlendes Datum', { ...base, createdAt: 1 }, 'Pflichtfelder fehlen'],
    ['falsches Ende', { ...base, finishedAt: 5 }, 'Beendet-Zeitpunkt ungültig'],
    ['fehlender Abbruch', { ...base, abortedAt: undefined }, 'Abbruch-Zeitpunkt ungültig'],
    ['beendet und abgebrochen', { ...base, finishedAt: 'a', abortedAt: 'b' }, 'zugleich beendet und abgebrochen'],
    ['Teilnehmer fehlen', { ...base, participants: null }, 'Teilnehmer ungültig'],
    ['Teilnehmer kaputt', { ...base, participants: [{ kind: 'human' }, { kind: 'alien' }] }, 'Teilnehmer ungültig'],
    ['Spielstand fehlt', { ...base, game: null }, 'Spielstand fehlt'],
    ['Darts fehlen', { ...base, game: { ...game, darts: 'x' } }, 'Spielstand unvollständig'],
    ['Teilnehmerzahl', { ...base, game: { ...game, playerCount: 3 } }, 'Teilnehmerzahl passt nicht zum Spiel'],
    ['Herkunft', { ...base, eventOrigins: ['human'] }, 'Ereignisherkunft passt nicht zum Protokoll'],
    ['Regeln', { ...base, game: { ...game, config: { type: 'x' } } }, 'Spielregeln ungültig'],
    ['Dart', { ...base, game: { ...game, darts: [game.darts[0], { kind: 'hit', number: 99, multiplier: 1 }] } }, 'Dart 2 ungültig'],
  ])('meldet %s als beschädigt', (_, raw, reason) => {
    const r = validateStoredGame(raw, 'g1');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('CORRUPT_DATA');
      expect(r.error.message).toContain(reason);
      expect(r.error.message).toContain('g1');
    }
  });

  it('meldet Darts nach dem Spielende', () => {
    const darts = Array.from({ length: 16 }, () => ({ kind: 'miss' }));
    const r = validateStoredGame({
      ...base,
      participants: [{ kind: 'human', playerId: 'p1' }],
      game: { config: { type: 'scoring', target: 20, visits: 5 }, playerCount: 1, darts },
      eventOrigins: darts.map(() => 'human'),
    });
    expect(!r.ok && r.error.message).toContain('Darts nach dem Spielende');
  });
});
