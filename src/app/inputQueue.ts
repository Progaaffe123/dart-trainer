import { computeState } from '../core/x01/match';
import type { Result } from '../core/result';
import type { AppError } from './appError';
import type { StoredMatch } from './ports';

export interface QueuedInput {
  /**
   * `score`: Dart oder Summe eines Menschen; nur diese gehören fest zum Spieler am Zug.
   * `abort`: Spiel abbrechen; läuft wie alles andere erst nach den wartenden Eingaben.
   */
  kind: 'score' | 'undo' | 'bot' | 'abort';
  /** Kurz für Aufzählungen, z. B. „S20“. */
  name: string;
  /** Im Satz, z. B. „Der Dart S20“. */
  label: string;
  run: () => Promise<Result<StoredMatch, AppError>>;
}

export type Failure = { error: AppError } | { thrown: string };

/** Warum wartende Darts nicht gebucht wurden. */
export type DiscardReason = 'botTurn' | 'visitEnded';

export interface Discarded {
  /** Namen der Eingaben, die nicht gezählt wurden. */
  dropped: string[];
  /** Namen der nicht gezählten Eingaben, die ein direkt folgendes Rückgängig gemeint hat. */
  undone: string[];
}

export interface QueueReport {
  /** Anzahl der laufenden und wartenden Eingaben. */
  size: (size: number) => void;
  saved: (input: QueuedInput, stored: StoredMatch) => void;
  /**
   * `lost`: wie viele wartende Eingaben deswegen ebenfalls verworfen wurden; `dropped` sind genau
   * diese (z. B. um einen mit verworfenen Abbruch klar zu melden).
   */
  failed: (input: QueuedInput, failure: Failure, lost: number, dropped: readonly QueuedInput[]) => void;
  discarded: (inputs: Discarded, reason: DiscardReason) => void;
}

/** Warum nach dieser Eingabe kein weiterer wartender Dart mehr zum selben Spieler gehört. */
function blocked(input: QueuedInput, stored: StoredMatch): DiscardReason | null {
  const state = computeState(stored.match);
  if (state.winner === null && stored.participants[state.currentPlayer]?.kind === 'bot') return 'botTurn';
  const last = state.visits[state.visits.length - 1];
  // Nach dem dritten Dart ist jeder weitere Tipp ohnehin für den nächsten Spieler gedacht.
  const cutShort = last !== undefined && (last.checkout || (last.bust && last.dartsThrown < 3));
  const endedEarly = cutShort && state.currentVisitDarts.length === 0;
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
        const reason = blocked(input, result.value);
        if (reason !== null) this.discardLeading(reason);
        return;
      }
      // Der Tipp kam, bevor die Tastatur gesperrt war: kein Fehler, sondern wie ein wartender Dart verworfen.
      if (result.error.code === 'NOT_HUMAN_TURN' && input.kind === 'score') {
        this.discardLeading('botTurn');
        return;
      }
      failure = { error: result.error };
    } catch (e) {
      failure = { thrown: e instanceof Error ? e.message : String(e) };
    }
    const dropped = this.items.slice(1);
    this.items = [];
    this.report.failed(input, failure, dropped.length, dropped);
  }

  /**
   * Verwirft die Darts am Anfang der Schlange. Ein Rückgängig direkt dahinter meint den letzten
   * davon und löst sonst nichts aus; erst weitere Rückgängig treffen gezählte Darts.
   */
  private discardLeading(reason: DiscardReason): void {
    const dropped: string[] = [];
    const undone: string[] = [];
    for (let next = this.items[0]; next !== undefined; next = this.items[0]) {
      if (next.kind === 'score') dropped.push(next.name);
      else if (next.kind === 'undo' && dropped.length > 0) undone.unshift(...dropped.splice(-1));
      else break;
      this.items.shift();
    }
    if (dropped.length > 0 || undone.length > 0) this.report.discarded({ dropped, undone }, reason);
  }
}
