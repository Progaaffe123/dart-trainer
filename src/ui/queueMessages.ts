import { describeAppError } from '../app/appError';
import type { Discarded, DiscardReason, Failure, QueuedInput } from '../app/inputQueue';

/** Speicherfehler bei einer Eingabe: der Wurf ist weder gespeichert noch gezählt. */
export function describeFailure(input: Pick<QueuedInput, 'kind' | 'label'>, failure: Failure): string {
  if ('thrown' in failure) return `Unerwarteter Fehler: ${failure.thrown} Es wurde nichts verändert.`;
  const text = describeAppError(failure.error);
  if (input.kind === 'abort') return `Das Spiel wurde nicht abgebrochen: ${text}`;
  const what = input.label;
  return failure.error.code === 'STORAGE' ? `Nicht gespeichert: ${what} wurde nicht gezählt. ${text}` : text;
}

export function describeLost(lost: number): string {
  if (lost === 0) return '';
  return lost === 1
    ? ' 1 weitere Eingabe wurde ebenfalls nicht gezählt.'
    : ` ${String(lost)} weitere Eingaben wurden ebenfalls nicht gezählt.`;
}

const DISCARD_REASONS: Readonly<Record<DiscardReason, string>> = {
  botTurn: 'Der Bot ist am Zug.',
  visitEnded: 'Die Aufnahme war mit Bust oder Checkout beendet.',
  gameEnded: 'Das Spiel war damit beendet.',
};

export function describeDiscarded({ dropped, undone }: Discarded, reason: DiscardReason): string {
  const which = undone.length === 1 ? 'die nicht gezählte Eingabe' : 'die nicht gezählten Eingaben';
  const taken = `${which} ${undone.join(', ')}`;
  const undoNote = `Rückgängig hat nur ${taken} zurückgenommen`;
  if (dropped.length === 0) return `${undoNote}: ${DISCARD_REASONS[reason]}`;
  const what = dropped.length === 1 ? '1 Eingabe wurde' : `${String(dropped.length)} Eingaben wurden`;
  const message = `${what} nicht gezählt (${dropped.join(', ')}): ${DISCARD_REASONS[reason]}`;
  return undone.length === 0 ? message : `${message} ${undoNote}.`;
}
