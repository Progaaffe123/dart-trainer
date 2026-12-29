import { expect, test, type Page } from '@playwright/test';

/** Safe-Area wie in der installierten App (Statusleiste oben). */
const IPHONE = { top: 47, bottom: 34, left: 0, right: 0 };
const IPAD = { top: 24, bottom: 20, left: 0, right: 0 };
const VIEWPORTS = [
  { name: 'iPhone', width: 390, height: 844, bots: 1, insets: IPHONE, shot: 'update6-iphone.png' },
  { name: 'iPhone 4 Spieler', width: 390, height: 844, bots: 3, insets: IPHONE, shot: 'update6-iphone-4spieler.png' },
  { name: 'iPad hoch', width: 820, height: 1180, bots: 1, insets: IPAD, shot: 'update6-ipad-hoch.png' },
  { name: 'iPad quer', width: 1180, height: 820, bots: 1, insets: IPAD, shot: 'update6-ipad-quer.png' },
] as const;

/** Schmaler Rand zwischen Statusleiste und erster Karte (iOS verwischt den Streifen darunter). */
const TOP_MARGIN = 8;

/** Hintergrund der App (--bg). */
const BG = 'rgb(18, 21, 26)';

/** Nur wenn gesetzt, werden Bildschirmfotos für Andy abgelegt. */
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR;

async function startMatch(page: Page, bots: number): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByRole('radio', { name: '301' }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen und hinzufügen' }).click();
  for (let i = 0; i < bots; i++) await page.getByRole('button', { name: 'Bot hinzufügen' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(page.getByRole('list', { name: 'Spielstand' })).toBeVisible();
}

/** Andy wirft 180 per Summe; nach den Bots steht er auf 121 mit grünem Vorschlag auf seiner Karte. */
async function reach121(page: Page): Promise<void> {
  await page.getByRole('switch', { name: 'Summe' }).click();
  for (const digit of ['1', '8', '0']) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByLabel('Andy Rest')).toHaveText('121');
  const andy = page.getByRole('listitem').filter({ hasText: 'Andy' });
  await expect(andy).toHaveAttribute('aria-current', 'true', { timeout: 30_000 });
  await page.getByRole('switch', { name: 'Summe' }).click();
  await expect(page.getByLabel('Andy Vorschlag')).toHaveText('T20 T15 D8');
  // Die sichtbaren Ziffern zählen erst herunter; danach stehen sie auf dem echten Rest.
  await expect(andy.locator('.card__remaining [aria-hidden="true"]')).toHaveText('121');
}

for (const { name, width, height, bots, insets, shot } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: 2 });

    test('unter der Statusleiste ist nur die einfarbige Hintergrundfarbe: kein Verlauf, kein Schatten, kein Weichzeichner', async ({
      page,
    }) => {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await startMatch(page, bots);
      await reach121(page);

      const top = await page.evaluate((insetTop) => {
        const effects = (e: Element): string[] => {
          const s = getComputedStyle(e);
          const found: string[] = [];
          if (s.backgroundImage !== 'none') found.push(`background-image ${s.backgroundImage}`);
          if (s.backdropFilter !== 'none' && s.backdropFilter !== '') found.push(`backdrop-filter ${s.backdropFilter}`);
          if (s.filter !== 'none') found.push(`filter ${s.filter}`);
          if (s.boxShadow !== 'none') found.push(`box-shadow ${s.boxShadow}`);
          if (s.maskImage !== 'none' && s.maskImage !== '') found.push(`mask ${s.maskImage}`);
          return found;
        };
        /* Alles, was in den Streifen bis 8 px unter der Statusleiste hineinragt. */
        const band = insetTop + 8;
        const inBand = [...document.querySelectorAll('*')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.height > 0 && r.top < band && r.bottom > 0;
        });
        const offenders = inBand.flatMap((e) => effects(e).map((f) => `${e.tagName}.${e.className}: ${f}`));
        for (const pseudo of ['::before', '::after']) {
          for (const e of [document.documentElement, document.body]) {
            const s = getComputedStyle(e, pseudo);
            if (s.backgroundImage !== 'none') offenders.push(`${e.tagName}${pseudo}: ${s.backgroundImage}`);
            if (s.backdropFilter !== 'none' && s.backdropFilter !== '') offenders.push(`${e.tagName}${pseudo}: backdrop-filter`);
          }
        }
        const firstContent = document.querySelector('.scoreboard')?.getBoundingClientRect().top ?? 0;
        /* Bedienelemente und Spielregeln liegen nicht mehr oben im verwischten Streifen. */
        const barTop = document.querySelector('.play__bar')?.getBoundingClientRect().top ?? 0;
        return {
          offenders,
          html: getComputedStyle(document.documentElement).backgroundColor,
          body: getComputedStyle(document.body).backgroundColor,
          cover: getComputedStyle(document.body, '::before').backgroundColor,
          firstContent,
          barTop,
        };
      }, insets.top);

      expect(top.offenders).toEqual([]);
      expect(top.html).toBe(BG);
      expect(top.body).toBe(BG);
      expect(top.cover).toBe(BG);
      expect(top.firstContent).toBeGreaterThanOrEqual(insets.top + TOP_MARGIN);
      expect(top.firstContent).toBeLessThanOrEqual(insets.top + TOP_MARGIN + 4);
      expect(top.barTop).toBeGreaterThan(height / 3);

      // Jedes Pixel unter der Statusleiste hat genau die Hintergrundfarbe.
      const strip = await page.screenshot({ clip: { x: 0, y: 0, width, height: insets.top }, scale: 'css' });
      const colours = await page.evaluate(async (base64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${base64}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx === null) return ['kein Canvas'];
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;
        const seen = new Set<string>();
        for (let i = 0; i < data.length; i += 4) seen.add(`rgb(${String(data[i])}, ${String(data[i + 1])}, ${String(data[i + 2])})`);
        return [...seen];
      }, strip.toString('base64'));
      expect(colours).toEqual([BG]);

      if (SCREENSHOT_DIR !== undefined) await page.screenshot({ path: `${SCREENSHOT_DIR}/${shot}` });
    });
  });
}
