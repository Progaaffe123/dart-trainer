import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { MatchService } from '../../app/matchService';
import { PlayerService } from '../../app/playerService';
import type { MatchRepository, Participant } from '../../app/ports';
import { err } from '../../core/result';
import { seededRng } from '../../core/rng';
import type { X01Config } from '../../core/x01/match';
import { ServicesProvider } from '../services';
import { PlayScreen } from './PlayScreen';

const CONFIG: X01Config = {
  startScore: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};
const BOT: Participant = { kind: 'bot', name: 'Bot (Ø 60)', skill: { targetAverage: 60 } };

async function setup(options: { config?: X01Config; withBot?: boolean; fakeTimers?: boolean } = {}) {
  if (options.fakeTimers === true) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // Testing Library erkennt Fake-Timer nur über ein `jest`-Objekt und blockiert sonst in `waitFor`/`user.click`.
    Object.assign(globalThis, { jest: { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) } });
  }
  const store = createInMemoryStore();
  const control: { failSave: boolean; gate: Promise<void> | null } = { failSave: false, gate: null };
  const matches: MatchRepository = {
    ...store.matches,
    save: async (m) => {
      if (control.gate !== null) await control.gate;
      return control.failSave
        ? err({ code: 'QUOTA_EXCEEDED' as const, message: 'Speicher voll.' })
        : store.matches.save(m);
    },
  };
  let n = 0;
  const idGen = () => `id-${String((n += 1))}`;
  const clock = () => new Date('2026-12-21T10:00:00.000Z');
  const matchService = new MatchService(matches, seededRng(1), clock, idGen);
  const playerService = new PlayerService(store.players, clock, idGen);
  const andy = await playerService.create('Andy');
  if (!andy.ok) throw new Error('Spieler konnte nicht angelegt werden');
  const participants: Participant[] = [{ kind: 'human', playerId: andy.value.id }];
  if (options.withBot === true) participants.push(BOT);
  const started = await matchService.start(options.config ?? CONFIG, participants);
  if (!started.ok) throw new Error('Spiel konnte nicht gestartet werden');
  const onNewGame = vi.fn();
  const onHome = vi.fn();
  const view = render(
    <ServicesProvider services={{ matchService, playerService }}>
      <PlayScreen matchId={started.value.id} onNewGame={onNewGame} onHome={onHome} />
    </ServicesProvider>,
  );
  const user = userEvent.setup({
    delay: null,
    ...(options.fakeTimers === true ? { advanceTimers: (ms: number) => vi.advanceTimersByTime(ms) } : {}),
  });
  await screen.findByLabelText('Spielstand');
  return { ...view, user, control, matchService, onNewGame, onHome, matchId: started.value.id };
}

const remaining = (name = 'Andy') => screen.getByLabelText(`${name} Rest`);
const key = (name: string) => screen.getByRole('button', { name });

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(globalThis, 'jest');
});

describe('PlayScreen Dart-Eingabe', () => {
  it('zeigt Spielstand, Konfiguration und Checkout-Vorschlag', async () => {
    await setup();
    expect(remaining()).toHaveTextContent('501');
    expect(screen.getByText('501 · Double-Out · First to 1 Leg')).toBeInTheDocument();
  });

  it('T dann 20 reduziert den Rest um 60 und springt auf S zurück', async () => {
    const { user } = await setup();
    await user.click(key('T'));
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('441');
    expect(key('S')).toHaveAttribute('aria-pressed', 'true');
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('421');
  });

  it('T25 ist nicht wählbar', async () => {
    const { user } = await setup();
    await user.click(key('T'));
    expect(key('25')).toBeDisabled();
    await user.click(key('D'));
    expect(key('25')).toBeEnabled();
  });

  it('zeigt S / D / T / Miss unter den Zahlen, direkt über Summe und Rückgängig', async () => {
    await setup();
    const below = (first: HTMLElement, second: HTMLElement) =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
    const multipliers = screen.getByRole('group', { name: 'Multiplikator' });
    expect(below(screen.getByRole('group', { name: 'Zahlen' }), multipliers)).toBe(true);
    expect(below(multipliers, screen.getByRole('switch', { name: 'Summe' }))).toBe(true);
  });

  it('Miss zählt als Dart ohne Punkte', async () => {
    const { user } = await setup();
    await user.click(key('Miss'));
    expect(remaining()).toHaveTextContent('501');
    expect(screen.getByLabelText('Aufnahme')).toHaveTextContent('MISS');
  });

  it('Undo stellt den Rest wieder her', async () => {
    const { user } = await setup();
    await user.click(key('T'));
    await user.click(key('20'));
    await user.click(key('Rückgängig'));
    expect(remaining()).toHaveTextContent('501');
  });

  it('zeigt den Checkout-Vorschlag für den aktiven Spieler', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('T'));
      await user.click(key('20'));
    }
    expect(remaining()).toHaveTextContent('121');
    expect(screen.getByText(/Vorschlag:/)).toHaveTextContent(/T20/);
  });
});

