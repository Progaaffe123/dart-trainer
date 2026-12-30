import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackupService } from '../../app/backupService';
import { GameService } from '../../app/gameService';
import { createInMemoryStore } from '../../app/inMemoryRepositories';
import { MatchService } from '../../app/matchService';
import { PlayerService } from '../../app/playerService';
import { SettingsService } from '../../app/settingsService';
import { StatsService } from '../../app/statsService';
import type { MatchRepository, Participant } from '../../app/ports';
import { validateStoredMatch } from '../../app/validateStoredMatch';
import { dartLabel } from '../../core/dart';
import { err } from '../../core/result';
import { seededRng } from '../../core/rng';
import type { X01Config } from '../../core/x01/match';
import { ServicesProvider } from '../services';
import { COUNTDOWN_MS } from '../countdown';
import { BOT_DELAY_MS, CHECKOUT_HOLD_MS, PlayScreen } from './PlayScreen';

const CONFIG: X01Config = {
  startScore: 501,
  inMode: 'straight',
  outMode: 'double',
  legsToWinSet: 1,
  setsToWinMatch: 1,
};
const BOT: Participant = { kind: 'bot', name: 'Bot (Ø 60)', skill: { targetAverage: 60 } };

async function setup(
  options: {
    config?: X01Config;
    withBot?: boolean;
    second?: boolean;
    fakeTimers?: boolean;
    preferredDouble?: number;
    settingsLoadFails?: boolean;
  } = {},
) {
  if (options.fakeTimers === true) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // Testing Library erkennt Fake-Timer nur über ein `jest`-Objekt und blockiert sonst in `waitFor`/`user.click`.
    Object.assign(globalThis, { jest: { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) } });
  }
  const store = createInMemoryStore();
  if (options.preferredDouble !== undefined) await store.settings.save({ preferredDouble: options.preferredDouble });
  if (options.settingsLoadFails === true) {
    store.settings.load = () => Promise.resolve(err({ code: 'UNKNOWN' as const, message: 'Lesefehler.' }));
  }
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
  if (options.second === true) {
    const ben = await playerService.create('Ben');
    if (!ben.ok) throw new Error('Spieler konnte nicht angelegt werden');
    participants.push({ kind: 'human', playerId: ben.value.id });
  }
  if (options.withBot === true) participants.push(BOT);
  const started = await matchService.start(options.config ?? CONFIG, participants);
  if (!started.ok) throw new Error('Spiel konnte nicht gestartet werden');
  const onNewGame = vi.fn();
  const onHome = vi.fn();
  const view = render(
    <ServicesProvider
      services={{
        matchService,
        gameService: new GameService(store.games, seededRng(1), clock, idGen),
        playerService,
        settingsService: new SettingsService(store.settings),
        statsService: new StatsService(store.matches, store.games),
        backupService: new BackupService(store.backup, clock),
      }}
    >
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
/** Die drei Dart-Felder auf der Karte eines Teilnehmers. */
const darts = (name = 'Andy') =>
  Array.from(screen.getByLabelText(`${name} Darts`).children, (c) => c.textContent);
const sum = (name = 'Andy') => screen.getByLabelText(`${name} Summe`);
const card = (name = 'Andy') => remaining(name).closest('li');
/** Der grüne Checkout-Vorschlag auf der Karte, unter Darts und Summe. */
const suggestion = (name = 'Andy') => screen.getByLabelText(`${name} Vorschlag`);

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(globalThis, 'jest');
});

const throwT20s = async (user: ReturnType<typeof userEvent.setup>, count: number) => {
  for (let i = 0; i < count; i++) {
    await user.click(key('Triple'));
    await user.click(key('20'));
  }
};

