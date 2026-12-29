import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { err } from '../../core/result';
import { renderWithServices } from '../testUtils';
import { SetupScreen } from './SetupScreen';

function renderSetup(store = createInMemoryStore()) {
  const onStarted = vi.fn();
  const onBack = vi.fn();
  const view = renderWithServices(<SetupScreen onBack={onBack} onStarted={onStarted} />, store);
  return { ...view, onStarted, onBack, user: userEvent.setup() };
}

describe('SetupScreen', () => {
  it('ohne Teilnehmer ist Start deaktiviert und der Hinweis sichtbar', () => {
    renderSetup();
    expect(screen.getByRole('button', { name: 'Spiel starten' })).toBeDisabled();
    expect(screen.getByText('Mindestens ein Teilnehmer')).toBeInTheDocument();
  });

  it('verlangt mindestens einen menschlichen Spieler: nur Bots können nicht starten', async () => {
    const { user, onStarted } = renderSetup();
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    expect(screen.getByRole('button', { name: 'Spiel starten' })).toBeDisabled();
    expect(screen.getByText('Mindestens ein menschlicher Spieler')).toBeInTheDocument();
    expect(screen.queryByText('Mindestens ein Teilnehmer')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Spiel starten' }));
    expect(onStarted).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    expect(await screen.findByRole('button', { name: 'Spiel starten' })).toBeEnabled();
    expect(screen.queryByText('Mindestens ein menschlicher Spieler')).not.toBeInTheDocument();
  });

  it('hat die vorgegebenen Standardwerte', () => {
    renderSetup();
    expect(screen.getByRole('radio', { name: '501' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Straight-In' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Double-Out' })).toBeChecked();
    expect(screen.getByLabelText('Legs (first to)')).toHaveTextContent('1');
    expect(screen.getByLabelText('Sets (first to)')).toHaveTextContent('1');
    const levels = within(screen.getByRole('group', { name: 'Bot-Stärke' })).getAllByRole('button');
    expect(levels.map((l) => l.textContent)).toEqual(['Leicht', 'Schwer', 'Profi']);
    expect(levels.map((l) => l.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Bot-Name')).toHaveValue('Bot (Leicht)');
  });

  it('aktualisiert den Standardnamen des Bots mit der Stufe', async () => {
    const { user } = renderSetup();
    await user.click(screen.getByRole('button', { name: 'Profi' }));
    expect(screen.getByRole('button', { name: 'Profi' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Leicht' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('Bot-Name')).toHaveValue('Bot (Profi)');
  });

  it('behält einen selbst gewählten Bot-Namen beim Wechsel der Stufe', async () => {
    const { user } = renderSetup();
    const name = screen.getByLabelText('Bot-Name');
    await user.clear(name);
    await user.type(name, 'Roboter');
    await user.click(screen.getByRole('button', { name: 'Schwer' }));
    expect(name).toHaveValue('Roboter');
  });

  it.each([
    ['Leicht', 24],
    ['Schwer', 55],
    ['Profi', 80],
  ])('startet den Bot der Stufe %s mit Ziel-Average %i', async (label, targetAverage) => {
    const { user, onStarted, store } = renderSetup();
    await user.click(screen.getByRole('button', { name: label }));
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    await screen.findByRole('button', { name: 'Andy entfernen' });
    await user.click(screen.getByRole('button', { name: 'Spiel starten' }));
    await waitFor(() => {
      expect(onStarted).toHaveBeenCalled();
    });
    const stored = await store.matches.get('id-2');
    expect(stored.ok && stored.value.participants[0]).toEqual({
      kind: 'bot',
      name: `Bot (${label})`,
      skill: { targetAverage },
    });
  });

  it('erlaubt höchstens vier Teilnehmer', async () => {
    const { user } = renderSetup();
    const add = screen.getByRole('button', { name: 'Bot hinzufügen' });
    for (let i = 0; i < 4; i++) await user.click(add);
    expect(screen.getAllByRole('button', { name: /entfernen$/ })).toHaveLength(4);
    expect(add).toBeDisabled();
    expect(screen.getByText('Maximal 4 Teilnehmer')).toBeInTheDocument();
    await user.click(add);
    expect(screen.getAllByRole('button', { name: /entfernen$/ })).toHaveLength(4);
  });

  it('entfernt Teilnehmer wieder', async () => {
    const { user } = renderSetup();
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    await user.click(screen.getByRole('button', { name: 'Bot (Leicht) entfernen' }));
    expect(screen.getByText('Mindestens ein Teilnehmer')).toBeInTheDocument();
  });

  it('wählt gespeicherte Spieler und legt neue an', async () => {
    const store = createInMemoryStore();
    await store.players.save({ id: 'a', name: 'Andy', createdAt: '2026-01-01T00:00:00.000Z' });
    const { user } = renderSetup(store);
    await user.click(await screen.findByRole('button', { name: 'Andy hinzufügen' }));
    expect(screen.queryByRole('button', { name: 'Andy hinzufügen' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Ben');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    expect(await screen.findByRole('button', { name: 'Ben entfernen' })).toBeInTheDocument();
    const saved = await store.players.list();
    expect(saved.ok && saved.value.map((p) => p.name)).toEqual(['Andy', 'Ben']);
  });

  it('zeigt Namensfehler beim Anlegen im Banner', async () => {
    const store = createInMemoryStore();
    await store.players.save({ id: 'a', name: 'Andy', createdAt: '2026-01-01T00:00:00.000Z' });
    const { user } = renderSetup(store);
    await user.type(screen.getByLabelText('Neuer Spieler'), 'andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Einen Spieler mit diesem Namen gibt es schon.');
  });

  it('startet das Spiel mit der gewählten Konfiguration und meldet die Spiel-ID', async () => {
    const { user, onStarted, store } = renderSetup();
    await user.click(screen.getByRole('radio', { name: '301' }));
    await user.click(screen.getByRole('radio', { name: 'Double-In' }));
    await user.click(screen.getByRole('radio', { name: 'Master-Out' }));
    await user.click(screen.getByRole('button', { name: 'Legs erhöhen' }));
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    await screen.findByRole('button', { name: 'Andy entfernen' });
    await user.click(screen.getByRole('button', { name: 'Spiel starten' }));
    await waitFor(() => {
      expect(onStarted).toHaveBeenCalledWith('id-2');
    });
    const stored = await store.matches.get('id-2');
    expect(stored.ok && stored.value.match.config).toEqual({
      startScore: 301,
      inMode: 'double',
      outMode: 'master',
      legsToWinSet: 2,
      setsToWinMatch: 1,
    });
    expect(stored.ok && stored.value.participants).toEqual([
      { kind: 'bot', name: 'Bot (Leicht)', skill: { targetAverage: 24 } },
      { kind: 'human', playerId: 'id-1' },
    ]);
  });

  it('zeigt einen Speicherfehler beim Start im Banner und startet nicht', async () => {
    const store = createInMemoryStore();
    store.matches.save = () =>
      Promise.resolve(err({ code: 'QUOTA_EXCEEDED', message: 'Der Speicher ist voll.' }));
    const { user, onStarted } = renderSetup(store);
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    await screen.findByRole('button', { name: 'Andy entfernen' });
    await user.click(screen.getByRole('button', { name: 'Spiel starten' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Der Speicher ist voll\./)).toBeInTheDocument();
    expect(onStarted).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Spiel starten' })).toBeEnabled();
    await user.click(within(alert).getByRole('button', { name: 'Meldung schließen' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt einen Fehler beim Laden der Spieler, die Einrichtung bleibt nutzbar', async () => {
    const store = createInMemoryStore();
    const list = store.players.list.bind(store.players);
    let first = true;
    store.players.list = () => {
      if (!first) return list();
      first = false;
      return Promise.resolve(err({ code: 'STORAGE_UNAVAILABLE', message: 'Kein Zugriff.' }));
    };
    const { user } = renderSetup(store);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kein Zugriff.');
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen und hinzufügen' }));
    expect(await screen.findByRole('button', { name: 'Spiel starten' })).toBeEnabled();
  });

  it('Zurück ruft onBack auf', async () => {
    const { user, onBack } = renderSetup();
    await user.click(screen.getByRole('button', { name: /Zurück/ }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
