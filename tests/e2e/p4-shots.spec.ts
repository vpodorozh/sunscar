// Phase 4 screenshot review (PHASE4 integration). Runs only with SHOTS=1 (chromium project):
//   SHOTS=1 npx playwright test p4-shots.spec.ts --project=chromium
// Writes docs/screenshots/phase4/<device>-<scene>.png for desktop, iPhone 15 and Pixel 7: the start screen (daily,
// weekly operation, modes incl. Uncharted, update-ready chip), the replay card, the WATCH view, the Rivals board, a
// generated map mid-fight, and the start screen + settings in German and Japanese. Each scene also runs the text
// overflow check from p4-e-i18n.spec.ts (soft), so long strings and CJK are checked, not only eyeballed.
import { devices, expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseAutoLanguage } from './helpers';
import { GEN_SEEDS } from '../../src/sim/data/maps/genSeeds';

const OUT = 'docs/screenshots/phase4';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  iphone: strip(devices['iPhone 15']),
  pixel: strip(devices['Pixel 7']),
} as const;
const fixture = JSON.parse(readFileSync(new URL('./fixtures/replay-scar.json', import.meta.url), 'utf8')) as { code: string; hash: string; tick: number };

test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');

async function open(page: Page, query: string, hash = ''): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.clock.setFixedTime(new Date('2027-01-20T12:00:00Z')); // an Uncharted-era week with history behind it
  await page.goto(`/?${query}&mute&test${hash}`);
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  return errs;
}

/** Text that leaves the viewport sideways, or overflows its own box without clipping on purpose. */
const overflows = (page: Page) => page.evaluate(() => {
  const bad: string[] = [];
  for (const node of document.querySelectorAll<HTMLElement>('#hud *, #overlay *')) {
    const own = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
    if (!own || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = node.getBoundingClientRect();
    if (r.width <= 1 || node.closest('.callout, .fly-layer, .build, .holo-layer, .sel-name, .ars-reward')) continue;
    const cs = getComputedStyle(node);
    const clipped = cs.overflowX !== 'visible';
    if (r.left < -1 || r.right > innerWidth + 1 || (!clipped && node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1)) {
      bad.push(`${node.tagName}.${node.className} "${node.textContent!.trim().slice(0, 40)}" ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
  }
  return bad;
});

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  expect.soft(await overflows(page), name).toEqual([]);
}

for (const [dev, use] of Object.entries(DEVICES)) {
  test.describe(dev, () => {
    test.use(use);
    test.setTimeout(120_000);

    test('start screen with daily, operation, Uncharted and update chip @shots', async ({ page }) => {
      const errs = await open(page, 'seed=3');
      await expect(page.getByTestId('op-start')).toBeVisible();
      // the update chip needs a second deployed build (p4-b-offline covers the real flow): unhide it for the review
      await page.evaluate(() => document.querySelector('[data-testid=pwa-update]')?.classList.remove('hidden'));
      await shot(page, `${dev}-start`);
      expect(errs).toEqual([]);
    });

    test('replay card, WATCH view and Rivals board @shots', async ({ page }) => {
      const errs = await open(page, `c=${fixture.code}`, `#r=${fixture.hash}`);
      await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
      await shot(page, `${dev}-replay-card`);
      await page.getByTestId('rivals-open').click();
      await expect(page.getByTestId('rivals-panel')).toBeVisible();
      await shot(page, `${dev}-rivals`);
      await page.keyboard.press('Escape');
      await page.getByTestId('replay-watch').click();
      await page.evaluate((t) => window.__game.advance(t / 120), fixture.tick);
      await page.waitForTimeout(2500);
      await shot(page, `${dev}-watch`);
      expect(errs).toEqual([]);
    });

    test('generated map mid-fight @shots', async ({ page }) => {
      const errs = await open(page, `map=gen&mapseed=${GEN_SEEDS[3]}&wave=9&seed=2&god&autoplay&money=6000&len=siege`);
      await page.evaluate(() => { window.__game.start(); window.__game.advance(20); });
      await page.waitForTimeout(6000);
      await page.screenshot({ path: `${OUT}/${dev}-uncharted-fight.png` });
      expect(errs).toEqual([]);
    });

    for (const locale of ['de-DE', 'ja-JP'] as const) {
      test.describe(locale, () => {
        test.use({ locale });
        test(`start and settings in ${locale} @shots`, async ({ page }) => {
          const lang = locale.slice(0, 2);
          await chooseAutoLanguage(page);
          const errs = await open(page, 'seed=3');
          await expect(page.locator('html')).toHaveAttribute('lang', lang);
          await shot(page, `${dev}-${lang}-start`);
          await page.getByTestId('settings-open-start').click();
          await expect(page.getByTestId('settings-panel')).toBeVisible();
          await shot(page, `${dev}-${lang}-settings`);
          expect(errs).toEqual([]);
        });
      });
    }
  });
}