describe('PlayScreen Ø bis 100 im Spielstand', () => {
  it('zeigt ohne passende Aufnahme einen Strich und danach den Wert', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    const board = screen.getByRole('list', { name: 'Spielstand' });
    expect(board).toHaveTextContent('Ø 0.0 · Ø bis 100: — · Legs 0');
    for (let i = 0; i < 3; i++) {
      await user.click(key('T'));
      await user.click(key('20'));
    }
    expect(board).toHaveTextContent('Ø 180.0 · Ø bis 100: 180.0 · Legs 0');
  });
});

describe('PlayScreen Summeneingabe', () => {
  async function enter(user: ReturnType<typeof userEvent.setup>, digits: string) {
    for (const d of digits) await user.click(key(d));
  }

  it('bucht eine Summe ohne Rückfrage, wenn kein Checkout möglich ist', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await enter(user, '100');
    await user.click(key('OK'));
    expect(remaining()).toHaveTextContent('401');
    expect(screen.queryByText('Darts aufs Doppel')).not.toBeInTheDocument();
  });

  it('fragt ohne mögliches Finish nicht nach Darts, sondern zeigt den Kernfehler', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await enter(user, '180');
    await user.click(key('OK'));
    await enter(user, '152');
    await user.click(key('OK'));
    expect(remaining()).toHaveTextContent('169');
    await enter(user, '169');
    await user.click(key('OK'));
    expect(screen.queryByRole('group', { name: 'Darts gesamt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: '0' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Die Summe 169 ist mit drei Darts nicht möglich.');
    expect(remaining()).toHaveTextContent('169');
  });

  it('lehnt Summen über 180 sofort ab', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await enter(user, '190');
    expect(screen.getByRole('alert')).toHaveTextContent('höchstens 180');
    expect(key('OK')).toBeDisabled();
    await user.click(key('Löschen'));
    await user.click(key('Löschen'));
    expect(key('OK')).toBeEnabled();
  });

  it('fragt bei Summe = Rest nach Darts gesamt und Darts aufs Doppel', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await enter(user, '180');
    await user.click(key('OK'));
    await enter(user, '100');
    await user.click(key('OK'));
    await user.click(key('Bestätigen'));
    expect(remaining()).toHaveTextContent('21');
    await enter(user, '21');
    await user.click(key('OK'));
    const group = screen.getByRole('group', { name: 'Darts gesamt' });
    await user.click(within(group).getByRole('radio', { name: '2' }));
    expect(screen.getByRole('group', { name: 'Darts aufs Doppel' })).toBeInTheDocument();
    await user.click(key('Bestätigen'));
    expect(await screen.findByText('Andy gewinnt!')).toBeInTheDocument();
    expect(screen.getByText('1/1 (100 %)')).toBeInTheDocument();
  });

  it('fragt bei möglichem Finish aber niedrigerer Summe nur nach Darts aufs Doppel', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await enter(user, '180');
    await user.click(key('OK'));
    await enter(user, '60');
    await user.click(key('OK'));
    expect(screen.queryByRole('group', { name: 'Darts gesamt' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '0' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: '2' }));
    await user.click(key('Bestätigen'));
    expect(remaining()).toHaveTextContent('61');
  });
});

describe('PlayScreen Rückgängig während einer Operation', () => {
  it('ist gesperrt, solange gespeichert wird, und danach wieder frei', async () => {
    const { user, control } = await setup();
    let release: () => void = () => undefined;
    control.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await user.click(key('20'));
    expect(key('Rückgängig')).toBeDisabled();
    control.gate = null;
    await act(async () => {
      release();
      await Promise.resolve();
    });
    expect(remaining()).toHaveTextContent('481');
    expect(key('Rückgängig')).toBeEnabled();
  });
});

