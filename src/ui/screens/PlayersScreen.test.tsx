import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { err } from '../../core/result';
import { renderWithServices } from '../testUtils';
import { PlayersScreen } from './PlayersScreen';

function renderPlayers(store = createInMemoryStore()) {
  const onBack = vi.fn();
  const view = renderWithServices(<PlayersScreen onBack={onBack} />, store);
  return { ...view, onBack, user: userEvent.setup() };
}

async function addPlayer(user: ReturnType<typeof userEvent.setup>, name: string) {
  const input = screen.getByLabelText('Neuer Spieler');
  await user.clear(input);
  if (name !== '') await user.type(input, name);
  await user.click(screen.getByRole('button', { name: 'Anlegen' }));
}

describe('PlayersScreen', () => {
  it('zeigt bei leerer Liste den Hinweis und blendet ihn nach dem Anlegen aus', async () => {
    const { user } = renderPlayers();
    expect(await screen.findByText('Noch keine Spieler angelegt.')).toBeInTheDocument();
    await addPlayer(user, 'Anna');
    expect(screen.queryByText('Noch keine Spieler angelegt.')).not.toBeInTheDocument();
  });

  it('legt einen Spieler an: erscheint in der Liste, Eingabe wird geleert', async () => {
    const { user } = renderPlayers();
    await screen.findByText('Noch keine Spieler angelegt.');
    await addPlayer(user, 'Anna');
    expect(await screen.findByRole('listitem')).toHaveTextContent('Anna');
    expect(screen.getByLabelText('Neuer Spieler')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt den Leerhinweis nicht, solange die Liste noch lädt', async () => {
    const store = createInMemoryStore();
    store.players.list = () => new Promise(() => undefined);
    renderPlayers(store);
    expect(await screen.findByRole('heading', { name: 'Spieler' })).toBeInTheDocument();
    expect(screen.queryByText('Noch keine Spieler angelegt.')).not.toBeInTheDocument();
  });

  it('zeigt vorhandene Spieler aus dem Speicher', async () => {
    const store = createInMemoryStore();
    await store.players.save({ id: 'p1', name: 'Berta', createdAt: '2026-12-21T09:00:00.000Z' });
    renderPlayers(store);
    expect(await screen.findByText('Berta')).toBeInTheDocument();
    expect(screen.queryByText('Noch keine Spieler angelegt.')).not.toBeInTheDocument();
  });

  it('meldet einen leeren Namen im Banner und legt nichts an', async () => {
    const { user } = renderPlayers();
    await screen.findByText('Noch keine Spieler angelegt.');
    await addPlayer(user, '');
    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte einen Namen eingeben.');
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('meldet doppelte Namen unabhängig von Groß/Kleinschreibung', async () => {
    const { user } = renderPlayers();
    await screen.findByText('Noch keine Spieler angelegt.');
    await addPlayer(user, 'Anna');
    await screen.findByRole('listitem');
    await addPlayer(user, 'aNNa');
    expect(await screen.findByRole('alert')).toHaveTextContent('Einen Spieler mit diesem Namen gibt es schon.');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('löscht den Fehler nach erfolgreichem Anlegen', async () => {
    const { user } = renderPlayers();
    await screen.findByText('Noch keine Spieler angelegt.');
    await addPlayer(user, '');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await addPlayer(user, 'Anna');
    expect(await screen.findByRole('listitem')).toHaveTextContent('Anna');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt bei Ladefehler ein Banner, der Bildschirm bleibt bedienbar', async () => {
    const store = createInMemoryStore();
    const realList = store.players.list.bind(store.players);
    let calls = 0;
    store.players.list = () => {
      calls += 1;
      return calls === 1
        ? Promise.resolve(err({ code: 'STORAGE_UNAVAILABLE', message: 'Kein Zugriff auf den Speicher.' }))
        : realList();
    };
    const { user, onBack } = renderPlayers(store);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kein Zugriff auf den Speicher.');
    await addPlayer(user, 'Anna');
    expect(await screen.findByRole('listitem')).toHaveTextContent('Anna');
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
