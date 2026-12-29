import { expect, test, type Page } from '@playwright/test';

interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Safe-Area wie in der installierten App (Statusleiste, Notch, Home-Balken). */
const IPHONE: Insets = { top: 47, bottom: 34, left: 0, right: 0 };
const IPAD: Insets = { top: 24, bottom: 20, left: 0, right: 0 };

const VIEWPORTS = [
  { name: 'iPhone hoch', width: 390, height: 844, insets: IPHONE },
  { name: 'kleines iPhone hoch', width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { name: 'iPhone quer', width: 844, height: 390, insets: { top: 0, bottom: 21, left: 47, right: 47 } },
  { name: 'iPad hoch', width: 820, height: 1180, insets: IPAD },
  { name: 'iPad quer', width: 1180, height: 820, insets: IPAD },
] as const;

/** Kleinste noch gut tippbare Kantenlänge. */
const MIN_TOUCH = 40;
/** Kleinste gut lesbare Schrift für die Werte auf den Karten. */
const MIN_STAT_FONT = 13;

async function simulateSafeArea(page: Page, insets: Insets): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
}

async function addPlayer(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen und hinzufügen' }).click();
}

async function startMatch(page: Page, bots: number): Promise<void> {
  await addPlayer(page);
  // Satzspiel: die Karten zeigen dann zusätzlich „Sets“.
  if (bots > 1) await page.getByRole('button', { name: 'Sets erhöhen' }).click();
  // „Schwer“ ist der längste Stufenname.
  await page.getByRole('button', { name: 'Schwer' }).click();
  for (let i = 0; i < bots; i++) await page.getByRole('button', { name: 'Bot hinzufügen' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(page.getByRole('list', { name: 'Spielstand' })).toBeVisible();
}

/** Nichts scrollt, und Spielstand wie Tasten liegen vollständig zwischen den Safe-Area-Rändern. */
async function expectFits(page: Page, height: number, insets: Insets): Promise<void> {
  const layout = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.play button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { label: b.textContent, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    });
    const first = document.querySelector('.scoreboard')?.getBoundingClientRect().top ?? 0;
    /* Höhe, um die ein Bereich intern scrollen müsste (dann wäre etwas verdeckt). */
    const hidden = [...document.querySelectorAll('.play__board, .play__pad, .countprompt, .card')].map(
      (e) => e.scrollHeight - e.clientHeight,
    );
    const cutNames = [...document.querySelectorAll('.card__name, .card__dart, .card__checkout, .card__stats > span')]
      .filter((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1)
      .map((e) => e.textContent);
    /* Werte, Rest, Name und Dart-Felder einer Karte dürfen sich nicht überlappen. */
    const overlapping = [...document.querySelectorAll('.card')].filter((card) => {
      const boxes = [...card.querySelectorAll('.card__who > span, .card__darts, .card__sum, .card__checkout, .card__stats > span')].map(
        (e) => e.getBoundingClientRect(),
      );
      return boxes.some((x, i) =>
        boxes.slice(i + 1).some(
          (y) => x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5,
        ),
      );
    }).length;
    const statFont = Math.min(
      ...[...document.querySelectorAll('.card__stats > span')].map((e) => parseFloat(getComputedStyle(e).fontSize)),
    );
    const cardHeights = [...document.querySelectorAll('.card')].map((c) => Math.round(c.getBoundingClientRect().height));
    return {
      cutNames,
      overlapping,
      cardHeights,
      statFont,
      scrollHeight: document.documentElement.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerHeight: window.innerHeight,
      innerWidth: window.innerWidth,
      first,
      hidden,
      buttons,
    };
  });
  expect(layout.scrollHeight).toBeLessThanOrEqual(layout.innerHeight);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);
  expect(Math.max(...layout.hidden)).toBeLessThanOrEqual(0);
  expect(layout.cutNames).toEqual([]);
  expect(layout.overlapping).toBe(0);
  expect(layout.statFont).toBeGreaterThanOrEqual(MIN_STAT_FONT);
  // Gleich hohe Karten (bis auf Rundung).
  expect(Math.max(...layout.cardHeights) - Math.min(...layout.cardHeights)).toBeLessThanOrEqual(1);
  expect(layout.first).toBeGreaterThanOrEqual(insets.top);
  expect(layout.buttons.length).toBeGreaterThan(0);
  for (const button of layout.buttons) {
    const what = `Taste ${button.label}`;
    expect(button.top, what).toBeGreaterThanOrEqual(insets.top);
    // Halbe Pixel aus der Flex-Verteilung sind erlaubt.
    expect(button.bottom, what).toBeLessThanOrEqual(height - insets.bottom + 0.5);
    expect(button.height, what).toBeGreaterThanOrEqual(MIN_TOUCH);
    expect(button.width, what).toBeGreaterThanOrEqual(MIN_TOUCH);
  }
}

