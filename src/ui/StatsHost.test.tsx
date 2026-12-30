import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameService } from '../app/gameService';
import { createInMemoryStore } from '../app/inMemoryRepositories';
import { MatchService } from '../app/matchService';
import type { Participant } from '../app/ports';
import { ds } from '../core/games/testDarts';
import { seededRng } from '../core/rng';
import { GamePlayScreen } from './screens/GamePlayScreen';
import { CHECKOUT_HOLD_MS, PlayScreen } from './screens/PlayScreen';
import { PlayersScreen } from './screens/PlayersScreen';
import { StatsHost } from './StatsHost';
import { renderWithServices } from './testUtils';
import { BOT_DELAY_MS } from './usePlayQueue';

const ANDY: Participant = { kind: 'human', playerId: 'andy' };
const BOT: Participant = { kind: 'bot', name: 'Bot', skill: { targetAverage: 50 } };
const X01 = { startScore: 301, inMode: 'straight', outMode: 'double', legsToWinSet: 1, setsToWinMatch: 1 } as const;

const noop = () => undefined;
const button = (name: string) => screen.getByRole('button', { name });

async function storeWithAndy() {
  const store = createInMemoryStore();
  await store.players.save({ id: 'andy', name: 'Andy', createdAt: '1' });
  return store;
}

