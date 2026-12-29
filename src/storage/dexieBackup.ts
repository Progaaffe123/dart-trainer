import type { BackupRepository, DataSet, SkippedRecord, StorageError } from '../app/ports';
import { validateDataSet } from '../app/validateDataSet';
import { SETTINGS_ID, settingsRecord, validateSettings } from '../app/validateSettings';
import { validateStoredGame } from '../app/validateStoredGame';
import { validatePlayer, validateStoredMatch } from '../app/validateStoredMatch';
import { ok, type Result } from '../core/result';
import type { DartDb } from './db';
import { guard, validateRows } from './rows';

/** Liest alle Tabellen; unlesbare Datensätze werden übersprungen und gemeldet, nie fatal. */
async function readTables(db: DartDb): Promise<{ data: DataSet; skipped: SkippedRecord[] }> {
  const players = validateRows(await db.players.toArray(), validatePlayer);
  const matches = validateRows(await db.matches.toArray(), validateStoredMatch);
  const games = validateRows(await db.games.toArray(), validateStoredGame);
  const rawSettings = await db.settings.get(SETTINGS_ID);
  const settings = validateRows(rawSettings === undefined ? [] : [rawSettings], validateSettings);
  return {
    data: {
      players: players.records,
      matches: matches.records,
      games: games.records,
      settings: settings.records[0] ?? null,
    },
    skipped: [...players.skipped, ...matches.skipped, ...games.skipped, ...settings.skipped],
  };
}

export function createBackup(db: DartDb): BackupRepository {
  const tables = [db.players, db.matches, db.games, db.settings];
  return {
    readAll: () => guard(() => db.transaction('r', tables, async () => ok(await readTables(db)))),
    update: (plan) =>
      guard(() =>
        // Ein Fehler beim Schreiben bricht die Transaktion ab und nimmt alles zurück.
        db.transaction('rw', tables, async (): Promise<Result<void, StorageError>> => {
          const { data, skipped } = await readTables(db);
          const checked = validateDataSet(plan(data, new Set(skipped.map((s) => s.id))));
          if (!checked.ok) return checked;
          const { players, matches, games, settings } = checked.value;
          for (const player of players) await db.players.put(player);
          for (const match of matches) await db.matches.put(match);
          for (const game of games) await db.games.put(game);
          if (settings !== null) await db.settings.put(settingsRecord(settings));
          return ok(undefined);
        }),
      ),
  };
}
