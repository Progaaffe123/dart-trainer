import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createInMemoryStore } from '../app/inMemoryRepositories';
import { MatchService } from '../app/matchService';
import { PlayerService } from '../app/playerService';
import { SettingsService } from '../app/settingsService';
import { seededRng } from '../core/rng';
import { App } from './App';
import { ServicesProvider } from './services';

function renderApp(props: { inMemoryFallback?: boolean }) {
  const store = createInMemoryStore();
  const clock = () => new Date('2026-12-21T10:00:00.000Z');
  const services = {
    matchService: new MatchService(store.matches, seededRng(1), clock, () => 'id'),
    playerService: new PlayerService(store.players, clock, () => 'id'),
    settingsService: new SettingsService(store.settings),
  };
  return render(
    <ServicesProvider services={services}>
      <App {...props} />
    </ServicesProvider>,
  );
}

describe('App Speicher-Fallback', () => {
  it('zeigt ohne Fallback keinen Hinweis', async () => {
    renderApp({});
    expect(await screen.findByRole('button', { name: 'Neues Spiel' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt im Fallback einen dauerhaften, nicht schließbaren Hinweis', async () => {
    renderApp({ inMemoryFallback: true });
    expect(await screen.findByRole('button', { name: 'Neues Spiel' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Speicher nicht verfügbar – Spiele werden nur bis zum Schließen der App behalten.',
    );
    expect(screen.queryByRole('button', { name: 'Meldung schließen' })).not.toBeInTheDocument();
  });
});

describe('App Navigation', () => {
  it('Startseite → Einstellungen → Zurück', async () => {
    renderApp({});
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Einstellungen' }));
    expect(screen.getByRole('heading', { name: 'Einstellungen' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(await screen.findByRole('heading', { name: 'Andys Darts' })).toBeInTheDocument();
  });
});
