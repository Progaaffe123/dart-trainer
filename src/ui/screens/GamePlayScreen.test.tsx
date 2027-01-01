import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameService } from '../../app/gameService';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import type { Participant } from '../../app/ports';
import { MISS } from '../../core/dart';
import { DOUBLES_IN_ORDER } from '../../core/games/doubles';
import type { GameConfig } from '../../core/games/game';
import { err } from '../../core/result';
import { seededRng } from '../../core/rng';
import { renderWithServices } from '../testUtils';
import { BOT_DELAY_MS } from '../usePlayQueue';
import { GamePlayScreen } from './GamePlayScreen';

const ANDY: Participant = { kind: 'human', playerId: 'andy' };
const BEA: Participant = { kind: 'human', playerId: 'bea' };
const BOT: Participant = { kind: 'bot', name: 'Bot (Schwer)', skill: { targetAverage: 55 } };
const CLOCK: GameConfig = { type: 'aroundTheClock', field: 'any' };
const DOUBLES: GameConfig = { type: 'doubles', order: 'sequence', dartsPerDouble: 3, sequence: DOUBLES_IN_ORDER };
const CHECK_IN: GameConfig = { type: 'checkIn', target: 16, attempts: 10 };
const SCORING: GameConfig = { type: 'scoring', target: 20, visits: 5 };
const BOBS27: GameConfig = { type: 'bobs27' };
const LADDER: GameConfig = { type: 'ladder', rounds: 5 };
const CRICKET: GameConfig = { type: 'cricket' };

interface Options {
  fakeTimers?: boolean;
  /** Vor dem Anzeigen geworfene Darts (Fehlwürfe). */
  misses?: number;
  recordFails?: boolean;
  preferredDouble?: number;
  settingsFail?: boolean;
  /** Vorher beendete Punkte-Trainings mit so vielen Punkten durch 15 gleiche Singles. */
  earlier?: number[];
}

async function setup(config: GameConfig, participants: Participant[] = [ANDY], options: Options = {}) {
  if (options.fakeTimers === true) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // Testing Library erkennt Fake-Timer nur über ein `jest`-Objekt.
    Object.assign(globalThis, { jest: { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) } });
  }
  const store = createInMemoryStore();
  await store.players.save({ id: 'andy', name: 'Andy', createdAt: '1' });
  await store.players.save({ id: 'bea', name: 'Bea', createdAt: '2' });
  let n = 0;
  const prepare = new GameService(store.games, seededRng(1), () => new Date(0), () => `g${String((n += 1))}`);
  for (const number of options.earlier ?? []) {
    const done = await prepare.start(SCORING, [ANDY]);
    if (!done.ok) throw new Error('Testaufbau');
    for (let i = 0; i < 15; i += 1) await prepare.throwDart(done.value.id, { kind: 'hit', number, multiplier: 1 });
  }
  const started = await prepare.start(config, participants);
  if (!started.ok) throw new Error('Testaufbau');
  const gameId = started.value.id;
  for (let i = 0; i < (options.misses ?? 0); i += 1) await prepare.throwDart(gameId, MISS);

  if (options.preferredDouble !== undefined) await store.settings.save({ preferredDouble: options.preferredDouble });
  if (options.settingsFail === true) {
    store.settings.load = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
  }
  if (options.recordFails === true) {
    store.games.listFinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
  }
  const control = { failSave: false };
  const realSave = store.games.save.bind(store.games);
  store.games.save = (g) =>
    control.failSave ? Promise.resolve(err({ code: 'QUOTA_EXCEEDED', message: 'Speicher voll.' })) : realSave(g);
  const handlers = { onAgain: vi.fn(), onNew: vi.fn(), onHome: vi.fn() };
  const view = renderWithServices(<GamePlayScreen gameId={gameId} {...handlers} />, store);
  const user = userEvent.setup({
    delay: null,
    ...(options.fakeTimers === true ? { advanceTimers: (ms: number) => vi.advanceTimersByTime(ms) } : {}),
  });
  await screen.findByRole('button', { name: 'Rückgängig' });
  return { ...view, ...handlers, user, control, gameId };
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(globalThis, 'jest');
});

