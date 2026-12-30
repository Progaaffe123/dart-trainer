import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GameService } from '../../app/gameService';
import { createInMemoryStore, type InMemoryStore } from '../../app/inMemoryRepositories';
import { MatchService } from '../../app/matchService';
import { ds } from '../../core/games/testDarts';
import { err, ok } from '../../core/result';
import { seededRng } from '../../core/rng';
import { renderWithServices } from '../testUtils';
import { StatsScreen } from './StatsScreen';

const ANDY = { kind: 'human', playerId: 'andy' } as const;

/** Andy: ein X01-Spiel (7 Darts, Checkout auf D20) und ein Punkte-Training mit 15 Mal Single 5. Bea: nichts. */
async function filledStore(): Promise<InMemoryStore> {
  const store = createInMemoryStore();
  await store.players.save({ id: 'andy', name: 'Andy', createdAt: '1' });
  await store.players.save({ id: 'bea', name: 'Bea', createdAt: '2' });
  let n = 0;
  const id = () => `s${String((n += 1))}`;
  const clock = () => new Date('2026-12-30T12:00:00.000Z');
  const matches = new MatchService(store.matches, seededRng(1), clock, id);
  const match = await matches.start(
    { startScore: 301, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 },
    [ANDY],
  );
  const games = new GameService(store.games, seededRng(1), clock, id);
  const game = await games.start({ type: 'scoring', target: 20, visits: 5 }, [ANDY]);
  if (!match.ok || !game.ok) throw new Error('Testaufbau');
  for (const dart of ds('T20 T20 T20 T20 S20 S1 D20')) await matches.throwDart(match.value.id, dart);
  for (const dart of ds(Array.from({ length: 15 }, () => 'S5').join(' '))) await games.throwDart(game.value.id, dart);
  return store;
}

function renderStats(store: InMemoryStore) {
  const onBack = vi.fn();
  return { onBack, user: userEvent.setup(), ...renderWithServices(<StatsScreen onBack={onBack} />, store) };
}

describe('StatsScreen', () => {
  it('zeigt Treffer, Verlauf, Doppel und Rekorde des ersten Spielers', async () => {
    renderStats(await filledStore());
    expect(await screen.findByText('2 beendete Spiele')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: '5 15 0 0 15 68 %' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '3-Dart-Ø' })).getByText('129.0')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Checkout-Quote' })).getByText('100 %')).toBeInTheDocument();
    const bests = within(screen.getByRole('region', { name: 'Bestwerte X01' }));
    expect(bests.getByRole('row', { name: 'Höchste Aufnahme 180' })).toBeInTheDocument();
    expect(screen.getByLabelText('D20: 1 von 1, 100 %')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Rekorde' })).getByText('75 Punkte')).toBeInTheDocument();
  });

  it('filtert die Treffer nach Spielart', async () => {
    const { user } = renderStats(await filledStore());
    await user.click(await screen.findByRole('radio', { name: 'X01' }));
    expect(screen.queryByRole('row', { name: /^5 / })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: '20 1 1 4 6 86 %' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Cricket' }));
    expect(screen.getByText('Noch keine Darts.')).toBeInTheDocument();
  });

  it('wechselt den Spieler', async () => {
    const { user } = renderStats(await filledStore());
    await screen.findByText('2 beendete Spiele');
    await user.click(screen.getByRole('radio', { name: 'Bea' }));
    expect(await screen.findByText(/Noch keine beendeten Spiele/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('zeigt beim Wechsel nie die Werte des vorigen Spielers, auch bei später Antwort', async () => {
    const { user, statsService } = renderStats(await filledStore());
    await screen.findByText('2 beendete Spiele');
    const real = statsService.overview.bind(statsService);
    const answer: { bea: () => void } = { bea: () => undefined };
    vi.spyOn(statsService, 'overview').mockImplementation(async (id) => {
      if (id === 'bea') await new Promise<void>((resolve) => (answer.bea = resolve));
      return real(id);
    });
    await user.click(screen.getByRole('radio', { name: 'Bea' }));
    expect(screen.queryByText('2 beendete Spiele')).not.toBeInTheDocument();
    expect(screen.getByText('Lädt …')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Andy' }));
    expect(await screen.findByText('2 beendete Spiele')).toBeInTheDocument();
    answer.bea();
    await expect(screen.findByText(/Noch keine beendeten Spiele/, {}, { timeout: 100 })).rejects.toThrow();
    expect(screen.getByText('2 beendete Spiele')).toBeInTheDocument();
  });

  it('führt ohne Spieler nicht in eine leere Seite', async () => {
    const { user, onBack } = renderStats(createInMemoryStore());
    expect(await screen.findByText(/Noch keine Spieler/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('meldet einen Lesefehler und lädt auf Wunsch neu', async () => {
    const store = await filledStore();
    const real = store.matches.listFinished.bind(store.matches);
    store.matches.listFinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    const { user } = renderStats(store);
    expect(await screen.findByRole('alert')).toHaveTextContent('Lesefehler.');
    store.matches.listFinished = real;
    await user.click(screen.getByRole('button', { name: 'Nochmal versuchen' }));
    expect(await screen.findByText('2 beendete Spiele')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('meldet, wenn die Spieler nicht geladen werden können', async () => {
    const store = await filledStore();
    const real = store.players.list.bind(store.players);
    store.players.list = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    const { user } = renderStats(store);
    expect(await screen.findByRole('alert')).toHaveTextContent('Lesefehler.');
    expect(screen.queryByText(/Noch keine Spieler/)).not.toBeInTheDocument();
    store.players.list = real;
    await user.click(screen.getByRole('button', { name: 'Nochmal versuchen' }));
    expect(await screen.findByText('2 beendete Spiele')).toBeInTheDocument();
  });

  it('weist auf nicht lesbare Spiele hin', async () => {
    const store = await filledStore();
    store.games.listFinished = () => Promise.resolve(ok({ games: [], skipped: [{ id: 'x', message: 'kaputt' }] }));
    renderStats(store);
    expect(
      await screen.findByText('1 gespeichertes Spiel konnte nicht gelesen werden. Die Statistik ist unvollständig.'),
    ).toBeInTheDocument();
  });
});
