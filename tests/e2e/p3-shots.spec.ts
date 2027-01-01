// Phase 3 screenshot review (PHASE3 integration step 5). Runs only with SHOTS=1 (chromium project):
//   SHOTS=1 npx playwright test p3-shots.spec.ts --project=chromium
// Writes docs/screenshots/phase3/<device>-<scene>.png for desktop, iPhone 15 and Pixel 7: each map mid-fight, the Sand
// Colossus on Glasspan and Twin Maw, the Gauntlet boon draft, the Arsenal and the start-screen map strip. Effects on.
import { devices, expect, test, type Page } from '@playwright/test';
import { botTick, createBot } from '../../src/sim/bot';
import { continueEndless } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';

const OUT = 'docs/screenshots/phase3';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  iphone: strip(devices['iPhone 15']),
  pixel: strip(devices['Pixel 7']),
} as const;

test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');

async function open(page: Page, query: string): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`/?${query}&mute&test`);
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  return errs;
}

/** An endless Scar state with the Gauntlet draft open (greedy bot wins Skirmish Recruit, then plays on). */
function draftState(): string {
  const s = createGame({ seed: 4, length: 'skirmish', difficulty: 'recruit' });
  const bot = createBot();
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won'; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  if (s.phase !== 'won' || !continueEndless(s).ok) throw new Error('bot did not win Skirmish Recruit');
  for (let i = 0; i < 60 * 3600 && !s.draft; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  if (!s.draft) throw new Error('no draft');
  return serialize(s);
}

for (const [dev, use] of Object.entries(DEVICES)) {
  test.describe(dev, () => {
    test.use(use);
    test.setTimeout(120_000);

    for (const map of ['scar', 'glasspan', 'twinmaw'] as const) {
      test(`${map} mid-fight @shots`, async ({ page }) => {
        const errs = await open(page, `map=${map}&wave=13&seed=2&god&autoplay&money=6000&len=siege`);
        await page.evaluate(() => { window.__game.start(); window.__game.advance(20); });
        await page.waitForTimeout(6000);
        await page.screenshot({ path: `${OUT}/${dev}-${map}-fight.png` });
        expect(errs).toEqual([]);
      });
    }

    for (const map of ['glasspan', 'twinmaw'] as const) {
      test(`${map} colossus @shots`, async ({ page }) => {
        const errs = await open(page, `map=${map}&wave=20&seed=1&god&autoplay&money=30000&len=siege`);
        await page.evaluate(() => { window.__game.start(); window.__game.advance(4); window.__game.callNextWave(); window.__game.advance(14); });
        await page.waitForTimeout(3500);
        await page.screenshot({ path: `${OUT}/${dev}-${map}-colossus.png` });
        expect(errs).toEqual([]);
      });
    }

    test('boon draft @shots', async ({ page }) => {
      const save = { v: 1, savedAt: 1, wave: 0, runKey: 'scar:skirmish:recruit', state: draftState() };
      await page.addInitScript((doc) => {
        if (localStorage.getItem('sunscar.profile.v1')) return;
        localStorage.setItem('sunscar.profile.v1', doc);
      }, JSON.stringify({ v: 1, slices: { run: { v: 1, d: save } } }));
      const errs = await open(page, 'resume=1');
      await page.getByTestId('continue-run').click();
      await page.evaluate(() => window.__game.pause(false));
      await expect(page.getByTestId('draft-card-3')).toBeVisible();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/${dev}-draft.png` });
      expect(errs).toEqual([]);
    });

    test('arsenal and map strip @shots', async ({ page }) => {
      const errs = await open(page, 'seed=3');
      await page.evaluate(() => (window.__game as unknown as { grantCores(n: number): boolean }).grantCores(900));
      await page.getByTestId('arsenal-open').click();
      await expect(page.getByTestId('arsenal-panel')).toBeVisible();
      await page.getByTestId('unlock-glasspan').click();
      await page.getByTestId('unlock-twinmaw').click();
      await page.getByTestId('unlock-rail').click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/${dev}-arsenal.png` });
      await page.getByTestId('arsenal-close').click();
      await page.getByTestId('select-map-twinmaw').click();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${OUT}/${dev}-start-maps.png` });
      expect(errs).toEqual([]);
    });
  });
}
