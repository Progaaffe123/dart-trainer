import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { err } from '../../core/result';
import { renderWithServices } from '../testUtils';
import { SettingsScreen } from './SettingsScreen';

const broken = { code: 'UNKNOWN' as const, message: 'Simulierter Fehler.' };

function renderSettings(store = createInMemoryStore()) {
  const onBack = vi.fn();
  const view = renderWithServices(<SettingsScreen onBack={onBack} />, store);
  return { ...view, onBack, user: userEvent.setup() };
}

const option = (name: string) => screen.getByRole('radio', { name });

describe('SettingsScreen', () => {
  it('bietet Keins, D1 bis D20 und Bull an; ohne Einstellung ist Keins gewählt', async () => {
    renderSettings();
    expect(screen.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeInTheDocument();
    await waitFor(() => {
      expect(option('Keins')).toBeChecked();
    });
    const names = screen.getAllByRole('radio').map((r) => r.closest('label')?.textContent);
    expect(names).toEqual(['Keins', ...Array.from({ length: 20 }, (_, i) => `D${String(i + 1)}`), 'Bull']);
    expect(screen.getByText(/Der Bot ist nicht betroffen/)).toHaveTextContent('sonst auf das übliche Standarddoppel');
  });

  it('speichert die Wahl sofort und zeigt sie beim nächsten Öffnen wieder', async () => {
    const { user, store, unmount } = renderSettings();
    await waitFor(() => {
      expect(option('Keins')).toBeChecked();
    });
    await user.click(option('D16'));
    expect(await screen.findByRole('status')).toHaveTextContent('Gespeichert: D16');
    expect(await store.settings.load()).toEqual({ ok: true, value: { preferredDouble: 16 } });
    unmount();

    renderSettings(store);
    await waitFor(() => {
      expect(option('D16')).toBeChecked();
    });
  });

  it('Bull und Keins lassen sich ebenso speichern', async () => {
    const { user, store } = renderSettings();
    await waitFor(() => {
      expect(option('Keins')).toBeChecked();
    });
    await user.click(option('Bull'));
    expect(await screen.findByRole('status')).toHaveTextContent('Gespeichert: Bull');
    await user.click(option('Keins'));
    expect(await screen.findByRole('status')).toHaveTextContent('Gespeichert: kein Lieblingsdoppel');
    expect(await store.settings.load()).toEqual({ ok: true, value: { preferredDouble: null } });
  });

  it('Speicherfehler: Meldung, die bisherige Wahl bleibt bestehen', async () => {
    const store = createInMemoryStore();
    await store.settings.save({ preferredDouble: 20 });
    store.settings.save = () => Promise.resolve(err(broken));
    const { user } = renderSettings(store);
    await waitFor(() => {
      expect(option('D20')).toBeChecked();
    });
    await user.click(option('D16'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Simulierter Fehler.');
    expect(option('D20')).toBeChecked();
    expect(option('D16')).not.toBeChecked();
  });

  it('Ladefehler: Meldung, Standardwerte gelten, Auswahl bleibt möglich', async () => {
    const store = createInMemoryStore();
    store.settings.load = () => Promise.resolve(err(broken));
    const { user } = renderSettings(store);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Die Einstellungen konnten nicht geladen werden: Simulierter Fehler. Es gelten die Standardwerte.',
    );
    expect(option('Keins')).toBeChecked();
    await user.click(option('D8'));
    expect(await screen.findByRole('status')).toHaveTextContent('Gespeichert: D8');
  });

  it('Zurück ruft onBack', async () => {
    const { user, onBack } = renderSettings();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
