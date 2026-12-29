import { ok, type Result } from '../core/result';
import type { DataSet, StorageError } from './ports';
import { settingsRecord, validateSettings } from './validateSettings';
import { validateStoredGame } from './validateStoredGame';
import { validatePlayer, validateStoredMatch } from './validateStoredMatch';

/** Prüft zu schreibende Daten vollständig; der erste ungültige Datensatz lehnt alles ab. */
export function validateDataSet(data: DataSet): Result<DataSet, StorageError> {
  const checked: DataSet = { players: [], matches: [], games: [], settings: null };
  for (const player of data.players) {
    const r = validatePlayer(player);
    if (!r.ok) return r;
    checked.players.push(r.value);
  }
  for (const match of data.matches) {
    const r = validateStoredMatch(structuredClone(match));
    if (!r.ok) return r;
    checked.matches.push(r.value);
  }
  for (const game of data.games) {
    const r = validateStoredGame(structuredClone(game));
    if (!r.ok) return r;
    checked.games.push(r.value);
  }
  if (data.settings !== null) {
    const r = validateSettings(settingsRecord(data.settings));
    if (!r.ok) return r;
    checked.settings = r.value;
  }
  return ok(checked);
}
