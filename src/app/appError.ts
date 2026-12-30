import type { X01Error } from '../core/x01/match';
import type { StorageError } from './ports';

/** Keine Sicherung dieser App, aus einer neueren App-Version oder im Aufbau beschädigt. */
export type InvalidBackupReason = 'NOT_BACKUP' | 'NEWER_VERSION' | 'DAMAGED';

export type AppError =
  | { code: 'GAME'; error: X01Error }
  | { code: 'STORAGE'; error: StorageError }
  | { code: 'NOT_BOT_TURN' }
  | { code: 'NOT_HUMAN_TURN' }
  | { code: 'MATCH_ABORTED' }
  | { code: 'INVALID_SETUP'; reason: string }
  | { code: 'INVALID_SETTINGS'; reason: string }
  | { code: 'INVALID_BACKUP'; reason: InvalidBackupReason }
  | { code: 'NOTHING_TO_BACK_UP' }
  | { code: 'INVALID_PLAYER_NAME'; reason: 'EMPTY' | 'TOO_LONG' | 'DUPLICATE' };

function describeGameError(e: X01Error): string {
  switch (e.code) {
    case 'MATCH_OVER':
      return 'Das Spiel ist bereits beendet.';
    case 'VISIT_IN_PROGRESS':
      return 'Die Aufnahme läuft noch. Bitte erst die Darts dieser Aufnahme beenden.';
    case 'TOTAL_OUT_OF_RANGE':
      return `Die Summe ${String(e.total)} ist ungültig. Eine Aufnahme hat 0 bis 180 Punkte.`;
    case 'TOTAL_IMPOSSIBLE':
      return `Die Summe ${String(e.total)} ist mit drei Darts nicht möglich.`;
    case 'CHECKOUT_IMPOSSIBLE':
      return `Mit ${String(e.remaining)} Rest ist in dieser Aufnahme kein Checkout möglich.`;
    case 'TOO_FEW_DARTS':
      return `Mit ${String(e.remaining)} Rest braucht ein Checkout mindestens ${String(e.minDarts)} Darts.`;
    case 'INVALID_DART_COUNTS':
      return 'Die Angaben zu geworfenen Darts und Darts auf das Doppel passen nicht zusammen.';
  }
}

function describePlayerNameError(reason: 'EMPTY' | 'TOO_LONG' | 'DUPLICATE'): string {
  switch (reason) {
    case 'EMPTY':
      return 'Bitte einen Namen eingeben.';
    case 'TOO_LONG':
      return 'Der Name darf höchstens 20 Zeichen lang sein.';
    case 'DUPLICATE':
      return 'Einen Spieler mit diesem Namen gibt es schon.';
  }
}

function describeBackupError(reason: InvalidBackupReason): string {
  switch (reason) {
    case 'NOT_BACKUP':
      return 'Diese Datei ist keine Sicherung von Andys Darts oder sie ist unvollständig. Es wurde nichts verändert.';
    case 'NEWER_VERSION':
      return 'Diese Sicherung stammt aus einer neueren Version der App. Bitte die App online neu starten, damit sie sich aktualisiert. Es wurde nichts verändert.';
    case 'DAMAGED':
      return 'Diese Sicherung ist beschädigt und kann nicht eingespielt werden. Es wurde nichts verändert.';
  }
}

/** Verständliche deutsche Meldung für die UI. */
export function describeAppError(e: AppError): string {
  switch (e.code) {
    case 'GAME':
      return describeGameError(e.error);
    case 'STORAGE':
      return `Speichern oder Laden ist fehlgeschlagen: ${e.error.message} Es wurde nichts verändert.`;
    case 'NOT_BOT_TURN':
      return 'Der Bot ist gerade nicht am Zug.';
    case 'NOT_HUMAN_TURN':
      return 'Der Bot ist am Zug. Die Eingabe wurde nicht gezählt.';
    case 'MATCH_ABORTED':
      return 'Das Spiel wurde abgebrochen. Eingaben werden nicht mehr gezählt.';
    case 'INVALID_SETUP':
      return `Das Spiel kann so nicht gestartet werden: ${e.reason}`;
    case 'INVALID_SETTINGS':
      return `Die Einstellung wurde nicht gespeichert: ${e.reason}`;
    case 'INVALID_BACKUP':
      return describeBackupError(e.reason);
    case 'NOTHING_TO_BACK_UP':
      return 'Es gibt noch nichts zu sichern.';
    case 'INVALID_PLAYER_NAME':
      return describePlayerNameError(e.reason);
  }
}