describe('PlayScreen Dart-Eingabe', () => {
  it('zeigt Spielstand, Konfiguration und Checkout-Vorschlag', async () => {
    await setup();
    expect(remaining()).toHaveTextContent('501');
    expect(screen.getByText('501 · Double-Out · First to 1 Leg')).toBeInTheDocument();
  });

  it('Triple dann 20 reduziert den Rest um 60; danach zählt eine Zahl wieder als Single', async () => {
    const { user } = await setup();
    await user.click(key('Triple'));
    expect(key('Triple')).toHaveAttribute('aria-pressed', 'true');
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('441');
    expect(key('Triple')).toHaveAttribute('aria-pressed', 'false');
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('421');
  });

  it('Double und Triple lassen sich wieder abwählen und direkt wechseln', async () => {
    const { user } = await setup();
    await user.click(key('Double'));
    await user.click(key('Double'));
    expect(key('Double')).toHaveAttribute('aria-pressed', 'false');
    await user.click(key('Double'));
    await user.click(key('Triple'));
    expect(key('Double')).toHaveAttribute('aria-pressed', 'false');
    expect(key('Triple')).toHaveAttribute('aria-pressed', 'true');
    await user.click(key('Triple'));
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('481');
  });

  it('T25 ist nicht wählbar', async () => {
    const { user } = await setup();
    await user.click(key('Triple'));
    expect(key('25')).toBeDisabled();
    await user.click(key('Double'));
    expect(key('25')).toBeEnabled();
  });

  it('hat keine Single-Taste; die letzte Zeile ist 0, Double, Triple, Rückgängig', async () => {
    await setup();
    expect(screen.queryByRole('button', { name: 'S' })).not.toBeInTheDocument();
    const numbers = screen.getByRole('group', { name: 'Zahlen' });
    expect(within(numbers).getAllByRole('button').map((b) => b.textContent)).toEqual(
      [...Array.from({ length: 20 }, (_, i) => String(i + 1)), '25'],
    );
    const last = screen.getByRole('group', { name: 'Sondertasten' });
    expect(within(last).getAllByRole('button').map((b) => b.textContent)).toEqual(['0', 'Double', 'Triple', '↶']);
    expect(Boolean(numbers.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('0 zählt als Dart ohne Punkte und setzt Double zurück', async () => {
    const { user } = await setup();
    await user.click(key('Double'));
    await user.click(key('0'));
    expect(remaining()).toHaveTextContent('501');
    expect(darts()).toEqual(['0', '', '']);
    expect(key('Double')).toHaveAttribute('aria-pressed', 'false');
  });

  it('Undo stellt den Rest wieder her', async () => {
    const { user } = await setup();
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('Rückgängig'));
    expect(remaining()).toHaveTextContent('501');
  });

  it('zeigt den Checkout-Vorschlag für den aktiven Spieler', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('Triple'));
      await user.click(key('20'));
    }
    expect(remaining()).toHaveTextContent('121');
    expect(suggestion()).toHaveTextContent(/^T20 T15 D8$/);
    // Nur noch auf der Karte, nicht mehr als eigene Zeile oben.
    expect(screen.queryByText(/Vorschlag:/)).not.toBeInTheDocument();
    expect(card()).toContainElement(suggestion());
  });

  it('ohne möglichen Checkout bleibt die Zeile leer (kein „Kein Checkout“), aber reserviert', async () => {
    const { user } = await setup({ second: true });
    expect(suggestion()).toHaveTextContent(/^$/);
    expect(suggestion('Ben')).toHaveTextContent(/^$/);
    expect(screen.queryByText(/Kein Checkout/)).not.toBeInTheDocument();
    await user.click(key('20'));
    expect(suggestion()).toBeInTheDocument();
  });

  it('der Vorschlag steht nur auf der Karte des Spielers am Zug', async () => {
    const { user } = await setup({ second: true, config: { ...CONFIG, startScore: 301 } });
    await throwT20s(user, 3);
    // Ben ist am Zug und steht auf 301: kein Checkout; Andys Karte zeigt nichts mehr.
    expect(suggestion()).toHaveTextContent(/^$/);
    expect(suggestion('Ben')).toHaveTextContent(/^$/);
    await throwT20s(user, 3);
    expect(suggestion()).toHaveTextContent(/^T20 T15 D8$/);
    expect(suggestion('Ben')).toHaveTextContent(/^$/);
  });

  it('mit Lieblingsdoppel D16 zielt der Vorschlag auf dieses Doppel', async () => {
    const { user } = await setup({ preferredDouble: 16 });
    await throwT20s(user, 6);
    await user.click(key('Triple'));
    await user.click(key('19'));
    await user.click(key('20'));
    await user.click(key('12'));
    expect(remaining()).toHaveTextContent('52');
    expect(suggestion()).toHaveTextContent(/^S20 D16$/);
  });

  it('Einstellungen nicht ladbar: Meldung, Vorschläge ohne Lieblingsdoppel, das Spiel geht weiter', async () => {
    const { user } = await setup({ settingsLoadFails: true });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Die Einstellungen konnten nicht geladen werden: Lesefehler. Es gelten die Standardwerte.',
    );
    await throwT20s(user, 6);
    expect(remaining()).toHaveTextContent('141');
    expect(suggestion()).toHaveTextContent(/^T20 T19 D12$/);
  });
});

