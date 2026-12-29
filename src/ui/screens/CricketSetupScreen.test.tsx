import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { err } from '../../core/result';
import { renderWithServices } from '../testUtils';
import { CricketSetupScreen } from './CricketSetupScreen';

async function setup(store = createInMemoryStore()) {
  await store.players.save({ id: 'andy', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' });
  const onStarted = vi.fn();
  const onBack = vi.fn();
  const view = renderWithServices(<CricketSetupScreen onBack={onBack} onStarted={onStarted} />, store);
  return { ...view, onStarted, onBack, user: userEvent.setup() };
}

const start = () => screen.getByRole('button', { name: 'Spiel starten' });

describe('CricketSetupScreen', () => {
  it('braucht zwei Teilnehmer und startet dann gegen den Bot', async () => {
    const { user, onStarted, gameService } = await setup();
    expect(start()).toBeDisabled();
    await user.click(await screen.findByRole('button', { name: 'Andy hinzufügen' }));
    expect(screen.getByText('Mindestens zwei Teilnehmer')).toBeInTheDocument();
    expect(start()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Schwer' }));
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    expect(screen.queryByText('Mindestens zwei Teilnehmer')).not.toBeInTheDocument();
    await user.click(start());
    expect(onStarted).toHaveBeenCalledWith('id-1');
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toEqual({ type: 'cricket' });
    expect(game.ok && game.value.participants).toEqual([
      { kind: 'human', playerId: 'andy' },
      { kind: 'bot', name: 'Bot (Schwer)', skill: { targetAverage: 55 } },
    ]);
  });

  it('nur Bots reichen nicht', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    expect(screen.getByText('Mindestens ein menschlicher Spieler')).toBeInTheDocument();
    expect(start()).toBeDisabled();
  });

  it('erklärt die Regeln kurz', async () => {
    await setup();
    expect(screen.getByText(/15 bis 20 und Bull/)).toBeInTheDocument();
  });

  it('meldet einen Speicherfehler beim Starten', async () => {
    const store = createInMemoryStore();
    store.games.save = () => Promise.resolve(err({ code: 'QUOTA_EXCEEDED', message: 'Speicher voll.' }));
    const { user, onStarted } = await setup(store);
    await user.click(await screen.findByRole('button', { name: 'Andy hinzufügen' }));
    await user.click(screen.getByRole('button', { name: 'Bot hinzufügen' }));
    await user.click(start());
    expect(await screen.findByRole('alert')).toHaveTextContent('Speicher voll.');
    expect(onStarted).not.toHaveBeenCalled();
  });

  it('Zurück', async () => {
    const { user, onBack } = await setup();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
