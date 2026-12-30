import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deliverFile } from './deliverFile';

const file = new File(['{}'], 'andys-darts.json', { type: 'application/json' });

function stubShare(share: (data: ShareData) => Promise<void>, canShare = true) {
  vi.stubGlobal('navigator', { share, canShare: () => canShare });
}

function named(name: string): Error {
  const e = new Error('simuliert');
  e.name = name;
  return e;
}

describe('deliverFile', () => {
  const clicked: { name: string; href: string }[] = [];

  beforeEach(() => {
    clicked.length = 0;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ name: this.download, href: this.href });
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('öffnet das Teilen-Menü nur mit der Datei, damit iOS keine zweite Textdatei anlegt', async () => {
    const share = vi.fn(() => Promise.resolve());
    stubShare(share);
    expect(await deliverFile(file)).toEqual({ status: 'shared' });
    expect(share).toHaveBeenCalledWith({ files: [file] });
    expect(clicked).toEqual([]);
  });

  it('meldet, wenn das Teilen-Menü geschlossen wurde', async () => {
    stubShare(() => Promise.reject(named('AbortError')));
    expect(await deliverFile(file)).toEqual({ status: 'cancelled' });
  });

  it('meldet, wenn der Fingertipp verfallen ist', async () => {
    stubShare(() => Promise.reject(named('NotAllowedError')));
    expect(await deliverFile(file)).toEqual({ status: 'needsTap' });
  });

  it('meldet andere Fehler mit Grund, statt still herunterzuladen', async () => {
    stubShare(() => Promise.reject(named('DataError')));
    expect(await deliverFile(file)).toEqual({ status: 'failed', message: 'simuliert' });
    expect(clicked).toEqual([]);
  });

  it.each<[string, () => void]>([
    ['ohne Teilen-Funktion', () => vi.stubGlobal('navigator', {})],
    ['wenn Dateien nicht teilbar sind', () => { stubShare(() => Promise.resolve(), false); }],
  ])('lädt die Datei herunter %s', async (_, setup) => {
    setup();
    expect(await deliverFile(file)).toEqual({ status: 'downloaded' });
    expect(clicked).toEqual([{ name: 'andys-darts.json', href: 'blob:x' }]);
    expect(document.querySelector('a')).toBeNull();
  });
});
