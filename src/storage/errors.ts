import type { StorageError } from '../app/ports';

export const QUOTA_MESSAGE = 'Der Speicher des Geräts ist voll. Bitte Backup exportieren und Platz schaffen.';
export const UNAVAILABLE_MESSAGE = 'Speicher nicht verfügbar – im privaten Modus werden Spiele nicht gespeichert.';

const UNAVAILABLE_NAMES: readonly string[] = [
  'MissingAPIError',
  'InvalidStateError',
  'OpenFailedError',
  'SecurityError',
  'DatabaseClosedError',
];

const MAX_CHAIN = 10;

function nameOf(e: unknown): string | undefined {
  if (typeof e !== 'object' || e === null || !('name' in e)) return undefined;
  return typeof e.name === 'string' ? e.name : undefined;
}

function innerOf(e: unknown): unknown {
  return typeof e === 'object' && e !== null && 'inner' in e ? e.inner : undefined;
}

/** Namen des Fehlers und seiner `inner`-Kette (Dexie verpackt native Fehler). */
function nameChain(e: unknown): string[] {
  const names: string[] = [];
  let current: unknown = e;
  for (let i = 0; i < MAX_CHAIN && current !== undefined && current !== null; i += 1) {
    const n = nameOf(current);
    if (n !== undefined) names.push(n);
    current = innerOf(current);
  }
  return names;
}

function describeUnknown(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  return 'keine Details';
}

/** Bildet beliebige Fehler aus IndexedDB/Dexie auf einen verständlichen StorageError ab. */
export function toStorageError(e: unknown): StorageError {
  const names = nameChain(e);
  if (names.includes('QuotaExceededError')) {
    return { code: 'QUOTA_EXCEEDED', message: QUOTA_MESSAGE };
  }
  if (names.some((n) => UNAVAILABLE_NAMES.includes(n))) {
    return { code: 'STORAGE_UNAVAILABLE', message: UNAVAILABLE_MESSAGE };
  }
  return { code: 'UNKNOWN', message: `Unbekannter Speicherfehler: ${describeUnknown(e)}` };
}