const key = (name: string) => screen.getByRole('button', { name });
/** Ein Wert samt Beschriftung, wie ihn auch ein Screenreader vorliest („Ziel: 2“). */
const value = (label: string) => screen.getByLabelText(new RegExp(`^${label}: `));
const darts = (name = 'Andy') => Array.from(screen.getByLabelText(`${name} Darts`).children, (c) => c.textContent);

describe('Around the Clock spielen', () => {
  it('Getroffen rückt weiter, Daneben nicht, Rückgängig nimmt zurück', async () => {
    const { user } = await setup(CLOCK);
    expect(screen.getByText('Around the Clock · Jedes Feld zählt')).toBeInTheDocument();
    expect(value('Ziel')).toHaveTextContent('1');
    await user.click(key('Getroffen'));
    await waitFor(() => { expect(value('Ziel')).toHaveTextContent('2'); });
    await user.click(key('Daneben'));
    await waitFor(() => { expect(darts()).toEqual(['✓', '✗', '']); });
    expect(value('Ziel')).toHaveTextContent('2');
    expect(value('Trefferquote')).toHaveTextContent('50 %');
    await user.click(key('Rückgängig'));
    await waitFor(() => { expect(darts()).toEqual(['✓', '', '']); });
  });

  it('schnelles Tippen ohne Warten: jeder Treffer zählt für die nächste Zahl', async () => {
    await setup(CLOCK);
    act(() => {
      for (let i = 0; i < 5; i += 1) key('Getroffen').click();
    });
    await waitFor(() => { expect(value('Ziel')).toHaveTextContent('6'); });
  });

  it('nach der 20 kommt das Ergebnis; „Nochmal“ startet dieselbe Übung neu', async () => {
    const { user, onAgain, onNew, onHome, gameService } = await setup(CLOCK);
    act(() => {
      for (let i = 0; i < 20; i += 1) key('Getroffen').click();
    });
    expect(await screen.findByRole('heading', { name: 'Geschafft!' })).toBeInTheDocument();
    expect(screen.getByText('20 Darts')).toBeInTheDocument();
    expect(await screen.findByText('Dein erstes Ergebnis. Das ist jetzt dein Rekord.')).toBeInTheDocument();
    await user.click(key('Anderes Training'));
    expect(onNew).toHaveBeenCalledExactlyOnceWith(CLOCK, 'andy');
    await user.click(key('Startseite'));
    expect(onHome).toHaveBeenCalledOnce();
    await user.click(key('Nochmal'));
    await waitFor(() => { expect(onAgain).toHaveBeenCalledWith('id-1'); });
    const next = await gameService.load('id-1');
    expect(next.ok && next.value.game).toEqual({ config: CLOCK, playerCount: 1, darts: [] });
  });
});

