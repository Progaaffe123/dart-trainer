import { expect, test, type Page } from '@playwright/test';

interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const VIEWPORTS = [
  { name: 'iPhone hoch', width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  { name: 'kleines iPhone hoch', width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { name: 'iPhone quer', width: 844, height: 390, insets: { top: 0, bottom: 21, left: 47, right: 47 } },
  { name: 'iPad hoch', width: 820, height: 1180, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { name: 'iPad quer', width: 1180, height: 820, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
] as const;

const MIN_TOUCH = 40;

async function startTraining(page: Page, type: string): Promise<void> {
  await page.getByRole('button', { name: 'Training', exact: true }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('radio', { name: type }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Training starten' }).click();
}

async function startCricket(page: Page, bots: number): Promise<void> {
  await page.getByRole('button', { name: 'Cricket', exact: true }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen und hinzufügen' }).click();
  await page.getByRole('button', { name: 'Schwer' }).click();
  for (let i = 0; i < bots; i++) await page.getByRole('button', { name: 'Bot hinzufügen' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(page.getByRole('table')).toBeVisible();
}

/** Nichts scrollt, nichts ist abgeschnitten, und alle Tasten liegen groß genug im sicheren Bereich. */
async function expectFits(page: Page, width: number, height: number, insets: Insets): Promise<void> {
  const layout = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    hidden: [...document.querySelectorAll('.play__board, .play__pad, .cricket, .training')].map((e) =>
      Math.max(e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth),
    ),
    cut: [...document.querySelectorAll('.card__dart, .training__headline, .training__suggestion, .training__values dd, .cricket__points, .key')]
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.textContent),
    top: document.querySelector('.cricket, .training')?.getBoundingClientRect().top ?? 0,
    buttons: [...document.querySelectorAll('.play button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { label: b.textContent, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }),
  }));
  expect(layout.scrollHeight).toBeLessThanOrEqual(height);
  expect(layout.scrollWidth).toBeLessThanOrEqual(width);
  expect(Math.max(...layout.hidden)).toBeLessThanOrEqual(0);
  expect(layout.cut).toEqual([]);
  expect(layout.top).toBeGreaterThanOrEqual(insets.top);
  expect(layout.buttons.length).toBeGreaterThan(0);
  for (const b of layout.buttons) {
    expect(b.left, b.label).toBeGreaterThanOrEqual(insets.left);
    expect(b.right, b.label).toBeLessThanOrEqual(width - insets.right + 0.5);
    expect(b.bottom, b.label).toBeLessThanOrEqual(height - insets.bottom + 0.5);
    expect(Math.min(b.width, b.height), b.label).toBeGreaterThanOrEqual(MIN_TOUCH);
  }
}

test('Around the Clock: werfen, neu laden, fortsetzen, fertig spielen, Rekord', async ({ page }) => {
  await page.goto('/');
  await startTraining(page, 'Around the Clock');
  await page.getByRole('button', { name: 'Getroffen' }).click();
  await page.getByRole('button', { name: 'Daneben' }).click();
  await expect(page.getByLabel('Ziel')).toHaveText('2');
  await expect(page.getByLabel('Andy Darts')).toHaveText('✓✗');

  await page.reload();
  await page.getByRole('button', { name: 'Around the Clock fortsetzen' }).click();
  await expect(page.getByLabel('Ziel')).toHaveText('2');
  for (let i = 0; i < 19; i++) await page.getByRole('button', { name: 'Getroffen' }).click();
  await expect(page.getByRole('heading', { name: 'Geschafft!' })).toBeVisible();
  await expect(page.getByText('21 Darts', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Nochmal' }).click();
  await expect(page.getByLabel('Rekord')).toHaveText('21');
  await expect(page.getByLabel('Ziel')).toHaveText('1');
});

test('Doppel-Training zufällig: Reihenfolge übersteht das Neuladen, am Ende Treffer je Doppel', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Training', exact: true }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('radio', { name: 'Doppel-Training' }).click();
  await page.getByRole('radio', { name: 'Zufällig' }).click();
  await page.getByRole('button', { name: 'Training starten' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Getroffen' }).click();
  await expect(page.getByLabel('Doppel:')).toHaveText('2/21');
  const target = (await page.getByLabel('Ziel:').textContent()) ?? '';

  await page.reload();
  await page.getByRole('button', { name: 'Doppel-Training fortsetzen' }).click();
  await expect(page.getByLabel('Ziel:')).toHaveText(target);
  for (let i = 0; i < 60; i++) await page.getByRole('button', { name: 'Daneben' }).click();
  await expect(page.getByRole('region', { name: 'Treffer je Doppel' })).toBeVisible();
  await expect(page.getByLabel(`${target}: 0/3`, { exact: true })).toBeVisible();
  await expect(page.getByLabel(/: 3\/3$/)).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Bob's 27: Punkte überstehen das Neuladen, unter null ist Schluss", async ({ page }) => {
  await page.goto('/');
  await startTraining(page, "Bob's 27");
  await page.getByRole('button', { name: 'Getroffen' }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Daneben' }).click();
  await expect(page.getByLabel('Punkte:')).toHaveText('25');

  await page.reload();
  await page.getByRole('button', { name: "Bob's 27 fortsetzen" }).click();
  await expect(page.getByLabel('Punkte:')).toHaveText('25');
  await expect(page.getByLabel('Ziel:')).toHaveText('D3');
  // 25 - 6 - 8 - 10 = 1, dann D6: -11
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'Daneben' }).click();
  await expect(page.getByRole('heading', { name: 'Ausgeschieden bei D6' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Dartscheibe/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('Cricket gegen den Bot: Treffer stehen auf der Tafel, der Bot antwortet', async ({ page }) => {
  await page.goto('/');
  await startCricket(page, 1);
  await page.getByRole('button', { name: 'Triple', exact: true }).click();
  await page.getByRole('button', { name: '20', exact: true }).click();
  await page.getByRole('button', { name: '20', exact: true }).click();
  await page.getByRole('button', { name: '0', exact: true }).click();
  await expect(page.getByLabel('Andy 20: 3 von 3 Treffern')).toBeVisible();
  await expect(page.getByLabel('Andy Punkte')).toHaveText('20');
  await expect(page.getByText('Bot (Schwer) wirft …')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /Andy/ })).toHaveAttribute('aria-current', 'true', { timeout: 10_000 });
});

for (const { name, width, height, insets } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(async ({ page }) => {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await page.goto('/');
    });

    test('Around the Clock passt ohne Scrollen', async ({ page }) => {
      await startTraining(page, 'Around the Clock');
      await page.getByRole('button', { name: 'Getroffen' }).click();
      await expect(page.getByLabel('Ziel')).toHaveText('2');
      await expectFits(page, width, height, insets);
    });

    for (const [type, before, after] of [
      ['Doppel-Training', 'D1', 'D2'],
      ['Check-in-Training', 'D20', 'D20'],
      ["Bob's 27", 'D1', 'D2'],
    ] as const) {
      test(`${type} passt ohne Scrollen`, async ({ page }) => {
        await startTraining(page, type);
        await expect(page.getByLabel('Ziel:')).toHaveText(before);
        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Getroffen' }).click();
        await expect(page.getByLabel('Ziel:')).toHaveText(after);
        await expectFits(page, width, height, insets);
      });
    }

    test('Punkte-Training passt ohne Scrollen', async ({ page }) => {
      await startTraining(page, 'Punkte-Training');
      for (let i = 0; i < 3; i++) {
        await page.getByRole('button', { name: 'Triple', exact: true }).click();
        await page.getByRole('button', { name: '20', exact: true }).click();
      }
      await expect(page.getByLabel('Punkte')).toHaveText('180');
      await expectFits(page, width, height, insets);
    });

    test('121er-Leiter passt ohne Scrollen, auch mit Rekord und langem Vorschlag', async ({ page }) => {
      await page.getByRole('button', { name: 'Training', exact: true }).click();
      await page.getByLabel('Neuer Spieler').fill('Andy');
      await page.getByRole('button', { name: 'Anlegen' }).click();
      await page.getByRole('radio', { name: '121er-Leiter' }).click();
      await page.getByRole('radio', { name: '5', exact: true }).click();
      await page.getByRole('button', { name: 'Training starten' }).click();
      const pad = (name: string) => page.getByRole('button', { name, exact: true });
      const checkFirst = async () => {
        await pad('Triple').click();
        await pad('20').click();
        await pad('Triple').click();
        await pad('11').click();
        await pad('Double').click();
        await pad('14').click();
      };
      await checkFirst();
      for (let i = 0; i < 36; i++) await pad('0').click();
      await expect(page.getByText('121er-Finish', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Nochmal' }).click();
      await expect(page.getByLabel('Rekord:')).toHaveText('121');
      await checkFirst();
      await expect(page.getByLabel('Rest:')).toHaveText('122');
      await expect(page.getByLabel('Gecheckt:')).toHaveText('1 (100 %)');
      await expectFits(page, width, height, insets);
    });

    for (const bots of [1, 3]) {
      test(`Cricket passt ohne Scrollen (${String(bots + 1)} Teilnehmer)`, async ({ page }) => {
        await startCricket(page, bots);
        await page.getByRole('button', { name: 'Triple', exact: true }).click();
        await page.getByRole('button', { name: '20', exact: true }).click();
        await expect(page.getByLabel('Andy 20: 3 von 3 Treffern')).toBeVisible();
        await expectFits(page, width, height, insets);
      });
    }
  });
}
