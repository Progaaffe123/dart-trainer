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
