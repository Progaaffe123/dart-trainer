import { computeState } from '../core/x01/match';
import type { Result } from '../core/result';
import type { AppError } from './appError';
import type { StoredMatch } from './ports';

export interface QueuedInput {
  /** `score`: Dart oder Summe eines Menschen; nur diese gehören fest zum Spieler am Zug. */
  kind: 'score' | 'undo' | 'bot';
  /** Für Meldungen, z. B. „Der Dart S20“. */
  label: string;
  run: () => Promise<Result<StoredMatch, AppError>>;
}

export type Failure = { error: AppError } | { thrown: string };

/** Warum wartende Darts nicht gebucht wurden. */
export type DiscardReason = 'botTurn' | 'visitEnded';

export interface QueueReport {
  /** Anzahl der laufenden und wartenden Eingaben. */
  size: (size: number) => void;
  saved: (input: QueuedInput, stored: StoredMatch) => void;
  /** `lost`: wie viele wartende Eingaben deswegen ebenfalls verworfen wurden. */
  failed: (input: QueuedInput, failure: Failure, lost: number) => void;
  discarded: (count: number, reason: DiscardReason) => void;
}

/** Warum nach dieser Eingabe kein weiterer wartender Dart mehr zum selben Spieler gehört. */
function blocked(input: QueuedInput, stored: StoredMatch): DiscardReason | null {
  const state = computeState(stored.match);
  if (state.winner === null && stored.participants[state.currentPlayer]?.kind === 'bot') return 'botTurn';
  const last = state.visits[state.visits.length - 1];
  const endedEarly = last !== undefined && (last.bust || last.checkout) && state.currentVisitDarts.length === 0;
  return input.kind === 'score' && endedEarly ? 'visitEnded' : null;
}

/**
 * Führt Eingaben streng nacheinander aus; keine geht still verloren. Nach einem Fehler wird der
 * Rest verworfen, weil er auf dem nicht gespeicherten Stand aufbauen würde.
 */
export class InputQueue {
  private items: QueuedInput[] = [];
  private running = false;

  constructor(private readonly report: QueueReport) {}

  get size(): number {
    return this.items.length;
  }

  push(input: QueuedInput): void {
    this.items.push(input);
    this.report.size(this.items.length);
    if (!this.running) void this.drain();
  }

  private async drain(): Promise<void> {
    this.running = true;
    for (let input = this.items[0]; input !== undefined; input = this.items[0]) {
      await this.execute(input);
      this.report.size(this.items.length);
    }
    this.running = false;
  }

  /** Führt die vorderste Eingabe aus und entfernt sie samt allem, was nicht mehr gelten darf. */
  private async execute(input: QueuedInput): Promise<void> {
    let failure: Failure;
    try {
      const result = await input.run();
      if (result.ok) {
        this.items.shift();
        this.report.saved(input, result.value);
        this.discardBlocked(input, result.value);
        return;
      }
      failure = { error: result.error };
    } catch (e) {
      failure = { thrown: e instanceof Error ? e.message : String(e) };
    }
    const lost = this.items.length - 1;
    this.items = [];
    this.report.failed(input, failure, lost);
  }

  /** Verwirft die Darts am Anfang der Schlange; ab dem nächsten Rückgängig gilt sie wieder. */
  private discardBlocked(input: QueuedInput, stored: StoredMatch): void {
    const reason = blocked(input, stored);
    if (reason === null) return;
    const next = this.items.findIndex((i) => i.kind !== 'score');
    const count = next === -1 ? this.items.length : next;
    if (count === 0) return;
    this.items = this.items.slice(count);
    this.report.discarded(count, reason);
  }
}