for (const { name, width, height, insets } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    for (const bots of [1, 3]) {
      test(`Spielbildschirm passt ohne Scrollen (${String(bots + 1)} Teilnehmer)`, async ({ page }) => {
        await simulateSafeArea(page, insets);
        await page.goto('/');
        await startMatch(page, bots);
        await expectFits(page, height, insets);

        // Mit „Letzte Aufnahme“, Summeneingabe und Dart-Abfrage wird der Inhalt höher.
        await page.getByRole('switch', { name: 'Summe' }).click();
        await expectFits(page, height, insets);
        for (const digit of ['5', '0', '1']) await page.getByRole('button', { name: digit, exact: true }).click();
        await expect(page.getByRole('alert')).toBeVisible();
        await expectFits(page, height, insets);

        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Löschen' }).click();
        for (const digit of ['4', '5']) await page.getByRole('button', { name: digit, exact: true }).click();
        await page.getByRole('button', { name: 'OK' }).click();
        await expect(page.getByLabel('Andy Summe')).toHaveText('45');
        await expectFits(page, height, insets);
      });
    }
  });
}

test('andere Bildschirme beginnen unterhalb der Statusleiste', async ({ page }) => {
  await simulateSafeArea(page, IPHONE);
  await page.goto('/');
  const expectBelowInset = async () => {
    await expect(page.locator('main > *').first()).toBeVisible();
    const top = await page.evaluate(() => document.querySelector('main > *')?.getBoundingClientRect().top ?? 0);
    expect(top).toBeGreaterThanOrEqual(IPHONE.top);
  };
  await expectBelowInset();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await expectBelowInset();
});

/* Der längste übliche Vorschlag (170: T20 T20 BULL) muss bei vier Spielern ungekürzt auf die Karte passen. */
for (const { name, width, height, insets } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    test('langer grüner Vorschlag bei 4 Teilnehmern passt ohne Abschneiden', async ({ page }) => {
      await simulateSafeArea(page, insets);
      await page.goto('/');
      await addPlayer(page);
      await page.getByRole('radio', { name: '301' }).click();
      await page.getByRole('button', { name: 'Sets erhöhen' }).click();
      await page.getByRole('button', { name: 'Schwer' }).click();
      for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Bot hinzufügen' }).click();
      await page.getByRole('button', { name: 'Spiel starten' }).click();
      await page.getByRole('switch', { name: 'Summe' }).click();
      for (const digit of ['1', '3', '1']) await page.getByRole('button', { name: digit, exact: true }).click();
      await page.getByRole('button', { name: 'OK' }).click();
      await expect(page.getByLabel('Andy Rest')).toHaveText('170');
      const andy = page.getByRole('listitem').filter({ hasText: 'Andy' });
      await expect(andy).toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
      await expect(page.getByLabel('Andy Vorschlag')).toHaveText('T20 T20 BULL');
      await expectFits(page, height, insets);
      await page.getByRole('switch', { name: 'Summe' }).click();
      await expectFits(page, height, insets);
    });
  });
}
