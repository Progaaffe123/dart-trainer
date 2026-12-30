import { expect, test, type Page } from '@playwright/test';

/** Chromium kann JSON nicht teilen und lädt herunter; das Teilen-Menü selbst prüfen die Unit-Tests. */
async function playUnfinishedTraining(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Training', exact: true }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('radio', { name: 'Around the Clock' }).click();
  await page.getByRole('button', { name: 'Training starten' }).click();
  await page.getByRole('button', { name: /^Getroffen/ }).click();
}

test('Sicherung: herunterladen, auf einem leeren Gerät einspielen und weiterspielen', async ({ page, browser }) => {
  await page.goto('/');
  await playUnfinishedTraining(page);
  await page.reload();
  await page.getByRole('button', { name: 'Sicherung' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sicherung erstellen' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^andys-darts-\d{4}-\d\d-\d\d-\d{4}\.json$/);
  await expect(page.getByText(/1 Spiel und 1 Spieler/)).toBeVisible();
  const path = await download.path();

  const otherDevice = await browser.newContext();
  const other = await otherDevice.newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: 'Sicherung' }).click();
  await other.getByLabel('Sicherung auswählen').setInputFiles(path);
  await expect(other.getByText('1 Spiel kommt dazu.')).toBeVisible();
  await other.getByRole('button', { name: 'Einspielen' }).click();
  await expect(other.getByText(/^Eingespielt: 1 Spiel neu/)).toBeVisible();
  await other.reload();
  await other.getByRole('button', { name: 'Around the Clock fortsetzen' }).click();
  await expect(other.locator('.training')).toBeVisible();
  await otherDevice.close();
});

test('Sicherung: ein ausgelostes Doppel-Training geht auf dem anderen Gerät beim selben Doppel weiter', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Training', exact: true }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('radio', { name: 'Doppel-Training' }).click();
  await page.getByRole('radio', { name: 'Zufällig' }).click();
  await page.getByRole('button', { name: 'Training starten' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Getroffen' }).click();
  await expect(page.getByLabel('Treffer:')).toHaveText('4');
  const target = (await page.getByLabel('Ziel:').textContent()) ?? '';
  await page.reload();
  await page.getByRole('button', { name: 'Sicherung' }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sicherung erstellen' }).click();
  const path = await (await downloading).path();

  const otherDevice = await browser.newContext();
  const other = await otherDevice.newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: 'Sicherung' }).click();
  await other.getByLabel('Sicherung auswählen').setInputFiles(path);
  await other.getByRole('button', { name: 'Einspielen' }).click();
  await expect(other.getByText(/^Eingespielt: 1 Spiel neu/)).toBeVisible();
  await other.reload();
  await other.getByRole('button', { name: 'Doppel-Training fortsetzen' }).click();
  await expect(other.getByLabel('Ziel:')).toHaveText(target);
  await expect(other.getByLabel('Treffer:')).toHaveText('4');
  await otherDevice.close();
});