describe('Doppel-Training spielen', () => {
  it('wechselt nach drei Darts das Doppel, auch bei schnellem Tippen; Rückgängig geht zurück', async () => {
    const { user } = await setup(DOUBLES);
    expect(value('Ziel')).toHaveTextContent('D1');
    act(() => {
      for (const name of ['Getroffen', 'Daneben', 'Getroffen', 'Getroffen']) key(name).click();
    });
    await waitFor(() => { expect(value('Treffer')).toHaveTextContent('3'); });
    expect(value('Ziel')).toHaveTextContent('D2');
    expect(darts()).toEqual(['✓', '', '']);
    await user.click(key('Rückgängig'));
    await user.click(key('Rückgängig'));
    await waitFor(() => { expect(value('Ziel')).toHaveTextContent('D1'); });
    expect(darts()).toEqual(['✓', '✗', '']);
  });

  it('zeigt am Ende die getroffenen Felder auf der Dartscheibe und als Tabelle', async () => {
    const { user } = await setup(CHECK_IN, [ANDY], { misses: 27 });
    await user.click(screen.getByRole('button', { name: 'Getroffen' }));
    expect(await screen.findByRole('img', { name: /^Dartscheibe/ })).toBeInTheDocument();
    const hits = screen.getByRole('table', { name: 'Treffer je Zahl' });
    expect(within(hits).getByRole('row', { name: '16 0 1 0 1 4 %' })).toBeInTheDocument();
    expect(within(hits).getByRole('row', { name: /^Daneben.*27 96 %$/ })).toBeInTheDocument();
  });

  it('zeigt am Ende die Treffer je Doppel', async () => {
    const { user } = await setup(DOUBLES, [ANDY], { misses: 62 });
    await user.click(key('Getroffen'));
    const summary = within(await screen.findByRole('region', { name: 'Treffer je Doppel' }));
    expect(screen.getByText('1 Treffer')).toBeInTheDocument();
    expect(summary.getByLabelText('Bull: 1/3')).toBeInTheDocument();
    expect(summary.getByLabelText('D20: 0/3')).toBeInTheDocument();
  });
});

