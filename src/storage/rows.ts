import type { SkippedRecord, StorageError } from '../app/ports';
import { err, type Result } from '../core/result';
import { toStorageError } from './errors';

/** Führt einen Speicherzugriff aus; jede Exception wird zum verständlichen Fehlerwert. */
export async function guard<T>(op: () => PromiseLike<Result<T, StorageError>>): Promise<Result<T, StorageError>> {
  try {
    return await op();
  } catch (e) {
    return err(toStorageError(e));
  }
}

export function hasKey(raw: unknown, key: string): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && key in raw;
}

function idOf(raw: unknown): string {
  if (!hasKey(raw, 'id')) return '?';
  return typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id) : '?';
}

/** Validiert alle Zeilen; unladbare werden übersprungen und gemeldet, nie fatal. */
export function validateRows<T>(
  rows: readonly unknown[],
  validate: (raw: unknown) => Result<T, StorageError>,
): { records: T[]; skipped: SkippedRecord[] } {
  const records: T[] = [];
  const skipped: SkippedRecord[] = [];
  for (const row of rows) {
    const v = validate(row);
    if (v.ok) records.push(v.value);
    else skipped.push({ id: idOf(row), message: v.error.message });
  }
  return { records, skipped };
}
