import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { MISS } from '../../core/dart';
import { DOUBLES_IN_ORDER } from '../../core/games/doubles';
import { err } from '../../core/result';
import { renderWithServices } from '../testUtils';
import { TrainingScreen, type TrainingChoice } from './TrainingScreen';

const ANDY = { id: 'andy', name: 'Andy', createdAt: '2026-12-21T09:00:00.000Z' };
const BEA = { id: 'bea', name: 'Bea', createdAt: '2026-12-21T10:00:00.000Z' };

async function setup(players = [ANDY, BEA], store = createInMemoryStore(), initial?: TrainingChoice) {
  for (const p of players) await store.players.save(p);
  const onStarted = vi.fn();
  const onBack = vi.fn();
  const view = renderWithServices(<TrainingScreen {...(initial === undefined ? {} : { initial })} onBack={onBack} onStarted={onStarted} />, store);
  return { ...view, onStarted, onBack, user: userEvent.setup() };
}

const start = () => screen.getByRole('button', { name: 'Training starten' });

describe('TrainingScreen', () => {
  it('startet Around the Clock für den ersten Spieler mit einem Tipp', async () => {
    const { user, onStarted, gameService } = await setup();
    expect(await screen.findByRole('radio', { name: 'Andy' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Around the Clock' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Jedes Feld zählt' })).toBeChecked();
    await user.click(start());
    expect(onStarted).toHaveBeenCalledWith('id-1');
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toEqual({ type: 'aroundTheClock', field: 'any' });
    expect(game.ok && game.value.participants).toEqual([{ kind: 'human', playerId: 'andy' }]);
  });

  it('startet das Punkte-Training mit gewähltem Ziel, Aufnahmen und Spieler', async () => {
    const { user, onStarted, gameService } = await setup();
    await user.click(await screen.findByRole('radio', { name: 'Bea' }));
    await user.click(screen.getByRole('radio', { name: 'Punkte-Training' }));
    expect(screen.getByRole('radio', { name: 'T20' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '10' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'T19' }));
    await user.click(screen.getByRole('radio', { name: '5' }));
    await user.click(start());
    expect(onStarted).toHaveBeenCalledOnce();
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toEqual({ type: 'scoring', target: 19, visits: 5 });
    expect(game.ok && game.value.participants).toEqual([{ kind: 'human', playerId: 'bea' }]);
  });

  it('startet das Doppel-Training, der Reihe nach oder ausgelost', async () => {
    const { user, onStarted, gameService } = await setup([ANDY]);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(screen.getByRole('radio', { name: 'Doppel-Training' }));
    expect(screen.getByRole('radio', { name: 'Der Reihe nach' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '3' })).toBeChecked();
    await user.click(start());
    const inOrder = await gameService.load('id-1');
    expect(inOrder.ok && inOrder.value.game.config).toEqual({
      type: 'doubles',
      order: 'sequence',
      dartsPerDouble: 3,
      sequence: DOUBLES_IN_ORDER,
    });
    await user.click(screen.getByRole('radio', { name: 'Zufällig' }));
    await user.click(screen.getByRole('radio', { name: '6' }));
    await user.click(start());
    expect(onStarted).toHaveBeenLastCalledWith('id-2');
    const drawn = await gameService.load('id-2');
    expect(drawn.ok && drawn.value.game.config).toMatchObject({ order: 'random', dartsPerDouble: 6 });
    expect(drawn.ok && drawn.value.game.config).not.toMatchObject({ sequence: DOUBLES_IN_ORDER });
  });

  it('startet das Check-in-Training mit gewähltem Doppel und Versuchen', async () => {
    const { user, gameService } = await setup([ANDY]);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(screen.getByRole('radio', { name: 'Check-in-Training' }));
    expect(screen.getByRole('radio', { name: 'D20' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '10' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Bull' }));
    await user.click(screen.getByRole('radio', { name: '20' }));
    await user.click(start());
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toEqual({ type: 'checkIn', target: 25, attempts: 20 });
  });

  it("startet Bob's 27 und erklärt die Regeln", async () => {
    const { user, gameService } = await setup([ANDY]);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(screen.getByRole('radio', { name: "Bob's 27" }));
    expect(screen.getByText(/Du startest mit 27 Punkten/)).toBeInTheDocument();
    await user.click(start());
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toEqual({ type: 'bobs27' });
  });

  it('startet die 121er-Leiter mit gewählter Anzahl Versuche', async () => {
    const { user, gameService } = await setup([ANDY]);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(screen.getByRole('radio', { name: '121er-Leiter' }));
    expect(screen.getByRole('radio', { name: '10' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: '5' }));
    await user.click(start());
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toEqual({ type: 'ladder', rounds: 5 });
  });

  it('nach einem ausgelosten Training lässt sich „Der Reihe nach“ starten', async () => {
    const { user, gameService } = await setup([ANDY], createInMemoryStore(), {
      config: { type: 'doubles', order: 'random', dartsPerDouble: 3, sequence: [...DOUBLES_IN_ORDER].reverse() },
      playerId: 'andy',
    });
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(screen.getByRole('radio', { name: 'Der Reihe nach' }));
    await user.click(start());
    const game = await gameService.load('id-1');
    expect(game.ok && game.value.game.config).toMatchObject({ order: 'sequence', sequence: DOUBLES_IN_ORDER });
  });

  it('sagt bei den Doppel-Übungen, dass bei Bull nur die Mitte zählt', async () => {
    const { user } = await setup([ANDY]);
    for (const name of ['Doppel-Training', 'Check-in-Training', "Bob's 27"]) {
      await user.click(screen.getByRole('radio', { name }));
      expect(screen.getByText(/Bei Bull zählt nur die Mitte \(50\)\./)).toBeInTheDocument();
    }
  });

  it('behält die Regeln einer Übung beim Hin- und Herwechseln', async () => {
    const { user } = await setup([ANDY], createInMemoryStore(), {
      config: { type: 'doubles', order: 'random', dartsPerDouble: 9, sequence: DOUBLES_IN_ORDER },
      playerId: 'andy',
    });
    await user.click(screen.getByRole('radio', { name: 'Punkte-Training' }));
    await user.click(screen.getByRole('radio', { name: 'Doppel-Training' }));
    for (const name of ['Zufällig', '9']) expect(screen.getByRole('radio', { name })).toBeChecked();
  });

  it('zeigt den Rekord zu den gewählten Regeln', async () => {
    const { user, gameService } = await setup();
    expect(await screen.findByText('Noch kein Ergebnis mit diesen Regeln.')).toBeInTheDocument();
    const config = { type: 'scoring', target: 20, visits: 5 } as const;
    const started = await gameService.start(config, [{ kind: 'human', playerId: 'andy' }]);
    if (!started.ok) throw new Error('Testaufbau');
    await gameService.throwDart(started.value.id, { kind: 'hit', number: 20, multiplier: 3 });
    for (let i = 0; i < 14; i += 1) await gameService.throwDart(started.value.id, MISS);
    await user.click(screen.getByRole('radio', { name: 'Punkte-Training' }));
    await user.click(screen.getByRole('radio', { name: '5' }));
    expect(await screen.findByText('Dein Rekord: 60 Punkte')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Bea' }));
    expect(await screen.findByText('Noch kein Ergebnis mit diesen Regeln.')).toBeInTheDocument();
  });

  it('sagt, wenn alte Ergebnisse nicht lesbar sind', async () => {
    const store = createInMemoryStore();
    store.games.listFinished = () => Promise.resolve({ ok: true, value: { games: [], skipped: [{ id: 'x', message: 'y' }] } });
    await setup([ANDY], store);
    expect(await screen.findByText(/1 gespeichertes Spiel konnte nicht gelesen werden/)).toBeInTheDocument();
  });

  it('meldet einen Fehler beim Laden des Rekords, Starten geht trotzdem', async () => {
    const store = createInMemoryStore();
    store.games.listFinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    await setup([ANDY], store);
    expect(await screen.findByText(/Der Rekord konnte nicht geladen werden: .*Lesefehler\./)).toBeInTheDocument();
    expect(start()).toBeEnabled();
  });

  it('ohne Spieler: erst anlegen, dann ist er ausgewählt', async () => {
    const { user } = await setup([]);
    expect(start()).toBeDisabled();
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Carl');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(await screen.findByRole('radio', { name: 'Carl' })).toBeChecked();
    expect(start()).toBeEnabled();
  });

  it('meldet einen ungültigen Namen', async () => {
    const { user } = await setup([ANDY]);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.type(screen.getByLabelText('Neuer Spieler'), 'andy');
    await user.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Einen Spieler mit diesem Namen gibt es schon.');
  });

  it('meldet einen Speicherfehler beim Starten und bleibt auf dem Bildschirm', async () => {
    const store = createInMemoryStore();
    store.games.save = () => Promise.resolve(err({ code: 'QUOTA_EXCEEDED', message: 'Speicher voll.' }));
    const { user, onStarted } = await setup([ANDY], store);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(start());
    expect(await screen.findByRole('alert')).toHaveTextContent('Speicher voll.');
    expect(onStarted).not.toHaveBeenCalled();
    expect(start()).toBeEnabled();
  });

  it('meldet, wenn die Spieler nicht geladen werden konnten', async () => {
    const store = createInMemoryStore();
    store.players.list = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    await setup([], store);
    expect(await screen.findByRole('alert')).toHaveTextContent('Lesefehler.');
  });

  it('übernimmt nach einem Training Spieler und Übung, damit das Ergebnis nicht beim Falschen landet', async () => {
    await setup([ANDY, BEA], createInMemoryStore(), {
      config: { type: 'scoring', target: 18, visits: 20 },
      playerId: 'bea',
    });
    expect(await screen.findByRole('radio', { name: 'Bea' })).toBeChecked();
    for (const name of ['Punkte-Training', 'T18', '20']) expect(screen.getByRole('radio', { name })).toBeChecked();
  });

  it('wer während des Startens zurückgeht, wird nicht ins Training gezogen', async () => {
    const store = createInMemoryStore();
    const real = store.games.save.bind(store.games);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    store.games.save = async (g) => {
      await gate;
      return real(g);
    };
    const { user, onStarted, unmount, gameService } = await setup([ANDY], store);
    await screen.findByRole('radio', { name: 'Andy' });
    await user.click(start());
    unmount();
    release();
    expect((await gameService.load('id-1')).ok).toBe(true);
    await Promise.resolve();
    expect(onStarted).not.toHaveBeenCalled();
  });

  it('Zurück', async () => {
    const { user, onBack } = await setup();
    await user.click(screen.getByRole('button', { name: '← Zurück' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
