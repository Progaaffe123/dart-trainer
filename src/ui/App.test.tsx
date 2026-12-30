import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BackupService } from '../app/backupService';
import { GameService } from '../app/gameService';
import { createInMemoryStore } from '../app/inMemoryRepositories';
import { MatchService } from '../app/matchService';
import { PlayerService } from '../app/playerService';
import { SettingsService } from '../app/settingsService';
import { StatsService } from '../app/statsService';
import { seededRng } from '../core/rng';
import { App } from './App';
import { ServicesProvider } from './services';

function renderApp(props: { inMemoryFallback?: boolean }) {
  const store = createInMemoryStore();
  const clock = () => new Date('2026-12-21T10:00:00.000Z');
  const services = {
    matchService: new MatchService(store.matches, seededRng(1), clock, () => 'id'),
    gameService: new GameService(store.games, seededRng(1), clock, () => 'id'),
    playerService: new PlayerService(store.players, clock, () => 'id'),
    settingsService: new SettingsService(store.settings),
    statsService: new StatsService(store.matches, store.games),
    backupService: new BackupService(store.backup, clock),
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

  it('Training: Spieler anlegen und starten führt zum Spielbildschirm', async () => {
    renderApp({});
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Training' }));
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    await user.click(await screen.findByRole('button', { name: 'Training starten' }));
    expect(await screen.findByLabelText('Ziel: 1')).toHaveTextContent('1');
  });

  it('Cricket: öffnen und zurück', async () => {
    renderApp({});
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cricket' }));
    expect(screen.getByRole('heading', { name: 'Cricket' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(await screen.findByRole('heading', { name: 'Andys Darts' })).toBeInTheDocument();
  });
});

describe('App Navigation zur Sicherung', () => {
  it('öffnet die Sicherung von der Startseite und führt zurück', async () => {
    const user = userEvent.setup();
    renderApp({});
    await user.click(await screen.findByRole('button', { name: 'Sicherung' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Sicherung' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(await screen.findByRole('button', { name: 'Neues Spiel' })).toBeInTheDocument();
  });
});
