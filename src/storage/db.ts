import Dexie, { type Table } from 'dexie';

export const DB_NAME = 'dart-app';

export interface DbOptions {
  indexedDB?: IDBFactory;
  IDBKeyRange?: typeof IDBKeyRange;
  name?: string;
}

/**
 * Tabellen sind absichtlich `unknown`: Alles Gelesene wird vor der Verwendung validiert
 * (validateStoredMatch, validateStoredGame, validatePlayer), nichts wird blind als Typ angenommen.
 */
export class DartDb extends Dexie {
  players!: Table<unknown, string>;
  matches!: Table<unknown, string>;
  settings!: Table<unknown, string>;
  games!: Table<unknown, string>;

  constructor(options: DbOptions = {}) {
    super(options.name ?? DB_NAME, {
      ...(options.indexedDB === undefined ? {} : { indexedDB: options.indexedDB }),
      ...(options.IDBKeyRange === undefined ? {} : { IDBKeyRange: options.IDBKeyRange }),
    });
    this.version(1).stores({
      players: 'id',
      matches: 'id, finishedAt, updatedAt',
    });
    // Version 2 legt nur die Einstellungen an; Spieler und Spiele bleiben unberührt.
    // Spiel-Datensätze der Version 1 werden beim Lesen migriert (validateStoredMatch).
    this.version(2).stores({
      settings: 'id',
    });
    // Version 3 legt nur die Tabelle für Trainingsspiele und Cricket an; alles andere bleibt unberührt.
    this.version(3).stores({
      games: 'id',
    });
  }
}

/** Bittet den Browser, den Speicher nicht automatisch zu löschen. Wirft nie. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined') return false;
    // Die Typen sehen `storage` als immer vorhanden; ältere Browser haben es nicht.
    const storage = navigator.storage as StorageManager | undefined;
    if (typeof storage?.persist !== 'function') return false;
    return await storage.persist();
  } catch {
    return false;
  }
}
