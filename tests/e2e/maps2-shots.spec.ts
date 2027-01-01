// MAPS2 screenshot review. Runs only with SHOTS=1 (chromium project):
//   SHOTS=1 npx playwright test maps2-shots.spec.ts --project=chromium
// Writes docs/screenshots/maps2/<device>-<scene>.png (desktop, iPhone 15 portrait and landscape): each new map
// mid-fight, Drowned Wadi mid-surge and flooded, Nightbloom after a gate toggle, Mirage on ?q=low. Effects on.
import { devices, expect, test, type Page } from '@playwright/test';

const OUT = 'docs/screenshots/maps2';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 720 } },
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

for (const [dev, use] of Object.entries(DEVICES)) {
  test.describe(dev, () => {
    test.use(use);
    test.setTimeout(120_000);

    for (const map of ['mirage', 'wadi', 'nightbloom'] as const) {
      test(`${map} mid-fight @shots`, async ({ page }) => {
        const errs = await open(page, `map=${map}&wave=9&seed=2&god&autoplay&money=6000&len=siege`);
        await page.evaluate(() => { window.__game.start(); window.__game.advance(24); });
        await page.waitForTimeout(5000);
        await page.screenshot({ path: `${OUT}/${dev}-${map}-fight.png` });
        expect(errs).toEqual([]);
      });
    }

    test('wadi flood @shots', async ({ page }) => {
      const errs = await open(page, 'map=wadi&wave=8&seed=2&god&autoplay&money=6000&len=siege');
      // wave 8 is a flood wave: advance until the crest is half-way down the bed, then into the hold
      const until = (cond: string) => page.evaluate((c) => {
        const f = new Function('m', `return ${c}`) as (m: { phase: number; front: number; t: number }) => boolean;
        window.__game.start();
        for (let i = 0; i < 400; i++) { const s = window.__game.advance(0.25); if (s.mech && f(s.mech as never)) return true; }
        return false;
      }, cond);
      expect(await until('m.phase === 2 && m.front < 72')).toBe(true);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/${dev}-wadi-surge.png` });
      expect(await until('m.phase === 3 && m.t < 12')).toBe(true);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/${dev}-wadi-flood.png` });
      expect(errs).toEqual([]);
    });

    test('nightbloom gate @shots', async ({ page }) => {
      const errs = await open(page, 'map=nightbloom&wave=11&seed=4&god&autoplay&money=8000&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(20); window.__game.mapAction(0); window.__game.advance(1); });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${dev}-nightbloom-gate.png` });
      expect(errs).toEqual([]);
    });

    test('mirage low quality @shots', async ({ page }) => {
      const errs = await open(page, 'q=low&map=mirage&wave=9&seed=2&god&autoplay&money=6000&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(24); });
      await page.waitForTimeout(4000);
      await page.screenshot({ path: `${OUT}/${dev}-mirage-low.png` });
      expect(errs).toEqual([]);
    });
  });
}
