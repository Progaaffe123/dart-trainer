import { describe, expect, it, vi } from 'vitest';
import { err, ok } from '../core/result';
import { createInMemoryStore } from './inMemoryRepositories';
import type { PlayerRepository, StorageError } from './ports';
import { selectStore } from './storeSelection';

function primaryWith(list: PlayerRepository['list']) {
  const base = createInMemoryStore();
  return { players: { ...base.players, list }, matches: base.matches };
}

describe('selectStore', () => {
  it('nutzt den Hauptspeicher, wenn die Probe gelingt', async () => {
    const primary = primaryWith(() => Promise.resolve(ok([])));
    const fallback = vi.fn(() => createInMemoryStore());
    const r = await selectStore(primary, fallback);
    expect(r.store).toBe(primary);
    expect(r.inMemoryFallback).toBe(false);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('wechselt bei STORAGE_UNAVAILABLE in den Arbeitsspeicher und meldet das', async () => {
    const primary = primaryWith(() =>
      Promise.resolve(err<StorageError>({ code: 'STORAGE_UNAVAILABLE', message: 'weg' })),
    );
    const fallback = createInMemoryStore();
    const r = await selectStore(primary, () => fallback);
    expect(r.store).toBe(fallback);
    expect(r.inMemoryFallback).toBe(true);
  });

  it.each<StorageError['code']>(['CORRUPT_DATA', 'UNKNOWN', 'QUOTA_EXCEEDED'])(
    'bleibt bei %s beim Hauptspeicher, damit der Fehler sichtbar wird',
    async (code) => {
      const primary = primaryWith(() => Promise.resolve(err<StorageError>({ code, message: 'x' })));
      const fallback = vi.fn(() => createInMemoryStore());
      const r = await selectStore(primary, fallback);
      expect(r.store).toBe(primary);
      expect(r.inMemoryFallback).toBe(false);
      expect(fallback).not.toHaveBeenCalled();
    },
  );

  it('wechselt auch, wenn die Probe eine Ausnahme wirft', async () => {
    const primary = primaryWith(() => Promise.reject(new Error('boom')));
    const fallback = createInMemoryStore();
    const r = await selectStore(primary, () => fallback);
    expect(r.store).toBe(fallback);
    expect(r.inMemoryFallback).toBe(true);
  });
});