describe('PlayScreen Summeneingabe: Dart-Anzahlen', () => {
  async function enter(user: ReturnType<typeof userEvent.setup>, digits: string) {
    for (const d of digits) await user.click(key(d));
  }
  async function to121(config: X01Config) {
    const ctx = await setup({ config: { ...config, startScore: 301 } });
    await ctx.user.click(screen.getByRole('switch', { name: 'Summe' }));
    await enter(ctx.user, '180');
    await ctx.user.click(key('OK'));
    expect(remaining()).toHaveTextContent('121');
    return ctx;
  }

  it('bietet bei einem Checkout nur mögliche Dart-Anzahlen an (Rest 21: mindestens 2)', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    for (const t of ['180', '100']) {
      await enter(user, t);
      await user.click(key('OK'));
    }
    await user.click(key('Bestätigen'));
    await enter(user, '21');
    await user.click(key('OK'));
    const group = screen.getByRole('group', { name: 'Darts gesamt' });
    expect(within(group).queryByRole('radio', { name: '1' })).not.toBeInTheDocument();
    expect(within(group).getByRole('radio', { name: '2' })).toBeInTheDocument();
    expect(within(group).getByRole('radio', { name: '3' })).toBeInTheDocument();
  });

  it('fragt bei einem Bust nach Darts aufs Doppel, wenn ein Finish möglich war', async () => {
    const { user, matchService, matchId } = await to121(CONFIG);
    const spy = vi.spyOn(matchService, 'enterVisitTotal');
    await enter(user, '125');
    await user.click(key('OK'));
    expect(screen.queryByRole('group', { name: 'Darts gesamt' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '2' }));
    await user.click(key('Bestätigen'));
    expect(spy).toHaveBeenCalledWith(matchId, 125, 3, 2);
    expect(remaining()).toHaveTextContent('121');
  });

  it('fragt bei Single-Out nie nach Darts aufs Doppel und sendet 0', async () => {
    const { user, matchService, matchId } = await to121({ ...CONFIG, outMode: 'single' });
    const spy = vi.spyOn(matchService, 'enterVisitTotal');
    await enter(user, '60');
    await user.click(key('OK'));
    expect(screen.queryByText('Darts aufs Doppel')).not.toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith(matchId, 60, 3, 0);
    await enter(user, '125');
    await user.click(key('OK'));
    expect(spy).toHaveBeenLastCalledWith(matchId, 125, 3, 0);
  });

  it('fragt bei Single-Out-Checkout nur nach Darts gesamt', async () => {
    const { user, matchService, matchId } = await to121({ ...CONFIG, outMode: 'single' });
    const spy = vi.spyOn(matchService, 'enterVisitTotal');
    await enter(user, '121');
    await user.click(key('OK'));
    expect(screen.getByRole('group', { name: 'Darts gesamt' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Darts aufs Doppel' })).not.toBeInTheDocument();
    await user.click(key('Bestätigen'));
    expect(spy).toHaveBeenCalledWith(matchId, 121, 3, 0);
  });

  it('nennt bei Master-Out Doppel/Triple', async () => {
    const { user } = await to121({ ...CONFIG, outMode: 'master' });
    await enter(user, '60');
    await user.click(key('OK'));
    expect(screen.getByRole('group', { name: 'Darts aufs Doppel/Triple' })).toBeInTheDocument();
  });
});

describe('PlayScreen Zusammenfassung', () => {
  it('zeigt nach dem Checkout Sieger, Statistik und Navigation', async () => {
    const { user, onNewGame, onHome } = await setup({ config: { ...CONFIG, startScore: 301, outMode: 'single' } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('T'));
      await user.click(key('20'));
    }
    await user.click(key('T'));
    await user.click(key('20'));
    await user.click(key('T'));
    await user.click(key('19'));
    await user.click(key('4'));
    expect(await screen.findByText('Andy gewinnt!')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByRole('row', { name: /3-Dart-Ø/ })).toHaveTextContent('150.5');
    for (const label of ['3-Dart-Ø', 'First-9-Ø', 'Checkout-Quote', 'Höchstes Finish', 'Bestes Leg (Darts)', '60–99', '100–139', '140–179', '180', 'Legs']) {
      expect(within(table).getByRole('rowheader', { name: label })).toBeInTheDocument();
    }
    await user.click(key('Neues Spiel'));
    expect(onNewGame).toHaveBeenCalledOnce();
    await user.click(key('Startseite'));
    expect(onHome).toHaveBeenCalledOnce();
  });

  it('zeigt die Zeile "Ø bis 100" direkt unter dem 3-Dart-Ø', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301, outMode: 'single' } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('T'));
      await user.click(key('20'));
    }
    // Rest 121: S20 S1 Miss -> 100, danach T20 D20 zum Checkout (beginnt bei 100, zählt nicht)
    await user.click(key('20'));
    await user.click(key('1'));
    await user.click(key('Miss'));
    await user.click(key('T'));
    await user.click(key('20'));
    await user.click(key('D'));
    await user.click(key('20'));
    expect(await screen.findByText('Andy gewinnt!')).toBeInTheDocument();
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('3-Dart-Ø112.9');
    expect(rows[2]).toHaveTextContent('Ø bis 100100.5');
  });

  it('erlaubt, den letzten Wurf zurückzunehmen', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301, outMode: 'single' } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('T'));
      await user.click(key('20'));
    }
    await user.click(key('T'));
    await user.click(key('20'));
    await user.click(key('T'));
    await user.click(key('19'));
    await user.click(key('4'));
    await user.click(await screen.findByRole('button', { name: 'Letzten Wurf zurücknehmen' }));
    expect(await screen.findByLabelText('Spielstand')).toBeInTheDocument();
    expect(remaining()).toHaveTextContent('4');
  });
});