describe('Check-in-Training spielen', () => {
  it('ein Treffer beendet den Versuch, das Ergebnis zählt die Check-ins', async () => {
    const { user } = await setup(CHECK_IN);
    expect(value('Ziel')).toHaveTextContent('D16');
    await user.click(key('Daneben'));
    await user.click(key('Getroffen'));
    await waitFor(() => { expect(value('Versuch')).toHaveTextContent('2/10'); });
    expect(darts()).toEqual(['✗', '✓', '']);
    act(() => {
      for (let i = 0; i < 9; i += 1) key('Getroffen').click();
    });
    expect(await screen.findByText('10 Check-ins')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Treffer je Doppel' })).not.toBeInTheDocument();
  });
});

describe("Bob's 27 spielen", () => {
  it('Treffer bringen Punkte, drei Fehlwürfe kosten welche; Rückgängig holt sie zurück', async () => {
    const { user } = await setup(BOBS27);
    expect(value('Punkte')).toHaveTextContent('27');
    act(() => {
      for (const name of ['Getroffen', 'Daneben', 'Daneben', 'Daneben', 'Daneben', 'Daneben']) key(name).click();
    });
    await waitFor(() => { expect(value('Ziel')).toHaveTextContent('D3'); });
    expect(value('Punkte')).toHaveTextContent('25');
    await user.click(key('Rückgängig'));
    await waitFor(() => { expect(value('Punkte')).toHaveTextContent('29'); });
    expect(value('Ziel')).toHaveTextContent('D2');
  });

  it('wer unter null fällt, sieht wo, dazu Treffer je Doppel und Dartscheibe', async () => {
    const { user } = await setup(BOBS27, [ANDY], { misses: 14 });
    await user.click(key('Daneben'));
    expect(await screen.findByRole('heading', { name: 'Ausgeschieden bei D5' })).toBeInTheDocument();
    expect(screen.queryByText('Geschafft!')).not.toBeInTheDocument();
    expect(screen.getByText('0 Punkte')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Treffer je Doppel' })).getByLabelText('D5: 0/3')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Dartscheibe/ })).toBeInTheDocument();
  });
});

describe('121er-Leiter spielen', () => {
  const throwDarts = async (user: Awaited<ReturnType<typeof setup>>['user'], labels: string[]) => {
    for (const label of labels) {
      if (label.startsWith('T')) await user.click(key('Triple'));
      if (label.startsWith('D')) await user.click(key('Double'));
      await user.click(key(label.replace(/^[STD]/, '')));
    }
  };

  it('gecheckt geht es mit 122 weiter; die getroffenen Felder zählen für die Dartscheibe', async () => {
    const { user } = await setup(LADDER, [ANDY], { misses: 36 });
    expect(value('Rest')).toHaveTextContent('121');
    expect(value('Versuch')).toHaveTextContent('5/5');
    await throwDarts(user, ['T20', 'T11']);
    await waitFor(() => { expect(value('Rest')).toHaveTextContent('28'); });
    expect(screen.getByLabelText('Vorschlag')).toHaveTextContent('D14');
    await throwDarts(user, ['D14']);
    expect(await screen.findByText('121er-Finish')).toBeInTheDocument();
    const hits = within(screen.getByRole('table', { name: 'Treffer je Zahl' }));
    expect(hits.getByRole('row', { name: /^20 0 0 1 1/ })).toBeInTheDocument();
    expect(screen.queryByText(/heißt „Daneben“ nur/)).not.toBeInTheDocument();
  });

  it('zeigt einen Bust an und meldet zu schnell getippte Darts danach', async () => {
    const { user } = await setup(LADDER);
    await throwDarts(user, ['T20', 'S1', 'S20']);
    await waitFor(() => { expect(value('Rest')).toHaveTextContent('40'); });
    await user.click(key('Triple'));
    act(() => {
      key('20').click();
      key('20').click();
    });
    expect(await screen.findByText('Bust')).toBeInTheDocument();
    expect(screen.getByText(/1 Eingabe wurde nicht gezählt \(T20\): Die Aufnahme war mit Bust/)).toBeInTheDocument();
    expect(value('Rest')).toHaveTextContent('40');
    expect(value('Aufnahme')).toHaveTextContent('3/3');
    await user.click(key('0'));
    await waitFor(() => { expect(screen.queryByText('Bust')).not.toBeInTheDocument(); });
  });

  it('nutzt für den Vorschlag das Lieblingsdoppel aus den Einstellungen', async () => {
    const { user } = await setup(LADDER, [ANDY], { preferredDouble: 16 });
    await throwDarts(user, ['T20', 'S9', '0']);
    await waitFor(() => { expect(screen.getByLabelText('Vorschlag')).toHaveTextContent('S20 D16'); });
  });

  it('meldet nicht ladbare Einstellungen und spielt mit den Standardwerten weiter', async () => {
    const { user } = await setup(LADDER, [ANDY], { settingsFail: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Die Einstellungen konnten nicht geladen werden: Lesefehler.');
    await user.click(key('Meldung schließen'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(key('20')).toBeEnabled();
  });

  it('andere Übungen brauchen die Einstellungen nicht und melden nichts', async () => {
    await setup(BOBS27, [ANDY], { settingsFail: true });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Punkte-Training spielen', () => {
  it('zählt Punkte über die Zahlentastatur und zeigt den Rekord', async () => {
    const { user } = await setup(SCORING, [ANDY], { earlier: [10] });
    expect(await screen.findByLabelText('Rekord: 150')).toHaveTextContent('150');
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('5'));
    await waitFor(() => { expect(value('Punkte')).toHaveTextContent('65'); });
    expect(darts()).toEqual(['T20', 'S5', '']);
  });

  it.each<[string, number[], string]>([
    ['besser', [1], 'Neuer Rekord! Bisher waren es 15 Punkte.'],
    ['erstes Ergebnis', [], 'Dein erstes Ergebnis. Das ist jetzt dein Rekord.'],
    ['schlechter', [10], 'Dein Rekord bleibt bei 150 Punkten.'],
  ])('ordnet das Ergebnis ein: %s', async (_, earlier, text) => {
    const { user } = await setup(SCORING, [ANDY], { earlier, misses: 14 });
    await user.click(key('20'));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByText('20 Punkte')).toBeInTheDocument();
  });

  it('der letzte Wurf lässt sich nach dem Ende zurücknehmen', async () => {
    const { user } = await setup(SCORING, [ANDY], { misses: 14 });
    await user.click(key('20'));
    await user.click(await screen.findByRole('button', { name: 'Letzten Wurf zurücknehmen' }));
    expect(await screen.findByLabelText('Punkte: 0')).toHaveTextContent('0');
  });

  it('ein nicht ladbarer Rekord wird im Ergebnis gemeldet, nicht verschluckt', async () => {
    const { user, store } = await setup(SCORING, [ANDY], { misses: 14 });
    store.games.listFinished = () => Promise.resolve(err({ code: 'UNKNOWN', message: 'Lesefehler.' }));
    await user.click(key('20'));
    expect(await screen.findByText(/Der Rekord konnte nicht geladen werden: .*Lesefehler\./)).toBeInTheDocument();
  });

  it('ein nicht ladbarer Rekord ist schon während des Trainings zu sehen', async () => {
    await setup(SCORING, [ANDY], { recordFails: true });
    expect(await screen.findByLabelText('Rekord: nicht geladen')).toBeInTheDocument();
  });

  it('scheitert das Speichern des Abbruchs, geht das Training weiter und die Meldung sagt es', async () => {
    const { user, control, onHome } = await setup(SCORING);
    control.failSave = true;
    await user.click(key('Training abbrechen'));
    await user.click(key('Training beenden'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Das Spiel wurde nicht abgebrochen: ');
    expect(onHome).not.toHaveBeenCalled();
    expect(key('20')).toBeEnabled();
  });

  it('ein Speicherfehler zählt den Dart nicht und bleibt sichtbar, bis wieder gespeichert wurde', async () => {
    const { user, control } = await setup(SCORING);
    control.failSave = true;
    await user.click(key('20'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nicht gespeichert: Der Dart S20 wurde nicht gezählt.');
    expect(value('Punkte')).toHaveTextContent('0');
    control.failSave = false;
    await user.click(key('20'));
    await waitFor(() => { expect(value('Punkte')).toHaveTextContent('20'); });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Abbrechen fragt nach und geht dann zur Startseite', async () => {
    const { user, onHome, gameService, gameId } = await setup(SCORING);
    await user.click(key('Training abbrechen'));
    const dialog = screen.getByRole('dialog', { name: 'Training abbrechen?' });
    expect(key('20')).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Weiterspielen' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(key('Training abbrechen'));
    await user.click(key('Training beenden'));
    await waitFor(() => { expect(onHome).toHaveBeenCalledOnce(); });
    const game = await gameService.load(gameId);
    expect(game.ok && game.value.abortedAt).not.toBeNull();
  });
});

describe('Cricket spielen', () => {
  const marks = (name: string, number: string, n: number) =>
    screen.findByLabelText(`${name} ${number}: ${String(n)} von 3 Treffern`);

  it('zeigt Treffer als Zeichen und Punkte; nur Cricket-Zahlen sind auf der Tastatur', async () => {
    const { user } = await setup(CRICKET, [ANDY, BEA]);
    const pad = within(screen.getByRole('group', { name: 'Zahlen' })).getAllByRole('button');
    expect(pad.map((b) => b.textContent)).toEqual(['20', '19', '18', '17', '16', '15', '25']);
    expect(await marks('Andy', '20', 0)).toBeInTheDocument();
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('20'));
    await user.click(key('19'));
    expect(await marks('Andy', '20', 3)).toBeInTheDocument();
    expect(await marks('Andy', '19', 1)).toBeInTheDocument();
    expect(value('Andy Punkte')).toHaveTextContent('20');
    expect(screen.getByRole('columnheader', { name: /Andy Punkte: 20/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Bea/ })).toHaveAttribute('aria-current', 'true');
    await user.click(key('Double'));
    await user.click(key('18'));
    expect(await marks('Bea', '18', 2)).toBeInTheDocument();
    expect(darts('Bea')).toEqual(['D18', '', '']);
  });

  it('der Bot wirft nach einer Pause selbst; die Tastatur ist solange gesperrt', async () => {
    const { user, gameService, gameId } = await setup(CRICKET, [ANDY, BOT], { fakeTimers: true });
    for (let i = 0; i < 3; i += 1) await user.click(key('0'));
    expect(await screen.findByText('Bot (Schwer) wirft …')).toBeInTheDocument();
    expect(key('20')).toBeDisabled();
    for (let i = 0; i < 3; i += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(BOT_DELAY_MS); });
    }
    const game = await gameService.load(gameId);
    expect(game.ok && game.value.eventOrigins).toEqual(['human', 'human', 'human', 'bot', 'bot', 'bot']);
    expect(key('20')).toBeEnabled();
  });

  it('nach einem Speicherfehler wartet der Bot, bis die Meldung geschlossen wird', async () => {
    const { user, control, gameService, gameId } = await setup(CRICKET, [ANDY, BOT], { fakeTimers: true });
    for (let i = 0; i < 3; i += 1) await user.click(key('0'));
    await screen.findByText('Bot (Schwer) wirft …');
    const wait = () => act(async () => { await vi.advanceTimersByTimeAsync(BOT_DELAY_MS); });
    control.failSave = true;
    await wait();
    expect(screen.getByRole('alert')).toHaveTextContent('Mit ✕ wird der Bot-Wurf erneut versucht.');
    control.failSave = false;
    await wait();
    const stalled = await gameService.load(gameId);
    expect(stalled.ok && stalled.value.game.darts).toHaveLength(3);
    await user.click(key('Meldung schließen'));
    await wait();
    const thrown = await gameService.load(gameId);
    expect(thrown.ok && thrown.value.game.darts).toHaveLength(4);
  });

  it('zeigt am Ende den Gewinner und die Werte aller Spieler', async () => {
    const { user, onNew } = await setup(CRICKET, [ANDY, BEA]);
    const visit = async (numbers: string[]) => {
      for (const n of numbers) {
        if (n !== '0' && n !== '25') await user.click(key('Triple'));
        await user.click(key(n));
      }
    };
    await visit(['20', '19', '18', '0', '0', '0', '17', '16', '15', '0', '0', '0', '25', '25', '25']);
    expect(await screen.findByRole('heading', { name: 'Andy gewinnt!' })).toBeInTheDocument();
    const values = within(screen.getByRole('table', { name: 'Spielwerte' }));
    const rows = values.getAllByRole('row').map((r) => Array.from(r.children, (c) => c.textContent));
    expect(rows).toEqual([
      ['Statistik', 'Andy', 'Bea'],
      ['Punkte', '0', '0'],
      ['Zahlen zu', '7/7', '0/7'],
      ['Treffer pro Aufnahme', '7.0', '0.0'],
      ['Darts', '9', '6'],
    ]);
    const hits = () => within(screen.getByRole('table', { name: 'Treffer je Zahl' }));
    expect(hits().getByRole('row', { name: 'Bull 3 0 – 3 33 %' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Bea' }));
    expect(hits().getByRole('row', { name: /^Daneben.*6 100 %$/ })).toBeInTheDocument();
    await user.click(key('Neues Cricket-Spiel'));
    expect(onNew).toHaveBeenCalledExactlyOnceWith(CRICKET, 'andy');
  });
});

describe('GamePlayScreen laden', () => {
  it('unbekanntes Spiel: Meldung, erneut versuchen und Startseite', async () => {
    const store = createInMemoryStore();
    const onHome = vi.fn();
    renderWithServices(<GamePlayScreen gameId="weg" onAgain={vi.fn()} onNew={vi.fn()} onHome={onHome} />, store);
    expect(await screen.findByRole('alert')).toHaveTextContent('weg');
    const user = userEvent.setup();
    await user.click(key('Erneut versuchen'));
    expect(await screen.findByRole('alert')).toHaveTextContent('weg');
    await user.click(key('Startseite'));
    expect(onHome).toHaveBeenCalledOnce();
  });
});
