import { useEffect, useState } from 'react';
import { describeAppError } from '../app/appError';
import type { TrainingRecord } from '../app/gameService';
import type { TrainingConfig } from '../core/games/game';
import { useServices } from './services';

/** `loading`: noch unbekannt; `failed` trägt die verständliche Meldung. */
export type RecordState = { status: 'loading' } | { status: 'failed'; message: string } | ({ status: 'ready' } & TrainingRecord);

export interface RecordQuery {
  config: TrainingConfig;
  playerId: string;
  /** Dieses Spiel nicht mitzählen. */
  exceptId?: string;
}

/** Lädt den Rekord zu Regeln und Spieler; `refresh` lädt bei Änderung neu. `null` lädt nichts. */
export function useTrainingRecord(query: RecordQuery | null, refresh: unknown = null): RecordState {
  const { gameService } = useServices();
  const [loaded, setLoaded] = useState<{ key: string; state: RecordState } | null>(null);
  // Als Text, damit gleiche Regeln in einem neuen Objekt kein erneutes Laden auslösen.
  const key = query === null ? null : JSON.stringify(query);

  useEffect(() => {
    if (key === null) return;
    let active = true;
    const { config, playerId, exceptId } = JSON.parse(key) as RecordQuery;
    void gameService.record(config, playerId, exceptId).then((r) => {
      if (!active) return;
      setLoaded({
        key,
        state: r.ok
          ? { status: 'ready', ...r.value }
          : { status: 'failed', message: `Der Rekord konnte nicht geladen werden: ${describeAppError(r.error)}` },
      });
    });
    return () => {
      active = false;
    };
  }, [gameService, key, refresh]);

  // Ein Ergebnis zu anderen Regeln gilt nicht mehr.
  return key !== null && loaded?.key === key ? loaded.state : { status: 'loading' };
}

/** Hinweis auf nicht lesbare alte Ergebnisse, sonst `null`. */
export function describeSkipped(skipped: number): string | null {
  if (skipped === 0) return null;
  const what =
    skipped === 1
      ? '1 gespeichertes Ergebnis konnte nicht gelesen werden.'
      : `${String(skipped)} gespeicherte Ergebnisse konnten nicht gelesen werden.`;
  return `${what} Der Rekord kann unvollständig sein.`;
}