describe('PlayScreen Fehler', () => {
  it('meldet einen Speicherfehler, zählt den Wurf nicht und erlaubt Wiederholen', async () => {
    const { user, control } = await setup();
    control.failSave = true;
    await user.click(key('20'));
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    expect(screen.getByRole('alert')).toHaveTextContent('S20');
    expect(remaining()).toHaveTextContent('501');
    control.failSave = false;
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('481');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hält die Speicherwarnung bis zum nächsten erfolgreichen Speichern sichtbar und nicht schließbar', async () => {
    const { user, control } = await setup();
    control.failSave = true;
    await user.click(key('20'));
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    expect(screen.queryByRole('button', { name: 'Meldung schließen' })).not.toBeInTheDocument();
    await user.click(key('19'));
    expect(screen.getByRole('alert')).toHaveTextContent('S19');
    control.failSave = false;
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await user.click(key('18'));
    expect(remaining()).toHaveTextContent('483');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('andere Fehler verschwinden weiterhin bei der nächsten Eingabe', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    for (const d of '179') await user.click(key(d));
    await user.click(key('OK'));
    expect(screen.getByRole('alert')).toHaveTextContent('nicht möglich');
    expect(screen.getByRole('button', { name: 'Meldung schließen' })).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    await user.click(key('20'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt ein nicht ladbares Spiel als Fehler', async () => {
    const store = createInMemoryStore();
    const clock = () => new Date();
    const matchService = new MatchService(store.matches, seededRng(1), clock, () => 'x');
    const playerService = new PlayerService(store.players, clock, () => 'y');
    render(
      <ServicesProvider services={{ matchService, playerService }}>
        <PlayScreen matchId="fehlt" onNewGame={vi.fn()} onHome={vi.fn()} />
      </ServicesProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('nicht gefunden');
  });
});

describe('PlayScreen Ladefehler und Ausnahmen', () => {
  function renderBroken(configure: (m: MatchService, p: PlayerService) => void) {
    const store = createInMemoryStore();
    const clock = () => new Date();
    const matchService = new MatchService(store.matches, seededRng(1), clock, () => 'x');
    const playerService = new PlayerService(store.players, clock, () => 'y');
    configure(matchService, playerService);
    const onHome = vi.fn();
    render(
      <ServicesProvider services={{ matchService, playerService }}>
        <PlayScreen matchId="fehlt" onNewGame={vi.fn()} onHome={onHome} />
      </ServicesProvider>,
    );
    return { onHome, matchService, playerService };
  }

  it('behält Startseite und Erneut versuchen, auch nachdem die Meldung geschlossen wurde', async () => {
    const { onHome } = renderBroken(() => undefined);
    const user = userEvent.setup({ delay: null });
    await user.click(await screen.findByRole('button', { name: 'Meldung schließen' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Spiel wird geladen …')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Startseite' }));
    expect(onHome).toHaveBeenCalledOnce();
  });

  it('lädt bei Erneut versuchen noch einmal', async () => {
    const { matchService } = renderBroken(() => undefined);
    const spy = vi.spyOn(matchService, 'load');
    const user = userEvent.setup({ delay: null });
    await user.click(await screen.findByRole('button', { name: 'Erneut versuchen' }));
    expect(spy).toHaveBeenCalledOnce();
    expect(await screen.findByRole('alert')).toHaveTextContent('nicht gefunden');
  });

  it('zeigt beide Meldungen, wenn Spiel und Spielerliste nicht laden', async () => {
    renderBroken((_m, p) => {
      vi.spyOn(p, 'list').mockResolvedValue(
        err({ code: 'STORAGE', error: { code: 'UNKNOWN', message: 'Liste kaputt.' } }),
      );
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('nicht gefunden');
    expect(alert).toHaveTextContent('Liste kaputt.');
  });

  it('meldet unerwartete Ausnahmen und gibt die Eingabe wieder frei', async () => {
    const { user, matchService } = await setup();
    vi.spyOn(matchService, 'throwDart').mockRejectedValueOnce(new Error('boom'));
    await user.click(key('20'));
    expect(screen.getByRole('alert')).toHaveTextContent('Unerwarteter Fehler: boom');
    expect(key('20')).toBeEnabled();
    await user.click(key('Meldung schließen'));
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('481');
  });
});

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe('PlayScreen Bot', () => {
  async function humanVisit(user: ReturnType<typeof userEvent.setup>) {
    for (let i = 0; i < 3; i++) {
      await user.click(key('20'));
      await advance(0); // Speichern abwarten; während der Operation ist die Eingabe gesperrt
    }
  }

  it('spielt nach der Wartezeit automatisch und zeigt die letzte Aufnahme', async () => {
    const { user } = await setup({ withBot: true, fakeTimers: true });
    await humanVisit(user);
    expect(screen.getByText('Bot (Ø 60) wirft …')).toBeInTheDocument();
    expect(key('20')).toBeDisabled();
    await advance(700);
    expect(screen.queryByText('Bot (Ø 60) wirft …')).not.toBeInTheDocument();
    expect(screen.getByTestId('last-visit')).toHaveTextContent('Bot (Ø 60)');
    expect(key('20')).toBeEnabled();
  });

  it('meldet einen Speicherfehler beim Bot-Zug, wiederholt nicht endlos und versucht nach dem Schließen erneut', async () => {
    const { user, control, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotVisit');
    await humanVisit(user);
    control.failSave = true;
    await advance(700);
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(1);
    control.failSave = false;
    await user.click(key('Meldung schließen'));
    await advance(700);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByTestId('last-visit')).toHaveTextContent('Bot (Ø 60)');
  });

  it('wiederholt eine ausnahmeauslösende Bot-Operation nicht endlos und versucht nach dem Schließen genau einmal erneut', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotVisit').mockRejectedValue(new Error('boom'));
    await humanVisit(user);
    await advance(700);
    expect(screen.getByRole('alert')).toHaveTextContent('Unerwarteter Fehler');
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Unerwarteter Fehler');
    await user.click(key('Meldung schließen'));
    await advance(700);
    expect(spy).toHaveBeenCalledTimes(2);
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('spielt nach Bot-Speicherfehler und Undo weiter, sobald der Bot wieder dran ist', async () => {
    const { user, control, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotVisit');
    await humanVisit(user);
    control.failSave = true;
    await advance(700);
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    control.failSave = false;
    await user.click(key('Rückgängig'));
    await advance(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(key('20'));
    await advance(0);
    expect(remaining()).toHaveTextContent('441');
    await advance(700);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('last-visit')).toHaveTextContent('Bot (Ø 60)');
    expect(key('20')).toBeEnabled();
  });

  it('bricht den Bot-Zug bei Undo ab', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotVisit');
    await humanVisit(user);
    expect(key('Rückgängig')).toBeEnabled();
    await user.click(key('Rückgängig'));
    await advance(2000);
    expect(spy).not.toHaveBeenCalled();
    expect(remaining()).toHaveTextContent('461');
  });

  it('bricht den Bot-Zug beim Verlassen des Bildschirms ab', async () => {
    const { user, matchService, unmount } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotVisit');
    await humanVisit(user);
    unmount();
    await advance(2000);
    expect(spy).not.toHaveBeenCalled();
  });
});
