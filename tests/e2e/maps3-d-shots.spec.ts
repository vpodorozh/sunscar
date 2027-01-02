// CAMPAIGN package D screenshot review (Veinfall). Runs only with SHOTS=1 (chromium project):
//   SHOTS=1 npx playwright test maps3-d-shots.spec.ts --project=chromium
// Writes docs/screenshots/campaign/<device>-veinfall-<scene>.png on desktop 1920×1080 and iPhone 15 portrait and
// landscape: the map wide at the start, mid-fight with the veins paying, with an upgraded fortress, and on ?q=low.
import { devices, expect, test, type Page } from '@playwright/test';

const OUT = 'docs/screenshots/campaign';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const DEVICES = {
  desktop: { viewport: { width: 1920, height: 1080 } },
  iphone: strip(devices['iPhone 15']),
  'iphone-land': strip(devices['iPhone 15 landscape']),
} as const;

test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');

async function open(page: Page, query: string): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`/?${query}&mute&test`);
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  return errs;
}

for (const [dev, use] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  test.describe(dev, () => {
    test.use(use);
    test.setTimeout(120_000);

    test(`veinfall wide @shots`, async ({ page }) => {
      const errs = await open(page, 'map=veinfall&seed=2');
      await page.getByTestId('start-button').click();
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${dev}-veinfall-wide.png` });
      expect(errs).toEqual([]);
    });

    test(`veinfall veins paying @shots`, async ({ page }) => {
      const errs = await open(page, 'map=veinfall&wave=4&seed=2&god&autoplay&money=2500&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(22); });
      await page.waitForTimeout(3500);
      await page.screenshot({ path: `${OUT}/${dev}-veinfall-fight.png` });
      expect(errs).toEqual([]);
    });

    test(`veinfall fortress @shots`, async ({ page }) => {
      const errs = await open(page, 'map=veinfall&wave=10&seed=3&god&autoplay&money=900000&len=siege');
      await page.evaluate(() => {
        const g = window.__game;
        g.start();
        g.advance(20);
        for (let i = 0; i < 3; i++) g.upgradeCannon();
        for (let i = 0; i < 40; i++) g.forge();
        for (let i = 0; i < 6; i++) g.fortify('battery');
        for (let i = 0; i < 4; i++) { g.fortify('array'); g.fortify('bastion'); }
        g.advance(4);
      });
      await page.waitForTimeout(4000);
      await page.screenshot({ path: `${OUT}/${dev}-veinfall-fortress.png` });
      expect(errs).toEqual([]);
    });

    test(`veinfall low quality @shots`, async ({ page }) => {
      const errs = await open(page, 'map=veinfall&wave=5&seed=2&god&autoplay&money=2500&len=siege&q=low');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(30); });
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${OUT}/${dev}-veinfall-low.png` });
      expect(errs).toEqual([]);
    });
  });
}