describe('PlayScreen Spielerkarten', () => {
  const t20Visit = async (user: ReturnType<typeof userEvent.setup>) => {
    for (let i = 0; i < 3; i++) {
      await user.click(key('Triple'));
      await user.click(key('20'));
    }
  };

  it('zeigt Legs, Darts im Leg und beide Averages; Sets nur beim Satzspiel', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    expect(card()).toHaveTextContent('Legs 0Darts 0Ø 0.0Ø bis 100 —');
    expect(card()).not.toHaveTextContent('Sets');
    await t20Visit(user);
    expect(card()).toHaveTextContent('Legs 0Darts 3Ø 180.0Ø bis 100 180.0');
  });

  it('zeigt beim Satzspiel die Sets', async () => {
    await setup({ config: { ...CONFIG, setsToWinMatch: 2 } });
    expect(card()).toHaveTextContent('Sets 0');
  });

  it('markiert den aktiven Spieler und die Bot-Namen', async () => {
    await setup({ withBot: true });
    expect(card()).toHaveAttribute('aria-current', 'true');
    expect(card('Bot (Ø 60)')).not.toHaveAttribute('aria-current');
    expect(screen.getByText('Bot (Ø 60)')).toHaveClass('card__name--bot');
    expect(screen.getByText('Andy')).not.toHaveClass('card__name--bot');
  });

  it('füllt die Dart-Felder der laufenden Aufnahme mit Summe', async () => {
    const { user } = await setup();
    expect(darts()).toEqual(['', '', '']);
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('Double'));
    await user.click(key('16'));
    expect(darts()).toEqual(['T20', 'D16', '']);
    expect(sum()).toHaveTextContent('92');
  });

  it('lässt die Aufnahme stehen, solange der andere Spieler dran ist, und zeigt Bust', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 }, second: true });
    await t20Visit(user);
    expect(darts()).toEqual(['T20', 'T20', 'T20']);
    expect(sum()).toHaveTextContent('180');
    for (let i = 0; i < 3; i++) await user.click(key('0'));
    expect(darts()).toEqual(['', '', '']);
    expect(darts('Ben')).toEqual(['0', '0', '0']);
    for (let i = 0; i < 2; i++) {
      await user.click(key('Triple'));
      await user.click(key('20'));
    }
    expect(sum()).toHaveTextContent('Bust');
    expect(card()).toHaveTextContent('121');
  });

  it('zeigt bei Summeneingabe die Summe und Striche in den Feldern', async () => {
    const { user } = await setup({ second: true });
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    for (const d of '100') await user.click(key(d));
    await user.click(key('OK'));
    expect(darts()).toEqual(['–', '–', '–']);
    expect(sum()).toHaveTextContent('100');
  });

  it('bietet Rückgängig auch bei der Summeneingabe und der Dart-Abfrage', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301 } });
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    for (const d of '180') await user.click(key(d));
    await user.click(key('OK'));
    for (const d of '60') await user.click(key(d));
    await user.click(key('OK'));
    expect(screen.getByRole('button', { name: 'Bestätigen' })).toBeInTheDocument();
    await user.click(key('Rückgängig'));
    expect(remaining()).toHaveTextContent('301');
    expect(screen.queryByRole('button', { name: 'Bestätigen' })).not.toBeInTheDocument();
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

