import type { BackupRepository, GameRepository, MatchRepository, PlayerRepository, SettingsRepository } from './ports';

export interface Store {
  players: PlayerRepository;
  matches: MatchRepository;
  games: GameRepository;
  settings: SettingsRepository;
  backup: BackupRepository;
}

export interface StoreSelection {
  store: Store;
  /** `true`, wenn der Hauptspeicher nicht verfügbar ist und Daten nur im Arbeitsspeicher liegen. */
  inMemoryFallback: boolean;
}

/**
 * Prüft den Hauptspeicher beim Start. Ist er nicht verfügbar (z. B. IndexedDB im privaten Modus),
 * läuft die App mit dem Ersatzspeicher weiter; andere Fehler bleiben beim Hauptspeicher und werden in der UI gemeldet.
 */
export async function selectStore(primary: Store, createFallback: () => Store): Promise<StoreSelection> {
  try {
    const probe = await primary.players.list();
    if (!probe.ok && probe.error.code === 'STORAGE_UNAVAILABLE') {
      return { store: createFallback(), inMemoryFallback: true };
    }
    return { store: primary, inMemoryFallback: false };
  } catch {
    return { store: createFallback(), inMemoryFallback: true };
  }
}
