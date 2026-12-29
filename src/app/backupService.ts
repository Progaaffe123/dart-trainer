import { err, ok, type Result } from '../core/result';
import type { AppError } from './appError';
import { parseBackup, serializeBackup, type Backup } from './backupFile';
import { mergeData, type MergeSummary } from './backupMerge';
import type { BackupRepository } from './ports';

export interface BackupFile {
  fileName: string;
  content: string;
  players: number;
  games: number;
  /** So viele Einträge auf dem Gerät waren nicht lesbar und fehlen in der Datei. */
  skipped: number;
}

export interface BackupPreview {
  backup: Backup;
  summary: MergeSummary;
}

const two = (n: number): string => String(n).padStart(2, '0');

function fileNameFor(d: Date): string {
  const day = `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return `andys-darts-${day}-${two(d.getHours())}${two(d.getMinutes())}.json`;
}

/** Sichern aller Daten als Datei und Einspielen, ohne vorhandene Spiele zu verlieren. */
export class BackupService {
  constructor(
    private readonly repository: BackupRepository,
    private readonly clock: () => Date,
  ) {}

  async create(): Promise<Result<BackupFile, AppError>> {
    const read = await this.repository.readAll();
    if (!read.ok) return err({ code: 'STORAGE', error: read.error });
    const { data, skipped } = read.value;
    const games = data.matches.length + data.games.length;
    if (data.players.length + games === 0 && data.settings === null) {
      if (skipped.length === 0) return err({ code: 'NOTHING_TO_BACK_UP' });
      const message = 'Kein gespeicherter Eintrag ist lesbar, deshalb wurde keine Sicherung erstellt.';
      return err({ code: 'STORAGE', error: { code: 'CORRUPT_DATA', message } });
    }
    const now = this.clock();
    return ok({
      fileName: fileNameFor(now),
      content: serializeBackup(data, now.toISOString()),
      players: data.players.length,
      games,
      skipped: skipped.length,
    });
  }

  /** Prüft die Datei und sagt, was das Einspielen ändern würde; schreibt nichts. */
  async preview(text: string): Promise<Result<BackupPreview, AppError>> {
    const backup = parseBackup(text);
    if (!backup.ok) return backup;
    const read = await this.repository.readAll();
    if (!read.ok) return err({ code: 'STORAGE', error: read.error });
    const { data, skipped } = read.value;
    const plan = mergeData(data, backup.value.data, new Set(skipped.map((s) => s.id)));
    return ok({ backup: backup.value, summary: plan.summary });
  }

  /** Spielt die Sicherung ganz oder gar nicht ein, gerechnet mit dem Stand im Moment des Schreibens. */
  async restore(backup: Backup): Promise<Result<MergeSummary, AppError>> {
    let summary = mergeData(backup.data, backup.data).summary;
    const written = await this.repository.update((current, unreadable) => {
      const plan = mergeData(current, backup.data, unreadable);
      summary = plan.summary;
      return plan.write;
    });
    return written.ok ? ok(summary) : err({ code: 'STORAGE', error: written.error });
  }
}
