import { expect, test, type Page } from '@playwright/test';

/** Safe-Area wie in der installierten App (Statusleiste oben). */
const VIEWPORTS = [
  { name: 'iPhone', width: 390, height: 844, scale: 3, insets: { top: 47, bottom: 34, left: 0, right: 0 }, shot: 'update6-iphone.png' },
  { name: 'iPad hoch', width: 820, height: 1180, scale: 2, insets: { top: 24, bottom: 20, left: 0, right: 0 }, shot: 'update6-ipad-hoch.png' },
] as const;

/** Hintergrund der App (--bg). */
const BG = 'rgb(18, 21, 26)';

/** Nur wenn gesetzt, werden Bildschirmfotos für Andy abgelegt. */
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR;

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Neues Spiel' }).click();
  await page.getByLabel('Neuer Spieler').fill('Andy');
  await page.getByRole('button', { name: 'Anlegen und hinzufügen' }).click();
  await page.getByRole('button', { name: 'Bot hinzufügen' }).click();
  await page.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(page.getByRole('list', { name: 'Spielstand' })).toBeVisible();
}

for (const { name, width, height, scale, insets, shot } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: scale });

    test('unter der Statusleiste ist nur die einfarbige Hintergrundfarbe: kein Verlauf, kein Schatten, kein Weichzeichner', async ({
      page,
    }) => {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await startMatch(page);
      // Ein Wurf, damit Herunterzählen und Karten im gespielten Zustand sind.
      await page.getByRole('button', { name: 'Triple', exact: true }).click();
      await page.getByRole('button', { name: '20', exact: true }).click();
      await expect(page.getByLabel('Andy Rest')).toHaveText('441');
      // Die sichtbaren Ziffern zählen erst herunter; danach stehen sie auf dem echten Rest.
      await expect(page.locator('.card__remaining [aria-hidden="true"]').first()).toHaveText('441');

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
        const firstContent = document.querySelector('.play__head')?.getBoundingClientRect().top ?? 0;
        return {
          offenders,
          html: getComputedStyle(document.documentElement).backgroundColor,
          body: getComputedStyle(document.body).backgroundColor,
          cover: getComputedStyle(document.body, '::before').backgroundColor,
          firstContent,
        };
      }, insets.top);

      expect(top.offenders).toEqual([]);
      expect(top.html).toBe(BG);
      expect(top.body).toBe(BG);
      expect(top.cover).toBe(BG);
      expect(top.firstContent).toBeGreaterThanOrEqual(insets.top);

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
