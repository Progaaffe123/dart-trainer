import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeBackup } from '../../app/backupFile';
import { createInMemoryStore, type InMemoryStore } from '../../app/inMemoryRepositories';
import type { DataSet } from '../../app/ports';
import { err } from '../../core/result';
import { storedGame, storedMatch } from '../../testing/repositoryContract';
import { deliverFile, type Delivery } from '../deliverFile';
import { renderWithServices } from '../testUtils';
import { BackupScreen } from './BackupScreen';

vi.mock('../deliverFile', () => ({ deliverFile: vi.fn() }));
const deliver = vi.mocked(deliverFile);

const broken = { code: 'UNKNOWN' as const, message: 'Simulierter Fehler.' };
const data: DataSet = {
  players: [{ id: 'p1', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' }],
  matches: [storedMatch('m1')],
  games: [storedGame('g1')],
  settings: { preferredDouble: 16 },
};

async function filled(): Promise<InMemoryStore> {
  const store = createInMemoryStore();
  await store.backup.update(() => data);
  return store;
}

function renderBackup(store = createInMemoryStore()) {
  const onBack = vi.fn();
  const view = renderWithServices(<BackupScreen onBack={onBack} />, store);
  return { ...view, onBack, user: userEvent.setup() };
}

const backupFile = (content = serializeBackup(data, '2026-12-24T18:30:00.000Z')) =>
  new File([content], 'andys-darts.json', { type: 'application/json' });
const picker = () => screen.getByLabelText('Sicherung auswählen');
const saveButton = () => screen.getByRole('button', { name: 'Sicherung erstellen' });

beforeEach(() => {
  deliver.mockReset();
});

describe('BackupScreen: Sichern', () => {
  it('übergibt eine Datei, die sich wieder einspielen lässt, und nennt den Umfang', async () => {
    deliver.mockResolvedValue({ status: 'shared' });
    const { user } = renderBackup(await filled());
    await user.click(saveButton());
    expect(await screen.findByText(/2 Spiele und 1 Spieler/)).toBeInTheDocument();
    const file = deliver.mock.calls[0]?.[0];
    expect(file?.name).toMatch(/^andys-darts-.*\.json$/);
    expect(JSON.parse((await file?.text()) ?? '')).toMatchObject({ players: data.players });
  });

  it.each<[Delivery, RegExp]>([
    [{ status: 'downloaded' }, /heruntergeladen/],
    [{ status: 'cancelled' }, /nicht gespeichert/],
  ])('sagt, was mit der Datei passiert ist: %j', async (delivery, text) => {
    deliver.mockResolvedValue(delivery);
    const { user } = renderBackup(await filled());
    await user.click(saveButton());
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('hält die fertige Datei bereit, wenn ein zweiter Tipp nötig ist', async () => {
    deliver.mockResolvedValueOnce({ status: 'needsTap' }).mockResolvedValueOnce({ status: 'shared' });
    const { user } = renderBackup(await filled());
    await user.click(saveButton());
    await user.click(await screen.findByRole('button', { name: 'Datei jetzt speichern' }));
    expect(await screen.findByText(/2 Spiele und 1 Spieler/)).toBeInTheDocument();
    expect(deliver.mock.calls[1]?.[0]).toBe(deliver.mock.calls[0]?.[0]);
    expect(saveButton()).toBeInTheDocument();
  });

  it('meldet, wenn auch der zweite Tipp nicht erlaubt wird', async () => {
    deliver.mockResolvedValue({ status: 'needsTap' });
    const { user } = renderBackup(await filled());
    await user.click(saveButton());
    await user.click(await screen.findByRole('button', { name: 'Datei jetzt speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Teilen-Menü');
  });

  it('meldet einen Fehler beim Übergeben', async () => {
    deliver.mockResolvedValue({ status: 'failed', message: 'kaputt' });
    const { user } = renderBackup(await filled());
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('kaputt');
  });

  it('warnt, wenn Einträge nicht gesichert werden konnten', async () => {
    deliver.mockResolvedValue({ status: 'shared' });
    const store = await filled();
    store.backup.readAll = () => Promise.resolve({ ok: true, value: { data, skipped: [{ id: 'x', message: 'kaputt' }] } });
    const { user } = renderBackup(store);
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('1 Eintrag auf diesem Gerät ist nicht lesbar');
  });

  it('die Warnung vor fehlenden Einträgen bleibt auch nach dem zweiten Tipp', async () => {
    deliver.mockResolvedValueOnce({ status: 'needsTap' }).mockResolvedValueOnce({ status: 'shared' });
    const store = await filled();
    store.backup.readAll = () => Promise.resolve({ ok: true, value: { data, skipped: [{ id: 'x', message: 'kaputt' }] } });
    const { user } = renderBackup(store);
    await user.click(saveButton());
    await user.click(await screen.findByRole('button', { name: 'Datei jetzt speichern' }));
    expect(await screen.findByText(/^Gesichert/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('1 Eintrag auf diesem Gerät ist nicht lesbar');
  });

  it('nach dem Einspielen wird keine vorher erstellte Datei mehr angeboten', async () => {
    deliver.mockResolvedValue({ status: 'needsTap' });
    const store = createInMemoryStore();
    await store.players.save({ id: 'x', name: 'Bea', createdAt: '2026-12-21T09:00:00.000Z' });
    const { user } = renderBackup(store);
    await user.click(saveButton());
    await screen.findByRole('button', { name: 'Datei jetzt speichern' });
    await user.upload(picker(), backupFile());
    await user.click(await screen.findByRole('button', { name: 'Einspielen' }));
    await screen.findByText(/^Eingespielt/);
    expect(saveButton()).toBeInTheDocument();
  });

  it('meldet, dass es nichts zu sichern gibt', async () => {
    const { user } = renderBackup();
    await user.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Es gibt noch nichts zu sichern.');
    expect(deliver).not.toHaveBeenCalled();
  });
});

describe('BackupScreen: Einspielen', () => {
  it('zeigt erst die Vorschau und schreibt erst nach „Einspielen“', async () => {
    const { user, store } = renderBackup();
    await user.upload(picker(), backupFile());
    expect(await screen.findByText('2 Spiele kommen dazu.')).toBeInTheDocument();
    expect(screen.getByText('1 Spieler kommt dazu.')).toBeInTheDocument();
    expect(screen.getByText('Deine Einstellungen werden übernommen.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Sicherung vom 24\.12\.2026/ })).toBeInTheDocument();
    expect(await store.players.list()).toEqual({ ok: true, value: [] });

    await user.click(screen.getByRole('button', { name: 'Einspielen' }));
    expect(await screen.findByText(/Eingespielt/)).toHaveTextContent('Eingespielt: 2 Spiele neu, 1 Spieler neu, Einstellungen übernommen.');
    expect(await store.backup.readAll()).toEqual({ ok: true, value: { data, skipped: [] } });
    expect(screen.queryByRole('button', { name: 'Einspielen' })).not.toBeInTheDocument();
  });

  it('sagt, welche Spiele ersetzt werden und welche bleiben', async () => {
    const store = createInMemoryStore();
    await store.matches.save(storedMatch('m1', { updatedAt: '2026-12-01T10:00:00.000Z' }));
    await store.games.save(storedGame('g1'));
    const { user } = renderBackup(store);
    await user.upload(picker(), backupFile());
    expect(
      await screen.findByText('1 Spiel auf diesem Gerät wird durch den weiteren Stand aus der Sicherung ersetzt.'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 Spiel ist schon da und bleibt unverändert.')).toBeInTheDocument();
  });

  it('zeigt vor dem Einspielen, wessen Spiele zugeordnet, repariert oder nicht übernommen werden', async () => {
    const store = createInMemoryStore();
    await store.players.save({ id: 'ipad', name: 'Andy', createdAt: '2026-12-01T09:00:00.000Z' });
    const other = storedGame('g1');
    await store.games.save({ ...other, game: { ...other.game, darts: [...other.game.darts].reverse() } });
    const original = { ...store.backup };
    store.backup.readAll = async () => {
      const r = await original.readAll();
      return r.ok ? { ok: true, value: { ...r.value, skipped: [{ id: 'm1', message: 'kaputt' }] } } : r;
    };
    const { user } = renderBackup(store);
    await user.upload(picker(), backupFile());
    expect(await screen.findByText('Spiele von „Andy“ werden dem Spieler mit gleichem Namen auf diesem Gerät zugeordnet.')).toBeInTheDocument();
    expect(screen.getByText('1 Spiel ist auf diesem Gerät nicht lesbar und wird aus der Sicherung wiederhergestellt.')).toBeInTheDocument();
    expect(screen.getByText('1 Spiel wurde auf diesem Gerät anders weitergespielt. Hier bleibt der Stand dieses Geräts.')).toBeInTheDocument();
  });

  it('sagt, wenn zu Spielen der Spieler fehlt', async () => {
    const { user } = renderBackup();
    await user.upload(picker(), backupFile(serializeBackup({ ...data, players: [] }, '2026-12-24T18:30:00.000Z')));
    expect(await screen.findByText('Bei 2 Spielen fehlt der Spieler in der Sicherung. Sie zeigen „Unbekannter Spieler“.')).toBeInTheDocument();
  });

  it('Abbrechen verwirft die Vorschau, ohne etwas zu ändern', async () => {
    const { user, store } = renderBackup();
    await user.upload(picker(), backupFile());
    await user.click(await screen.findByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('button', { name: 'Einspielen' })).not.toBeInTheDocument();
    expect(await store.players.list()).toEqual({ ok: true, value: [] });
  });

  it('bietet kein Einspielen an, wenn alles schon da ist', async () => {
    const { user } = renderBackup(await filled());
    await user.upload(picker(), backupFile());
    expect(await screen.findByText(/Alles aus dieser Sicherung ist schon auf diesem Gerät/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Einspielen' })).not.toBeInTheDocument();
  });

  it('nennt unlesbare Einträge der Datei vor dem Einspielen', async () => {
    const { user } = renderBackup();
    await user.upload(picker(), backupFile(serializeBackup({ ...data, matches: [storedMatch('m1', { eventOrigins: [] })] }, '2026-12-24T18:30:00.000Z')));
    expect(await screen.findByText('1 Eintrag der Sicherung ist nicht lesbar und wird ausgelassen.')).toBeInTheDocument();
    expect(screen.getByText('1 Spiel kommt dazu.')).toBeInTheDocument();
  });

  it('nennt unlesbare Einträge auch, wenn sonst nichts einzuspielen ist', async () => {
    const { user } = renderBackup(await filled());
    await user.upload(picker(), backupFile(serializeBackup({ ...data, games: [storedGame('g2', { eventOrigins: [] })] }, '2026-12-24T18:30:00.000Z')));
    expect(await screen.findByText('1 Eintrag der Sicherung ist nicht lesbar und wird ausgelassen.')).toBeInTheDocument();
    expect(screen.queryByText(/Alles aus dieser Sicherung/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Einspielen' })).not.toBeInTheDocument();
  });

  it('meldet eine fremde Datei; danach geht dieselbe Auswahl erneut', async () => {
    const { user } = renderBackup();
    await user.upload(picker(), backupFile('hallo'));
    expect(await screen.findByRole('alert')).toHaveTextContent('keine Sicherung von Andys Darts');
    await user.upload(picker(), backupFile());
    expect(await screen.findByRole('button', { name: 'Einspielen' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('meldet eine nicht lesbare Datei', async () => {
    const { user } = renderBackup();
    const file = backupFile();
    file.text = () => Promise.reject(new Error('weg'));
    await user.upload(picker(), file);
    expect(await screen.findByRole('alert')).toHaveTextContent('Die Datei konnte nicht gelesen werden');
  });

  it('bei einem Speicherfehler bleibt die Vorschau stehen, damit ein neuer Versuch möglich ist', async () => {
    const store = createInMemoryStore();
    store.backup.update = () => Promise.resolve(err(broken));
    const { user } = renderBackup(store);
    await user.upload(picker(), backupFile());
    await user.click(await screen.findByRole('button', { name: 'Einspielen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Simulierter Fehler.');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Einspielen' })).toBeEnabled();
    });
  });

  it('Zurück führt zur Startseite', async () => {
    const { user, onBack } = renderBackup();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
