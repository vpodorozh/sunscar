// MAPS2 screenshot review. Runs only with SHOTS=1 (chromium project):
//   SHOTS=1 npx playwright test maps2-shots.spec.ts --project=chromium
// Writes docs/screenshots/maps2/<device>-<scene>.png (desktop, iPhone 15 portrait and landscape, Steam Deck): each
// new map mid-fight, Drowned Wadi mid-surge and flooded, Nightbloom after a gate toggle, Mirage on ?q=low. Effects on.
// 1.1.0: each new map with Fortress Works upgrades (guns, ARRAY, BASTION, plating, a held flash) mid-fight, and the
// fortress panel open on Nightbloom (the gate chip and the FORT chip side by side).
import { devices, expect, test, type Page } from '@playwright/test';

const OUT = 'docs/screenshots/maps2';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  iphone: strip(devices['iPhone 15']),
  'iphone-land': strip(devices['iPhone 15 landscape']),
  deck: { viewport: { width: 1280, height: 800 } },
} as const;
/** Extra boot query per device (the Deck layout: `?deck`, 150 % HUD and pad glyphs). */
const EXTRA: Partial<Record<keyof typeof DEVICES, string>> = { deck: '&deck' };

test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');

async function openPage(page: Page, query: string): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`/?${query}&mute&test`);
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  return errs;
}

/** Buy a spread of Fortress Works upgrades through the debug hook (money comes from ?money). */
async function fortify(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 3; i++) g.upgradeCannon(); // BASTION needs a levelled cannon
    for (let i = 0; i < 40; i++) g.forge();
    for (let i = 0; i < 6; i++) g.fortify('battery');
    for (let i = 0; i < 4; i++) { g.fortify('array'); g.fortify('bastion'); }
    for (let i = 0; i < 3; i++) g.fortify('plating');
    g.fortify('flash');
  });
}

for (const [dev, use] of Object.entries(DEVICES) as [keyof typeof DEVICES, (typeof DEVICES)[keyof typeof DEVICES]][]) {
  test.describe(dev, () => {
    test.use(use);
    test.setTimeout(120_000);
    const open = (page: Page, query: string) => openPage(page, query + (EXTRA[dev] ?? ''));

    for (const map of ['mirage', 'wadi', 'nightbloom'] as const) {
      test(`${map} fortress @shots`, async ({ page }) => {
        const errs = await open(page, `map=${map}&wave=9&seed=2&god&autoplay&money=900000&len=siege`);
        await page.evaluate(() => { window.__game.start(); window.__game.advance(20); });
        await fortify(page);
        expect(await page.evaluate(() => window.__game.getState().fort?.battery ?? 0)).toBeGreaterThanOrEqual(4);
        await page.evaluate(() => window.__game.advance(4));
        await page.waitForTimeout(4000);
        await page.screenshot({ path: `${OUT}/${dev}-${map}-fortress.png` });
        expect(errs).toEqual([]);
      });
    }

    test('nightbloom fortress panel @shots', async ({ page }) => {
      const errs = await open(page, 'map=nightbloom&wave=11&seed=4&god&autoplay&money=900000&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(20); });
      await fortify(page);
      await page.evaluate(() => window.__game.openFortress(true));
      await expect(page.getByTestId('fort-panel')).toBeVisible();
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${dev}-nightbloom-fortpanel.png` });
      expect(errs).toEqual([]);
    });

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
