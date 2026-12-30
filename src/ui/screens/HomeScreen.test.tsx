import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { err, ok } from '../../core/result';
import { renderWithServices } from '../testUtils';
import { HomeScreen } from './HomeScreen';

function renderHome(store = createInMemoryStore()) {
  const handlers = {
    onNewGame: vi.fn(),
    onTraining: vi.fn(),
    onCricket: vi.fn(),
    onStats: vi.fn(),
    onPlayers: vi.fn(),
    onSettings: vi.fn(),
    onBackup: vi.fn(),
    onResume: vi.fn(),
    onResumeGame: vi.fn(),
  };
  const view = renderWithServices(<HomeScreen {...handlers} />, store);
  return { ...view, ...handlers, user: userEvent.setup() };
}

describe('HomeScreen', () => {
  it('öffnet die Einstellungen', async () => {
    const { user, onSettings } = renderHome();
    await user.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it('zeigt den App-Namen „Andys Darts“ als Überschrift', () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: 'Andys Darts' })).toBeInTheDocument();
  });

  it('zeigt Neues Spiel und Spieler, aber kein Fortsetzen ohne unfertiges Spiel', async () => {
    const store = createInMemoryStore();
    const findUnfinished = vi.spyOn(store.matches, 'findUnfinished');
    renderHome(store);
    // Erst warten, bis der eigene resume()-Aufruf der Komponente abgeschlossen ist.
    await waitFor(() => {
      expect(findUnfinished).toHaveBeenCalledOnce();
    });
    await findUnfinished.mock.results[0]?.value;
    expect(screen.getByRole('button', { name: 'Neues Spiel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Spieler' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fortsetzen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt Fortsetzen bei unfertigem Spiel und meldet dessen ID', async () => {
    const store = createInMemoryStore();
    const first = renderWithServices(<div />, store);
    const started = await first.matchService.start(
      { startScore: 501, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 },
      [{ kind: 'bot', name: 'Bot', skill: { targetAverage: 50 } }],
    );
    first.unmount();
    expect(started.ok).toBe(true);

    const { user, onResume } = renderHome(store);
    await user.click(await screen.findByRole('button', { name: 'Fortsetzen' }));
    expect(onResume).toHaveBeenCalledWith(started.ok ? started.value.id : '');
  });

  it('zeigt bei Speicherfehler ein Banner, und die übrigen Knöpfe funktionieren', async () => {
    const store = createInMemoryStore();
    store.matches.findUnfinished = () =>
      Promise.resolve(err({ code: 'STORAGE_UNAVAILABLE', message: 'Kein Zugriff auf den Speicher.' }));
    const { user, onNewGame, onPlayers } = renderHome(store);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kein Zugriff auf den Speicher.');
    expect(screen.queryByRole('button', { name: 'Fortsetzen' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Neues Spiel' }));
    await user.click(screen.getByRole('button', { name: 'Spieler' }));
    expect(onNewGame).toHaveBeenCalledOnce();
    expect(onPlayers).toHaveBeenCalledOnce();
  });

  it.each<[number, string]>([
    [1, '1 gespeichertes Spiel konnte nicht geladen werden.'],
    [2, '2 gespeicherte Spiele konnten nicht geladen werden.'],
  ])('zeigt bei %s übersprungenen Datensätzen einen Hinweis, Fortsetzen funktioniert weiter', async (n, text) => {
    const store = createInMemoryStore();
    const first = renderWithServices(<div />, store);
    const started = await first.matchService.start(
      { startScore: 501, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 },
      [{ kind: 'bot', name: 'Bot', skill: { targetAverage: 50 } }],
    );
    first.unmount();
    const real = store.matches.findUnfinished.bind(store.matches);
    store.matches.findUnfinished = async () => {
      const r = await real();
      const skipped = Array.from({ length: n }, (_, i) => ({ id: `kaputt-${String(i)}`, message: 'Datensatz beschädigt.' }));
      return r.ok ? ok({ ...r.value, skipped }) : r;
    };
    const { user, onResume } = renderHome(store);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fortsetzen' }));
    expect(onResume).toHaveBeenCalledWith(started.ok ? started.value.id : '');
  });

  it('öffnet die Statistik', async () => {
    const { user, onStats } = renderHome();
    await user.click(screen.getByRole('button', { name: 'Statistik' }));
    expect(onStats).toHaveBeenCalledOnce();
  });

  it('öffnet Training und Cricket', async () => {
    const { user, onTraining, onCricket } = renderHome();
    await user.click(screen.getByRole('button', { name: 'Training' }));
    expect(onTraining).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Cricket' }));
    expect(onCricket).toHaveBeenCalledOnce();
  });

  it('bietet ein unfertiges Trainingsspiel mit seinem Namen zum Fortsetzen an', async () => {
    const store = createInMemoryStore();
    const first = renderWithServices(<div />, store);
    const started = await first.gameService.start({ type: 'aroundTheClock', field: 'any' }, [
      { kind: 'human', playerId: 'andy' },
    ]);
    first.unmount();
    const { user, onResumeGame } = renderHome(store);
    await user.click(await screen.findByRole('button', { name: 'Around the Clock fortsetzen' }));
    expect(onResumeGame).toHaveBeenCalledWith(started.ok ? started.value.id : '');
    expect(screen.queryByRole('button', { name: 'Fortsetzen' })).not.toBeInTheDocument();
  });

  it('zählt nicht lesbare Trainingsspiele im Hinweis mit', async () => {
    const store = createInMemoryStore();
    const skipped = [{ id: 'x', message: 'kaputt' }];
    store.games.findUnfinished = () => Promise.resolve(ok({ game: null, skipped }));
    store.matches.findUnfinished = () => Promise.resolve(ok({ match: null, skipped }));
    renderHome(store);
    expect(await screen.findByText('2 gespeicherte Spiele konnten nicht geladen werden.')).toBeInTheDocument();
  });

  it('meldet denselben Speicherfehler für Spiele und Trainingsspiele nur einmal', async () => {
    const store = createInMemoryStore();
    store.games.findUnfinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    store.matches.findUnfinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    renderHome(store);
    expect((await screen.findByRole('alert')).textContent.match(/Lesefehler/g)).toHaveLength(1);
  });
});
