import { useRef, useState } from 'react';
import { describeAppError } from '../../app/appError';
import { changesNothing, type MergeSummary } from '../../app/backupMerge';
import type { BackupPreview } from '../../app/backupService';
import { ErrorBanner } from '../components/ErrorBanner';
import { deliverFile } from '../deliverFile';
import { useServices } from '../services';

interface ReadyFile {
  file: File;
  /** Umfang als Text, z. B. „2 Spiele und 1 Spieler“. */
  content: string;
}

const games = (n: number): string => (n === 1 ? '1 Spiel' : `${String(n)} Spiele`);
const entries = (n: number): string => (n === 1 ? '1 Eintrag' : `${String(n)} Einträge`);
const verb = (n: number, one: string, many: string): string => (n === 1 ? one : many);

function describePreview({ summary: s, backup }: BackupPreview): string[] {
  const lines: string[] = [];
  if (s.gamesAdded > 0) lines.push(`${games(s.gamesAdded)} ${verb(s.gamesAdded, 'kommt', 'kommen')} dazu.`);
  if (s.gamesUpdated > 0) {
    lines.push(
      `${games(s.gamesUpdated)} auf diesem Gerät ${verb(s.gamesUpdated, 'wird', 'werden')} durch den neueren Stand aus der Sicherung ersetzt.`,
    );
  }
  if (s.gamesKept > 0) {
    lines.push(
      `${games(s.gamesKept)} ${verb(s.gamesKept, 'ist schon da und bleibt', 'sind schon da und bleiben')} unverändert.`,
    );
  }
  if (s.playersAdded > 0) {
    lines.push(`${String(s.playersAdded)} Spieler ${verb(s.playersAdded, 'kommt', 'kommen')} dazu.`);
  }
  if (s.settingsTaken) lines.push('Dein Lieblingsdoppel wird übernommen.');
  if (backup.unreadable > 0) {
    lines.push(
      `${entries(backup.unreadable)} der Sicherung ${verb(backup.unreadable, 'ist nicht lesbar und wird', 'sind nicht lesbar und werden')} ausgelassen.`,
    );
  }
  return lines;
}

function describeRestored(s: MergeSummary): string {
  return `Eingespielt: ${games(s.gamesAdded)} neu, ${String(s.gamesUpdated)} aktualisiert, ${String(s.playersAdded)} Spieler neu.`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function BackupScreen({ onBack }: { onBack: () => void }) {
  const { backupService } = useServices();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [ready, setReady] = useState<ReadyFile | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  /** Eine Aktion zur Zeit; alte Meldungen verschwinden, bevor die neue beginnt. */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const deliver = async (next: ReadyFile, secondTap: boolean) => {
    const delivery = await deliverFile(next.file);
    setReady(delivery.status === 'needsTap' ? next : null);
    switch (delivery.status) {
      case 'shared':
        setStatus(`Gesichert: ${next.content}.`);
        break;
      case 'downloaded':
        setStatus(`Die Sicherung wird heruntergeladen: ${next.content}.`);
        break;
      case 'cancelled':
        setStatus('Abgebrochen. Die Sicherung wurde nicht gespeichert.');
        break;
      case 'needsTap':
        if (secondTap) setError('Das Teilen-Menü ließ sich nicht öffnen. Bitte die App neu starten und es noch einmal versuchen.');
        else setStatus('Die Sicherung ist fertig. Tippe auf „Datei jetzt speichern“.');
        break;
      case 'failed':
        setError(`Die Sicherung konnte nicht gespeichert werden: ${delivery.message}`);
        break;
    }
  };

  const save = () =>
    run(async () => {
      if (ready !== null) {
        await deliver(ready, true);
        return;
      }
      const created = await backupService.create();
      if (!created.ok) {
        setError(describeAppError(created.error));
        return;
      }
      const { fileName, content, players, games: count, skipped } = created.value;
      const file = new File([content], fileName, { type: 'application/json' });
      if (skipped > 0) {
        setError(
          `${entries(skipped)} auf diesem Gerät ${verb(skipped, 'ist nicht lesbar und fehlt', 'sind nicht lesbar und fehlen')} in der Sicherung.`,
        );
      }
      await deliver({ file, content: `${games(count)} und ${String(players)} Spieler` }, false);
    });

  const choose = (file: File) =>
    run(async () => {
      setPreview(null);
      let text: string;
      try {
        text = await file.text();
      } catch (e) {
        setError(`Die Datei konnte nicht gelesen werden: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
      const checked = await backupService.preview(text);
      if (checked.ok) setPreview(checked.value);
      else setError(describeAppError(checked.error));
    });

  const restore = (chosen: BackupPreview) =>
    run(async () => {
      const restored = await backupService.restore(chosen.backup);
      if (!restored.ok) {
        setError(describeAppError(restored.error));
        return;
      }
      setPreview(null);
      setStatus(describeRestored(restored.value));
    });

  return (
    <main className="screen">
      <button type="button" className="btn btn--small" onClick={onBack}>
        ← Zurück
      </button>
      <h1>Sicherung</h1>
      {error !== null && (
        <ErrorBanner
          message={error}
          onDismiss={() => {
            setError(null);
          }}
        />
      )}
      <p className="hint" role="status">
        {status ?? ''}
      </p>
      <section className="stack">
        <h2>Sichern</h2>
        <p className="hint">
          Speichert alle Spiele, Spieler und Einstellungen als Datei. Wähle danach „In Dateien sichern“ und am besten
          iCloud Drive, dann ist sie auch auf deinen anderen Geräten.
        </p>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>
          {ready === null ? 'Sicherung erstellen' : 'Datei jetzt speichern'}
        </button>
      </section>
      <section className="stack">
        <h2>Einspielen</h2>
        <p className="hint">
          Holt Spiele aus einer Sicherung zurück. Was schon auf diesem Gerät ist, wird nicht gelöscht. Du siehst vorher,
          was sich ändert.
        </p>
        <button type="button" className="btn" disabled={busy} onClick={() => picker.current?.click()}>
          Datei auswählen
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          aria-label="Sicherung auswählen"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Leeren, damit dieselbe Datei noch einmal gewählt werden kann.
            e.target.value = '';
            if (file !== undefined) void choose(file);
          }}
        />
        {preview !== null && (
          <PreviewCard
            preview={preview}
            busy={busy}
            onRestore={() => void restore(preview)}
            onCancel={() => {
              setPreview(null);
            }}
          />
        )}
      </section>
    </main>
  );
}

interface PreviewCardProps {
  preview: BackupPreview;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
}

function PreviewCard({ preview, busy, onRestore, onCancel }: PreviewCardProps) {
  const nothing = changesNothing(preview.summary);
  const complete = nothing && preview.backup.unreadable === 0;
  return (
    <div className="list__item stack">
      <h3 className="preview__title">Sicherung vom {formatDate(preview.backup.createdAt)}</h3>
      {complete ? (
        <p className="preview__line">Alles aus dieser Sicherung ist schon auf diesem Gerät. Es gibt nichts einzuspielen.</p>
      ) : (
        describePreview(preview).map((line) => (
          <p key={line} className="preview__line">
            {line}
          </p>
        ))
      )}
      <div className="dialog__actions">
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          {nothing ? 'Schließen' : 'Abbrechen'}
        </button>
        {!nothing && (
          <button type="button" className="btn btn--primary" disabled={busy} onClick={onRestore}>
            Einspielen
          </button>
        )}
      </div>
    </div>
  );
}