/** Hält das Speichern an, bis `release` aufgerufen wird (langsames Gerät). */
function slowSaves(control: { gate: Promise<void> | null }) {
  let open: () => void = () => undefined;
  control.gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return async () => {
    control.gate = null;
    await act(async () => {
      open();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
}

/** Tippt ohne auf das Speichern zu warten. */
const tap = (...names: string[]) => {
  for (const name of names) fireEvent.click(key(name));
};

describe('PlayScreen schnelle Eingaben', () => {
  async function storedDarts(matchService: MatchService, matchId: string) {
    const loaded = await matchService.load(matchId);
    if (!loaded.ok) throw new Error('nicht ladbar');
    return loaded.value.match.events.map((e) => (e.type === 'dart' ? dartLabel(e.dart) : `Summe ${String(e.total)}`));
  }

  it('speichert und zeigt alle drei schnell getippten Darts in der richtigen Reihenfolge', async () => {
    const { control, matchService, matchId } = await setup();
    const release = slowSaves(control);
    tap('20', '19', '18');
    await release();
    expect(await storedDarts(matchService, matchId)).toEqual(['S20', 'S19', 'S18']);
    expect(remaining()).toHaveTextContent('444');
  });

  it('Double und Triple gehören zu dem Tipp, für den sie gesetzt wurden', async () => {
    const { control, matchService, matchId } = await setup();
    const release = slowSaves(control);
    tap('Triple', '20', '19', 'Double', '18');
    await release();
    expect(await storedDarts(matchService, matchId)).toEqual(['T20', 'S19', 'D18']);
  });

  it('reiht Rückgängig ein, statt es zu verwerfen', async () => {
    const { control, matchService, matchId } = await setup();
    const release = slowSaves(control);
    tap('20', '19', 'Rückgängig', '18');
    await release();
    expect(await storedDarts(matchService, matchId)).toEqual(['S20', 'S18']);
  });

  it('bricht bei einem Speicherfehler ab und nennt die Zahl der nicht gezählten Eingaben', async () => {
    const { control, matchService, matchId, user } = await setup();
    await user.click(key('20'));
    const release = slowSaves(control);
    control.failSave = true;
    tap('19', '18', '17');
    await release();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Nicht gespeichert: Der Dart S19 wurde nicht gezählt.');
    expect(alert).toHaveTextContent('2 weitere Eingaben wurden ebenfalls nicht gezählt.');
    expect(await storedDarts(matchService, matchId)).toEqual(['S20']);
    expect(remaining()).toHaveTextContent('481');
    control.failSave = false;
    await user.click(key('16'));
    expect(await storedDarts(matchService, matchId)).toEqual(['S20', 'S16']);
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('gibt überzählige Darts nicht dem Bot und sagt das', async () => {
    const { control, matchService, matchId, user } = await setup({
      withBot: true,
      fakeTimers: true,
    });
    const bot = vi.spyOn(matchService, 'playBotDart');
    let open: () => void = () => undefined;
    control.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    tap('20', '20', '20', '19', '18');
    await advance(BOT_DELAY_MS * 3);
    // Solange Eingaben ausstehen, wirft der Bot nicht.
    expect(bot).not.toHaveBeenCalled();
    control.gate = null;
    await act(async () => {
      open();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(await storedDarts(matchService, matchId)).toEqual(['S20', 'S20', 'S20']);
    const message = '2 Eingaben wurden nicht gezählt (S19, S18): Der Bot ist am Zug.';
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    // Die Meldung bleibt, auch wenn der Bot inzwischen erfolgreich wirft.
    await advance(BOT_DELAY_MS);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    await user.click(key('Meldung schließen'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    {
      taps: ['20', '20', '20', '20', 'Rückgängig'],
      message: 'Rückgängig hat nur die nicht gezählte Eingabe S20 zurückgenommen: Der Bot ist am Zug.',
    },
    {
      taps: ['20', '20', '20', '19', '18', 'Rückgängig'],
      message:
        '1 Eingabe wurde nicht gezählt (S19): Der Bot ist am Zug. ' +
        'Rückgängig hat nur die nicht gezählte Eingabe S18 zurückgenommen.',
    },
  ])('Rückgängig nach verworfenen Darts lässt die gezählten stehen: $taps', async ({ taps, message }) => {
    const { control, matchService, matchId } = await setup({ withBot: true, fakeTimers: true });
    let open: () => void = () => undefined;
    control.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    tap(...taps);
    control.gate = null;
    await act(async () => {
      open();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(await storedDarts(matchService, matchId)).toEqual(['S20', 'S20', 'S20']);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
  });

  it('gibt nach einem Bust eingetippte Darts nicht dem nächsten Spieler', async () => {
    const { control, matchService, matchId, user } = await setup({
      config: { ...CONFIG, startScore: 301 },
      second: true,
    });
    for (let i = 0; i < 3; i++) await user.click(key('Triple')).then(() => user.click(key('20')));
    for (let i = 0; i < 3; i++) await user.click(key('0'));
    const release = slowSaves(control);
    // Rest 121: T20, T20 -> 1 Rest = Bust bei Double-Out; der dritte Tipp gehört niemandem.
    tap('Triple', '20', 'Triple', '20', '5');
    await release();
    expect(await storedDarts(matchService, matchId)).toHaveLength(8);
    expect(screen.getByRole('alert')).toHaveTextContent(
      '1 Eingabe wurde nicht gezählt (S5): Die Aufnahme war mit Bust oder Checkout beendet.',
    );
    expect(remaining('Ben')).toHaveTextContent('301');
  });
});

describe('PlayScreen Summeneingabe während des Speicherns', () => {
  it('behält die schon getippte nächste Summe und sperrt nur OK', async () => {
    const { control, user } = await setup({ second: true });
    await user.click(screen.getByRole('switch', { name: 'Summe' }));
    const release = slowSaves(control);
    tap('6', '0', 'OK', '4', '5');
    expect(key('OK')).toBeDisabled();
    await release();
    expect(screen.getByLabelText('Eingegebene Summe')).toHaveTextContent('45');
    await user.click(key('OK'));
    await waitFor(() => {
      expect(remaining('Ben')).toHaveTextContent('456');
    });
    expect(remaining()).toHaveTextContent('441');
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
      await user.click(key('Triple'));
      await user.click(key('20'));
    }
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('Triple'));
    await user.click(key('19'));
    await user.click(key('4'));
    expect(await screen.findByText('Andy gewinnt!')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Spielwerte' });
    expect(within(table).getByRole('row', { name: /3-Dart-Ø/ })).toHaveTextContent('150.5');
    for (const label of ['3-Dart-Ø', 'First-9-Ø', 'Checkout-Quote', 'Höchste Aufnahme', 'Höchstes Finish', 'Bestes Leg (Darts)', '60–99', '100–139', '140–179', '180', 'Legs']) {
      expect(within(table).getByRole('rowheader', { name: label })).toBeInTheDocument();
    }
    expect(within(table).getByRole('row', { name: /Höchste Aufnahme/ })).toHaveTextContent('180');
    const hits = screen.getByRole('table', { name: 'Treffer je Zahl' });
    expect(within(hits).getByRole('row', { name: '20 0 0 4 4 67 %' })).toBeInTheDocument();
    expect(within(hits).getByRole('row', { name: '4 1 0 0 1 17 %' })).toBeInTheDocument();
    await user.click(key('Neues Spiel'));
    expect(onNewGame).toHaveBeenCalledOnce();
    await user.click(key('Startseite'));
    expect(onHome).toHaveBeenCalledOnce();
  });

  it('zeigt die Zeile "Ø bis 100" direkt unter dem 3-Dart-Ø', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301, outMode: 'single' } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('Triple'));
      await user.click(key('20'));
    }
    // Rest 121: S20 S1 Miss -> 100, danach T20 D20 zum Checkout (beginnt bei 100, zählt nicht)
    await user.click(key('20'));
    await user.click(key('1'));
    await user.click(key('0'));
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('Double'));
    await user.click(key('20'));
    expect(await screen.findByText('Andy gewinnt!')).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Spielwerte' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('3-Dart-Ø112.9');
    expect(rows[2]).toHaveTextContent('Ø bis 100100.5');
  });

  it('zeigt bei mehreren Legs den Ø bis 100 je Leg, gesamt und den höchsten', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301, outMode: 'single', legsToWinSet: 2 } });
    const throwAll = async (labels: string[]) => {
      for (const label of labels) {
        if (label.startsWith('T')) await user.click(key('Triple'));
        await user.click(key(label.replace('T', '')));
      }
    };
    await throwAll(['T20', 'T20', 'T20', 'T20', '20', '1', 'T20']);
    await user.click(key('Rückgängig'));
    await throwAll(['20', '20']);
    // Leg 2: 60, 180, 61
    await throwAll(['20', '20', '20', 'T20', 'T20', 'T20', 'T20', '1']);
    expect(await screen.findByText('Andy gewinnt!')).toBeInTheDocument();
    const values = within(screen.getByRole('table', { name: 'Spielwerte' }));
    expect(values.getByRole('row', { name: 'Ø bis 100 125.3' })).toBeInTheDocument();
    expect(values.getByRole('row', { name: 'Höchster Ø bis 100 (Leg) 130.5' })).toBeInTheDocument();
    const legs = within(screen.getByRole('table', { name: 'Ø bis 100 je Leg' }));
    expect(legs.getByRole('row', { name: 'Leg 1 130.5' })).toBeInTheDocument();
    expect(legs.getByRole('row', { name: 'Leg 2 120.0' })).toBeInTheDocument();
  });

  it('erlaubt, den letzten Wurf zurückzunehmen', async () => {
    const { user } = await setup({ config: { ...CONFIG, startScore: 301, outMode: 'single' } });
    for (let i = 0; i < 3; i++) {
      await user.click(key('Triple'));
      await user.click(key('20'));
    }
    await user.click(key('Triple'));
    await user.click(key('20'));
    await user.click(key('Triple'));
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
      <ServicesProvider
      services={{
        matchService,
        gameService: new GameService(store.games, seededRng(1), clock, () => 'spiel'),
        playerService,
        settingsService: new SettingsService(store.settings),
        statsService: new StatsService(store.matches, store.games),
        backupService: new BackupService(store.backup, clock),
      }}
    >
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
      <ServicesProvider
      services={{
        matchService,
        gameService: new GameService(store.games, seededRng(1), clock, () => 'spiel'),
        playerService,
        settingsService: new SettingsService(store.settings),
        statsService: new StatsService(store.matches, store.games),
        backupService: new BackupService(store.backup, clock),
      }}
    >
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
  async function botVisit() {
    for (let i = 0; i < 3; i++) await advance(BOT_DELAY_MS);
  }

  async function humanVisit(user: ReturnType<typeof userEvent.setup>) {
    for (let i = 0; i < 3; i++) {
      await user.click(key('20'));
      await advance(0); // Speichern abwarten; während der Operation ist die Eingabe gesperrt
    }
  }

  const BOT_NAME = 'Bot (Ø 60)';
  const filled = () => darts(BOT_NAME).filter((t) => t !== '').length;

  it('wirft die drei Darts nacheinander und lässt sie auf der Karte stehen', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    expect(screen.getByText('Bot (Ø 60) wirft …')).toBeInTheDocument();
    expect(key('20')).toBeDisabled();
    await advance(BOT_DELAY_MS - 1);
    expect(filled()).toBe(0);
    await advance(1);
    expect(filled()).toBe(1);
    await advance(BOT_DELAY_MS);
    expect(filled()).toBe(2);
    expect(screen.getByText('Bot (Ø 60) wirft …')).toBeInTheDocument();
    expect(key('20')).toBeDisabled();
    await advance(BOT_DELAY_MS);
    expect(filled()).toBe(3);
    expect(screen.queryByText('Bot (Ø 60) wirft …')).not.toBeInTheDocument();
    expect(key('20')).toBeEnabled();
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(3);
    // Die Aufnahme bleibt sichtbar, während Andy wirft.
    await user.click(key('20'));
    await advance(0);
    expect(filled()).toBe(3);
    expect(sum(BOT_NAME).textContent).toMatch(/^\d+$/);
  });

  it('bricht bei Undo mitten im Bot-Zug ab und nimmt die Bot-Darts mit zurück', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    await advance(BOT_DELAY_MS);
    await advance(BOT_DELAY_MS);
    expect(filled()).toBe(2);
    await user.click(key('Rückgängig'));
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(filled()).toBe(0);
    expect(remaining()).toHaveTextContent('461');
    expect(screen.queryByText('Bot (Ø 60) wirft …')).not.toBeInTheDocument();
    expect(key('20')).toBeEnabled();
  });

  it('bleibt bei einem Speicherfehler mitten im Zug stehen und macht nach dem Schließen weiter', async () => {
    const { user, control, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    await advance(BOT_DELAY_MS);
    control.failSave = true;
    await advance(BOT_DELAY_MS);
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(filled()).toBe(1);
    control.failSave = false;
    await user.click(key('Meldung schließen'));
    await advance(BOT_DELAY_MS);
    await advance(BOT_DELAY_MS);
    expect(filled()).toBe(3);
  });

  it('meldet einen Speicherfehler beim Bot-Zug, wiederholt nicht endlos und versucht nach dem Schließen erneut', async () => {
    const { user, control, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    control.failSave = true;
    await advance(BOT_DELAY_MS);
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(1);
    control.failSave = false;
    await user.click(key('Meldung schließen'));
    await botVisit();
    expect(spy).toHaveBeenCalledTimes(4);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(filled()).toBe(3);
  });

  it('wiederholt eine ausnahmeauslösende Bot-Operation nicht endlos und versucht nach dem Schließen genau einmal erneut', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart').mockRejectedValue(new Error('boom'));
    await humanVisit(user);
    await advance(BOT_DELAY_MS);
    expect(screen.getByRole('alert')).toHaveTextContent('Unerwarteter Fehler');
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Unerwarteter Fehler');
    await user.click(key('Meldung schließen'));
    await advance(BOT_DELAY_MS);
    expect(spy).toHaveBeenCalledTimes(2);
    await advance(5000);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('spielt nach Bot-Speicherfehler und Undo weiter, sobald der Bot wieder dran ist', async () => {
    const { user, control, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    control.failSave = true;
    await advance(BOT_DELAY_MS);
    expect(screen.getByRole('alert')).toHaveTextContent('Nicht gespeichert:');
    control.failSave = false;
    await user.click(key('Rückgängig'));
    await advance(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(key('20'));
    await advance(0);
    expect(remaining()).toHaveTextContent('441');
    await botVisit();
    expect(spy).toHaveBeenCalledTimes(4);
    expect(filled()).toBe(3);
    expect(key('20')).toBeEnabled();
  });

  it('bricht den Bot-Zug bei Undo ab', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    expect(key('Rückgängig')).toBeEnabled();
    await user.click(key('Rückgängig'));
    await advance(5000);
    expect(spy).not.toHaveBeenCalled();
    expect(remaining()).toHaveTextContent('461');
  });

  it('bricht den Bot-Zug beim Verlassen des Bildschirms ab', async () => {
    const { user, matchService, unmount } = await setup({ withBot: true, fakeTimers: true });
    const spy = vi.spyOn(matchService, 'playBotDart');
    await humanVisit(user);
    unmount();
    await advance(5000);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('PlayScreen Bot-Checkout', () => {
  const BOT_NAME = 'Bot (Ø 60)';
  const BOARD: X01Config = { ...CONFIG, startScore: 301, outMode: 'single' };

  /** Andy wirft nur Nullen, bis der Bot ein Leg gewinnt. */
  async function playUntilBotWins(config: X01Config) {
    const ctx = await setup({ config, withBot: true, fakeTimers: true });
    const spy = vi.spyOn(ctx.matchService, 'playBotDart');
    const checkedOut = () => screen.queryByText(`${BOT_NAME} hat ausgecheckt!`) !== null;
    for (let i = 0; i < 300 && !checkedOut(); i++) {
      if (key('0').hasAttribute('disabled')) {
        await advance(BOT_DELAY_MS);
      } else {
        await ctx.user.click(key('0'));
        await advance(0);
      }
    }
    expect(checkedOut()).toBe(true);
    return { ...ctx, spy };
  }

  it('während der Pause nach dem Bot-Checkout lässt sich nicht abbrechen', async () => {
    await playUntilBotWins({ ...BOARD, legsToWinSet: 3 });
    expect(screen.getByRole('button', { name: 'Spiel abbrechen' })).toBeDisabled();
    await advance(CHECKOUT_HOLD_MS);
    expect(screen.getByRole('button', { name: 'Spiel abbrechen' })).toBeEnabled();
  });

  it('lässt die Gewinner-Aufnahme stehen, bevor die Zusammenfassung erscheint', async () => {
    await playUntilBotWins(BOARD);
    expect(remaining(BOT_NAME)).toHaveTextContent(/^0$/);
    expect(darts(BOT_NAME)[0]).not.toBe('');
    expect(key('20')).toBeDisabled();
    await advance(CHECKOUT_HOLD_MS - 1);
    expect(screen.queryByText(`${BOT_NAME} gewinnt!`)).not.toBeInTheDocument();
    expect(darts(BOT_NAME)[0]).not.toBe('');
    await advance(1);
    expect(screen.getByText(`${BOT_NAME} gewinnt!`)).toBeInTheDocument();
  });

  it('beginnt das nächste Leg erst danach; der Bot wirft während der Pause nicht', async () => {
    const { spy } = await playUntilBotWins({ ...BOARD, legsToWinSet: 3 });
    const calls = spy.mock.calls.length;
    const winningDarts = darts(BOT_NAME);
    await advance(CHECKOUT_HOLD_MS - 1);
    expect(darts(BOT_NAME)).toEqual(winningDarts);
    expect(remaining(BOT_NAME)).toHaveTextContent(/^0$/);
    expect(spy).toHaveBeenCalledTimes(calls);
    await advance(1);
    expect(remaining(BOT_NAME)).toHaveTextContent('301');
    expect(screen.queryByText(`${BOT_NAME} hat ausgecheckt!`)).not.toBeInTheDocument();
  });

  it('Rückgängig während der Pause nimmt den Checkout zurück', async () => {
    const { user } = await playUntilBotWins(BOARD);
    await user.click(key('Rückgängig'));
    await advance(5000);
    expect(screen.queryByText(`${BOT_NAME} gewinnt!`)).not.toBeInTheDocument();
    expect(screen.queryByText(`${BOT_NAME} hat ausgecheckt!`)).not.toBeInTheDocument();
    expect(remaining(BOT_NAME)).not.toHaveTextContent(/^0$/);
    expect(key('0')).toBeEnabled();
  });
});

describe('PlayScreen Spielstand aus der früheren Version', () => {
  const OLD_NAME = 'Bot (Ø 65)';

  /** Gespeichert von der Version mit Regler: Bot mit Ø 65, ganze Bot-Aufnahme auf einmal. */
  async function storedByOldVersion() {
    const store = createInMemoryStore();
    const clock = () => new Date('2026-12-21T10:00:00.000Z');
    await store.players.save({ id: 'a', name: 'Andy', createdAt: clock().toISOString() });
    const hit = { type: 'dart', dart: { kind: 'hit', number: 20, multiplier: 1 } };
    const record: unknown = {
      schemaVersion: 1,
      id: 'alt',
      createdAt: clock().toISOString(),
      updatedAt: clock().toISOString(),
      finishedAt: null,
      participants: [
        { kind: 'human', playerId: 'a' },
        { kind: 'bot', name: OLD_NAME, skill: { targetAverage: 65 } },
      ],
      match: { config: CONFIG, playerCount: 2, events: Array.from({ length: 9 }, () => hit) },
      eventOrigins: ['human', 'human', 'human', 'bot', 'bot', 'bot', 'human', 'human', 'human'],
    };
    const loaded = validateStoredMatch(record);
    if (!loaded.ok) throw new Error(loaded.error.message);
    await store.matches.save(loaded.value);
    return { store, clock };
  }

  it('lädt mitten im Spiel und der Bot wirft Dart für Dart weiter', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { store, clock } = await storedByOldVersion();
    const services = {
      matchService: new MatchService(store.matches, seededRng(1), clock, () => 'x'),
      gameService: new GameService(store.games, seededRng(1), clock, () => 'z'),
      playerService: new PlayerService(store.players, clock, () => 'y'),
      settingsService: new SettingsService(store.settings),
      statsService: new StatsService(store.matches, store.games),
      backupService: new BackupService(store.backup, clock),
    };
    render(
      <ServicesProvider services={services}>
        <PlayScreen matchId="alt" onNewGame={vi.fn()} onHome={vi.fn()} />
      </ServicesProvider>,
    );
    await advance(0);
    const filled = () => darts(OLD_NAME).filter((t) => t !== '').length;
    expect(remaining()).toHaveTextContent('381');
    expect(remaining(OLD_NAME)).toHaveTextContent('441');
    expect(screen.getByText(`${OLD_NAME} wirft …`)).toBeInTheDocument();
    expect(filled()).toBe(0);
    for (const count of [1, 2, 3]) {
      await advance(BOT_DELAY_MS);
      expect(filled()).toBe(count);
    }
    expect(screen.queryByText(`${OLD_NAME} wirft …`)).not.toBeInTheDocument();
    const saved = await store.matches.get('alt');
    expect(saved.ok && saved.value.eventOrigins.slice(9)).toEqual(['bot', 'bot', 'bot']);
  });
});

describe('PlayScreen Spiel abbrechen', () => {
  const dialog = () => screen.getByRole('dialog', { name: 'Spiel abbrechen?' });

  it('fragt in der App nach; Weiterspielen schließt die Frage und ändert nichts', async () => {
    const { user, matchService, matchId, onHome } = await setup();
    await user.click(key('20'));
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    expect(dialog()).toHaveTextContent('Das Spiel wird nicht gewertet.');
    expect(within(dialog()).getByRole('button', { name: 'Weiterspielen' })).toHaveFocus();
    // Solange die Frage offen ist, zählt kein Tipp auf die Tastatur.
    expect(key('20')).toBeDisabled();
    await user.click(within(dialog()).getByRole('button', { name: 'Weiterspielen' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onHome).not.toHaveBeenCalled();
    const loaded = await matchService.load(matchId);
    expect(loaded.ok && loaded.value.abortedAt).toBeNull();
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('461');
  });

  it('Escape schließt die Frage wie Weiterspielen', async () => {
    const { user } = await setup();
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Spiel beenden speichert den Abbruch samt aller Darts und geht zur Startseite', async () => {
    const { user, matchService, matchId, onHome } = await setup();
    await user.click(key('20'));
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Spiel beenden' }));
    await waitFor(() => {
      expect(onHome).toHaveBeenCalledOnce();
    });
    const loaded = await matchService.load(matchId);
    expect(loaded.ok && loaded.value.abortedAt).not.toBeNull();
    expect(loaded.ok && loaded.value.match.events).toHaveLength(1);
    expect(await matchService.resume()).toEqual({ ok: true, value: { match: null, skipped: [] } });
  });

  it('wartende Eingaben werden vor dem Abbruch gespeichert', async () => {
    const { user, control, matchService, matchId, onHome } = await setup();
    const release = slowSaves(control);
    await user.click(key('20'));
    await user.click(key('19'));
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Spiel beenden' }));
    expect(onHome).not.toHaveBeenCalled();
    await release();
    await waitFor(() => {
      expect(onHome).toHaveBeenCalledOnce();
    });
    const loaded = await matchService.load(matchId);
    expect(loaded.ok && loaded.value.match.events).toHaveLength(2);
    expect(loaded.ok && loaded.value.abortedAt).not.toBeNull();
  });

  it('solange der Abbruch wartet, ist die Tastatur gesperrt', async () => {
    const { user, control, onHome } = await setup();
    const release = slowSaves(control);
    await user.click(key('20'));
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Spiel beenden' }));
    expect(key('20')).toBeDisabled();
    expect(key('Rückgängig')).toBeDisabled();
    await release();
    await waitFor(() => {
      expect(onHome).toHaveBeenCalledOnce();
    });
  });

  it('scheitert eine wartende Eingabe davor, wird klar gemeldet, dass nicht abgebrochen wurde', async () => {
    const { user, control, matchService, matchId, onHome } = await setup();
    const release = slowSaves(control);
    await user.click(key('20'));
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Spiel beenden' }));
    control.failSave = true;
    await release();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nicht gespeichert: Der Dart S20 wurde nicht gezählt.');
    expect(alert).toHaveTextContent('Das Spiel wurde nicht abgebrochen, bitte erneut versuchen.');
    expect(onHome).not.toHaveBeenCalled();
    const loaded = await matchService.load(matchId);
    expect(loaded.ok && loaded.value.abortedAt).toBeNull();
    control.failSave = false;
    expect(screen.getByRole('button', { name: 'Spiel abbrechen' })).toBeEnabled();
    expect(key('20')).toBeEnabled();
  });

  it('Speicherfehler: verständliche Meldung, das Spiel läuft weiter', async () => {
    const { user, control, matchService, matchId, onHome } = await setup();
    control.failSave = true;
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Spiel beenden' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Das Spiel wurde nicht abgebrochen: Speichern oder Laden ist fehlgeschlagen: Speicher voll.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onHome).not.toHaveBeenCalled();
    const loaded = await matchService.load(matchId);
    expect(loaded.ok && loaded.value.abortedAt).toBeNull();
    control.failSave = false;
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent('481');
  });

  it('der Bot wirft nicht weiter, solange die Frage offen ist', async () => {
    const { user, matchService } = await setup({ withBot: true, fakeTimers: true });
    for (let i = 0; i < 3; i++) {
      await user.click(key('20'));
      await advance(0);
    }
    const spy = vi.spyOn(matchService, 'playBotDart');
    await user.click(screen.getByRole('button', { name: 'Spiel abbrechen' }));
    await advance(BOT_DELAY_MS * 3);
    expect(spy).not.toHaveBeenCalled();
    await user.click(within(dialog()).getByRole('button', { name: 'Weiterspielen' }));
    await advance(BOT_DELAY_MS);
    expect(spy).toHaveBeenCalledOnce();
  });
});

describe('PlayScreen Rest zählt herunter', () => {
  /** Die sichtbaren Ziffern; Screenreader und Tests lesen den echten Wert über „… Rest“. */
  const visible = (name = 'Andy') => remaining(name).parentElement?.querySelector('[aria-hidden="true"]');

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('zeigt sofort den echten Rest zum Vorlesen, die Ziffern zählen sichtbar herunter', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    const { user } = await setup();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    await user.click(key('Triple'));
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent(/^441$/);
    expect(visible()).toHaveTextContent(/^501$/);
    // Gespeichert wurde nach dem Klick: React startet die Animation im nächsten Effekt-Durchlauf.
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(COUNTDOWN_MS / 4);
    });
    const between = Number(visible()?.textContent);
    expect(between).toBeLessThan(501);
    expect(between).toBeGreaterThan(441);
    act(() => {
      vi.advanceTimersByTime(COUNTDOWN_MS);
    });
    expect(visible()).toHaveTextContent(/^441$/);
  });

  it('Rückgängig springt sofort zurück', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    const { user } = await setup();
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    await user.click(key('20'));
    act(() => {
      vi.advanceTimersByTime(COUNTDOWN_MS * 2);
    });
    await user.click(key('Rückgängig'));
    expect(remaining()).toHaveTextContent(/^501$/);
    expect(visible()).toHaveTextContent(/^501$/);
  });

  it('ohne Animation (reduzierte Bewegung) stehen sichtbarer und echter Rest sofort gleich', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }));
    const { user } = await setup();
    await user.click(key('20'));
    expect(remaining()).toHaveTextContent(/^481$/);
    expect(visible()).toHaveTextContent(/^481$/);
  });
});
