import { expect, test, type Page } from '@playwright/test';

async function startMatchAgainstBot(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('radio', { name: '301' }).click();
  await expect(page.getByRole('radio', { name: '301' })).toBeChecked();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen und hinzufügen' }).click();
  // Kein seitliches Überlaufen auf dem iPhone-Viewport (sonst verrutschen Berührungsziele).
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Bot hinzufügen' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Bot' })).toBeVisible();
  const start = page.getByRole('button', { name: 'Spiel starten' });
  await expect(start).toBeEnabled();
  await start.scrollIntoViewIfNeeded();
  await start.click();
}

async function throwTriple20Visit(page: Page): Promise<void> {
  const andy = page.getByRole('listitem').filter({ hasText: 'Andy' });
  await expect(andy).toHaveAttribute('aria-current', 'true');
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Triple', exact: true }).click();
    await page.getByRole('button', { name: '20', exact: true }).click();
  }
}

test('301 gegen Bot: Aufnahme werfen, neu laden, Fortsetzen stellt den Stand wieder her', async ({ page }) => {
  await startMatchAgainstBot(page);
  await throwTriple20Visit(page);
  await expect(page.getByLabel('Andy Rest')).toHaveText('121');

  await page.reload();
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(page.getByLabel('Andy Rest')).toHaveText('121');
});

test('Offline: nach dem ersten Laden startet die App ohne Netz', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Beim ersten Besuch steuert der Service Worker die Seite noch nicht: einmal neu laden.
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Andys Darts' })).toBeVisible();
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await expect(page.getByRole('heading', { name: 'Neues Spiel' })).toBeVisible();
});

const NUMBERS = ['20', '19', '18'];

test('Drei Zahlen innerhalb von 100 ms getippt: alle drei zählen', async ({ page }) => {
  await startMatchAgainstBot(page);
  const centres: { x: number; y: number }[] = [];
  for (const name of NUMBERS) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    if (box === null) throw new Error(`Taste ${name} ist nicht sichtbar`);
    centres.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }

  // Echte Berührungen ohne Warten dazwischen; Playwright-Locator würden auf eine freie Taste warten.
  await Promise.all(centres.map(({ x, y }) => page.touchscreen.tap(x, y)));

  await expect(page.getByLabel('Andy Rest')).toHaveText('244');
});

test('Drei Tasten im selben Augenblick, während gespeichert wird: alle drei zählen', async ({ page }) => {
  await startMatchAgainstBot(page);

  await page.getByRole('button', { name: '20', exact: true }).evaluate((_first, names) => {
    const keys = [...document.querySelectorAll('button')];
    for (const name of names) keys.find((key) => key.textContent === name)?.click();
  }, NUMBERS);

  await expect(page.getByLabel('Andy Rest')).toHaveText('244');
});

test('Alle Tasten im Spiel sind gegen Doppeltipp-Zoom und Textauswahl gesichert', async ({ page }) => {
  await startMatchAgainstBot(page);
  const unguarded = await page.locator('.play, .play button').evaluateAll((buttons) =>
    buttons
      .filter((button) => {
        const style = getComputedStyle(button);
        return style.touchAction !== 'manipulation' || style.userSelect !== 'none';
      })
      .map((button) => button.textContent),
  );
  expect(unguarded).toEqual([]);
});

test('Spiel abbrechen: nach Rückfrage zur Startseite, kein Fortsetzen mehr', async ({ page }) => {
  await startMatchAgainstBot(page);
  await throwTriple20Visit(page);
  await expect(page.getByLabel('Andy Rest')).toHaveText('121');
  await page.getByRole('button', { name: 'Spiel abbrechen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Spiel abbrechen?' });
  await expect(dialog).toContainText('Das Spiel wird nicht gewertet.');
  await dialog.getByRole('button', { name: 'Spiel beenden' }).click();
  await expect(page.getByRole('heading', { name: 'Andys Darts' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Neues Spiel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fortsetzen' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Neues Spiel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fortsetzen' })).toHaveCount(0);
});
