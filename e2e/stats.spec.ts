import { expect, test, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'iPhone hoch', width: 390, height: 844 },
  { name: 'kleines iPhone hoch', width: 375, height: 667 },
  { name: 'iPhone quer', width: 844, height: 390 },
  { name: 'iPad hoch', width: 820, height: 1180 },
] as const;

test.use({ actionTimeout: 5000 });

async function tap(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name, exact: true }).click();
}

async function throwDarts(page: Page, darts: string): Promise<void> {
  for (const dart of darts.split(' ')) {
    if (dart.startsWith('T')) await tap(page, 'Triple');
    if (dart.startsWith('D')) await tap(page, 'Double');
    await tap(page, dart.replace(/^[TD]/, ''));
  }
}

/** Spielt ein X01-Spiel (301) allein bis zur Zusammenfassung. */
async function playGame(page: Page): Promise<void> {
  await page.goto('/');
  await tap(page, 'Neues Spiel');
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await tap(page, 'Anlegen und hinzufügen');
  await page.getByRole('radio', { name: '301' }).click();
  await tap(page, 'Spiel starten');
  await throwDarts(page, 'T20 20 5 T20 20 1 T19 19 0 19 D20');
  await expect(page.getByRole('heading', { name: 'Andy gewinnt!' })).toBeVisible();
}

async function expectNoOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const cut = await page.evaluate(
    () => [...document.querySelectorAll('.table-wrap')].filter((e) => e.scrollWidth > e.clientWidth).length,
  );
  expect(cut).toBe(0);
}

test('Treffer nach dem Spiel und in der Statistik, auch nach dem Neuladen', async ({ page }) => {
  await playGame(page);
  await page.locator('[data-field="20-3"]').click();
  await expect(page.getByText('Triple 20: 2 Treffer (18 %)')).toBeVisible();
  for (const v of VIEWPORTS) {
    await page.setViewportSize({ width: v.width, height: v.height });
    await expectNoOverflow(page);
    await page.screenshot({ path: `test-results/treffer-${v.name}.png`, fullPage: true });
  }

  await page.reload();
  await tap(page, 'Statistik');
  await expect(page.getByText('1 beendetes Spiel')).toBeVisible();
  await expect(page.getByRole('row', { name: 'Höchste Aufnahme 85' })).toBeVisible();
  await expect(page.getByRole('row', { name: '20 2 1 2 5 45 %' })).toBeVisible();
  for (const v of VIEWPORTS) {
    await page.setViewportSize({ width: v.width, height: v.height });
    await expectNoOverflow(page);
    await page.screenshot({ path: `test-results/statistik-${v.name}.png`, fullPage: true });
  }
});

test('Statistik mitten im Spiel: nichts läuft über, danach geht es weiter', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Neues Spiel');
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await tap(page, 'Anlegen und hinzufügen');
  await tap(page, 'Spiel starten');
  await throwDarts(page, 'T20 20');
  for (const v of VIEWPORTS) {
    await page.setViewportSize({ width: v.width, height: v.height });
    await expectNoOverflow(page);
    await expect(page.getByRole('button', { name: 'Statistik' })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/spiel-${v.name}.png` });
    await tap(page, 'Statistik');
    await expect(page.getByRole('radio', { name: 'Dieses Spiel' })).toBeChecked();
    await expectNoOverflow(page);
    // Die Seite muss hier scrollen können, obwohl das Spiel darunter das Scrollen sperrt.
    await page.getByText('Anteil an allen 2 Darts.').scrollIntoViewIfNeeded();
    await expect(page.getByText('Anteil an allen 2 Darts.')).toBeInViewport();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe('visible');
    await page.getByRole('button', { name: '← Zurück' }).click();
    await expect(page.getByLabel('Andy Rest')).toHaveText('421');
  }
  await tap(page, '1');
  await expect(page.getByLabel('Andy Rest')).toHaveText('420');
});
