export type Delivery =
  | { status: 'shared' }
  | { status: 'downloaded' }
  | { status: 'cancelled' }
  /** Der Browser verlangt einen frischen Fingertipp, um das Teilen-Menü zu öffnen. */
  | { status: 'needsTap' }
  | { status: 'failed'; message: string };

/** So lange bleibt die Download-Adresse gültig; ein sofortiges Freigeben kann den Download abbrechen. */
const REVOKE_AFTER_MS = 60_000;

function canShareFile(file: File): boolean {
  // Die Typen sehen `canShare` als immer vorhanden; ältere und manche Desktop-Browser haben es nicht.
  const nav: Partial<Pick<Navigator, 'share' | 'canShare'>> = navigator;
  return typeof nav.share === 'function' && typeof nav.canShare === 'function' && navigator.canShare({ files: [file] });
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
}

/**
 * Gibt eine Datei an das Gerät: über das Teilen-Menü („In Dateien sichern“), sonst als Download.
 * In Home-Bildschirm-Apps auf iOS sind Downloads unzuverlässig, deshalb hat das Teilen Vorrang.
 */
export async function deliverFile(file: File): Promise<Delivery> {
  try {
    if (!canShareFile(file)) {
      download(file);
      return { status: 'downloaded' };
    }
    await navigator.share({ files: [file] });
    return { status: 'shared' };
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    if (name === 'AbortError') return { status: 'cancelled' };
    if (name === 'NotAllowedError') return { status: 'needsTap' };
    return { status: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}