async function setupMatch(participants: Participant[], darts: string) {
  const store = await storeWithAndy();
  const service = new MatchService(store.matches, seededRng(1), () => new Date(0), () => 'm1');
  await service.start(X01, participants);
  for (const dart of ds(darts)) expect((await service.throwDart('m1', dart)).ok).toBe(true);
  renderWithServices(
    <StatsHost>
      <PlayScreen matchId="m1" onNewGame={noop} onHome={noop} />
    </StatsHost>,
    store,
  );
  return store;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Statistik von überall', () => {
  it('zeigt mitten im X01 dieses Spiel und alle Spiele; danach geht es an derselben Stelle weiter', async () => {
    const user = userEvent.setup();
    await setupMatch([ANDY], 'T20 S20');
    await user.click(await screen.findByRole('button', { name: 'Statistik' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Statistik' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dieses Spiel' })).toBeChecked();
    expect(screen.getByRole('row', { name: '20 1 0 1 2 100 %' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Spielwerte' })).toBeInTheDocument();
    // Der Spielbildschirm ist solange verborgen und nicht bedienbar.
    expect(screen.queryByRole('button', { name: 'Spiel abbrechen' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Alle Spiele' }));
    expect(await screen.findByText(/Noch keine beendeten Spiele/)).toBeInTheDocument();

    await user.click(button('← Zurück'));
    expect(screen.queryByRole('heading', { name: 'Statistik' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Andy Rest')).toHaveTextContent('221');
    await user.click(button('1'));
    expect(await screen.findByText('220', { selector: '.sr-only' })).toBeInTheDocument();
  });

  it('zeigt mitten im Training die bisherigen Treffer', async () => {
    const user = userEvent.setup();
    const store = await storeWithAndy();
    const service = new GameService(store.games, seededRng(1), () => new Date(0), () => 'g1');
    await service.start({ type: 'scoring', target: 20, visits: 5 }, [ANDY]);
    await service.throwDart('g1', { kind: 'hit', number: 5, multiplier: 1 });
    renderWithServices(
      <StatsHost>
        <GamePlayScreen gameId="g1" onAgain={noop} onNew={noop} onHome={noop} />
      </StatsHost>,
      store,
    );
    await user.click(await screen.findByRole('button', { name: 'Statistik' }));
    expect(screen.getByRole('row', { name: '5 1 0 0 1 100 %' })).toBeInTheDocument();
    await user.click(button('← Zurück'));
    expect(button('Training abbrechen')).toBeInTheDocument();
  });

  it('der Bot wartet, solange die Statistik offen ist', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const store = await setupMatch([ANDY, BOT], 'S20 S20 S20');
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const thrown = async () => {
      const r = await store.matches.get('m1');
      return r.ok ? r.value.match.events.length : -1;
    };
    await wait(0);
    act(() => {
      button('Statistik').click();
    });
    await wait(5 * BOT_DELAY_MS + CHECKOUT_HOLD_MS);
    expect(await thrown()).toBe(3);
    act(() => {
      button('← Zurück').click();
    });
    await wait(BOT_DELAY_MS);
    expect(await thrown()).toBe(4);
  });

  it('auch der Cricket-Bot wartet', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const store = await storeWithAndy();
    const service = new GameService(store.games, seededRng(1), () => new Date(0), () => 'g1');
    await service.start({ type: 'cricket' }, [BOT, ANDY]);
    renderWithServices(
      <StatsHost>
        <GamePlayScreen gameId="g1" onAgain={noop} onNew={noop} onHome={noop} />
      </StatsHost>,
      store,
    );
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const thrown = async () => {
      const r = await store.games.get('g1');
      return r.ok ? r.value.game.darts.length : -1;
    };
    await wait(0);
    act(() => {
      button('Statistik').click();
    });
    await wait(5 * BOT_DELAY_MS);
    expect(await thrown()).toBe(0);
    act(() => {
      button('← Zurück').click();
    });
    await wait(BOT_DELAY_MS);
    expect(await thrown()).toBe(1);
  });

  it('die Pause nach einem Bot-Checkout wartet ebenfalls, damit man ihn danach noch sieht', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await setupMatch([BOT], '');
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const checkedOut = () => screen.queryByText('Bot hat ausgecheckt!');
    await wait(0);
    for (let i = 0; i < 300 && checkedOut() === null; i += 1) await wait(BOT_DELAY_MS);
    expect(checkedOut()).toBeInTheDocument();
    act(() => {
      button('Statistik').click();
    });
    await wait(3 * CHECKOUT_HOLD_MS);
    act(() => {
      button('← Zurück').click();
    });
    expect(checkedOut()).toBeInTheDocument();
    await wait(CHECKOUT_HOLD_MS);
    expect(screen.getByText('Bot gewinnt!')).toBeInTheDocument();
  });

  it('setzt den Fokus auf die Statistik und danach zurück auf die Taste im Spiel', async () => {
    const user = userEvent.setup();
    await setupMatch([ANDY], 'T20');
    await user.click(await screen.findByRole('button', { name: 'Statistik' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Statistik' })).toHaveFocus();
    await user.click(button('← Zurück'));
    expect(button('Statistik')).toHaveFocus();
  });

  it('springt nach dem Schließen an die vorige Stelle der Seite', async () => {
    const user = userEvent.setup();
    await setupMatch([ANDY], 'T20 T20 T20 T20 S20 S1 D20');
    await screen.findByText('Andy gewinnt!');
    document.documentElement.scrollTop = 420;
    await user.click(button('Statistik'));
    expect(document.documentElement.scrollTop).toBe(0);
    await user.click(button('← Zurück'));
    expect(document.documentElement.scrollTop).toBe(420);
  });

  it('ist in der Zusammenfassung gesperrt, solange gespeichert wird', async () => {
    const user = userEvent.setup();
    const store = await setupMatch([ANDY], 'T20 T20 T20 T20 S20 S1 D20');
    await screen.findByText('Andy gewinnt!');
    const real = store.matches.save.bind(store.matches);
    const pending: { save: () => void } = { save: noop };
    store.matches.save = async (m) => {
      await new Promise<void>((resolve) => (pending.save = resolve));
      return real(m);
    };
    await user.click(button('Letzten Wurf zurücknehmen'));
    expect(button('Statistik')).toBeDisabled();
    pending.save();
    expect(await screen.findByLabelText('Andy Rest')).toHaveTextContent('40');
  });

  it('ist nach dem Spiel auch aus der Zusammenfassung erreichbar', async () => {
    const user = userEvent.setup();
    await setupMatch([ANDY], 'T20 T20 T20 T20 S20 S1 D20');
    await screen.findByText('Andy gewinnt!');
    await user.click(button('Statistik'));
    await user.click(screen.getByRole('radio', { name: 'Alle Spiele' }));
    expect(await screen.findByText('1 beendetes Spiel')).toBeInTheDocument();
    await user.click(button('← Zurück'));
    expect(screen.getByText('Andy gewinnt!')).toBeInTheDocument();
  });

  it('behält Eingaben auf den übrigen Bildschirmen und zeigt dort gleich alle Spiele', async () => {
    const user = userEvent.setup();
    renderWithServices(
      <StatsHost>
        <PlayersScreen onBack={noop} />
      </StatsHost>,
      await storeWithAndy(),
    );
    await user.type(screen.getByLabelText('Neuer Spieler'), 'Be');
    await user.click(button('Statistik'));
    expect(screen.queryByRole('radio', { name: 'Dieses Spiel' })).not.toBeInTheDocument();
    expect(await screen.findByText(/Noch keine beendeten Spiele/)).toBeInTheDocument();
    await user.click(button('← Zurück'));
    expect(screen.getByLabelText('Neuer Spieler')).toHaveValue('Be');
  });

  it('die Auswahl in der Statistik verstellt die der Zusammenfassung darunter nicht', async () => {
    const user = userEvent.setup();
    await setupMatch([ANDY, { ...ANDY, playerId: 'bea' }], 'T20 T20 T20 0 0 0 T20 S20 S1 0 0 0 D20');
    await screen.findByText('Andy gewinnt!');
    await user.click(button('Statistik'));
    await user.click(screen.getByRole('radio', { name: 'Unbekannter Spieler' }));
    const groups = [...document.querySelectorAll<HTMLInputElement>('input[type=radio]')].map((r) => r.name);
    // Zusammenfassung darunter, Umfang und Spieler der Statistik: drei getrennte Gruppen.
    expect(new Set(groups).size).toBe(3);
    await user.click(button('← Zurück'));
    const hits = within(screen.getByRole('region', { name: 'Treffer' }));
    expect(hits.getByRole('radio', { name: 'Andy' })).toBeChecked();
  });
});
