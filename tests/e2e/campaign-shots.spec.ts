// 1.3.0 integration walk (docs/tech/CAMPAIGN.md §9.8 items 2 and 4). Runs only with SHOTS=1 (chromium project):
//   SHOTS=1 npx playwright test campaign-shots.spec.ts --project=chromium
// A player's path through the real UI on a fresh profile: start screen → CAMPAIGN → mission 1 → win → stars → NEXT …
// through mission 9 → the unlock → the three reward maps from the map strip. Each mission is won by replaying, tick for
// tick, the greedy bot's commands recorded in Node on the same mission config (missions are fixed-seed, so the page
// plays the identical run). Writes docs/screenshots/campaign/walk-<device>-<scene>.png on desktop 1280×720, iPhone 15
// portrait and the Deck (1280×800, ?deck).
import { devices, expect, test, type Page } from '@playwright/test';
import type { MissionId } from '../../src/sim/ids';
import { missionBotLog, playMissionLog } from './missionBot';

const OUT = 'docs/screenshots/campaign';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const DEVICES = {
  desktop: { use: { viewport: { width: 1280, height: 720 } }, query: '' },
  iphone: { use: strip(devices['iPhone 15']), query: '' },
  deck: { use: { viewport: { width: 1280, height: 800 } }, query: 'deck' },
} as const;
const MAIN: MissionId[] = ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09'];

test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');

/** Give the renderer a few real frames on the paused state, then shoot. */
async function shot(page: Page, dev: string, name: string): Promise<void> {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/walk-${dev}-${name}.png` });
}

const noPageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);

for (const [dev, cfg] of Object.entries(DEVICES)) {
  test.describe(dev, () => {
    test.use(cfg.use);
    test.setTimeout(600_000);

    test(`campaign walk m01 → m09, unlock, reward maps @shots`, async ({ page }) => {
      const errs: string[] = [];
      page.on('pageerror', (e) => errs.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      await page.goto(`/?${cfg.query ? `${cfg.query}&` : ''}mute&test`);
      await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 15_000 }).toBe(true);
      await shot(page, dev, '00-start');
      await expect(page.getByTestId('campaign-button')).toBeVisible();
      expect(await noPageScroll(page)).toBeLessThanOrEqual(0);
      await page.getByTestId('campaign-button').click();
      await expect(page.getByTestId('campaign-layer')).toBeVisible();
      await shot(page, dev, '01-campaign-empty');
      await expect(page.getByTestId('mission-start')).toBeVisible();

      const stars: Record<string, number> = {};
      for (const [n, id] of MAIN.entries()) {
        const log = missionBotLog(id);
        // the real button, clicked and the loop paused in one task, so the run waits at tick 0 for the bot's commands
        const button = n === 0 ? 'mission-start' : 'next-button';
        await expect(page.getByTestId(button)).toBeVisible();
        await page.evaluate((b) => {
          document.querySelector<HTMLButtonElement>(`[data-testid="${b}"]`)!.click();
          window.__game.pause(true);
        }, button);
        const s0 = await page.evaluate(() => window.__game.getState());
        expect(s0.mission?.id, `NEXT opens ${id}`).toBe(id);
        expect(s0.tick, `${id} starts at tick 0`).toBe(0);
        const half = Math.floor(log.length / 2);
        const mid = await playMissionLog(page, log, 0, half);
        expect(mid.phase).not.toBe('lost');
        if (n === 0 || n === 4 || n === 8) {
          // the run stays paused (the bot's ticks must not drift): hide the pause screen for the goal-chip shot
          // and bring the HUD forward as it stands in a live run
          await page.evaluate(() => {
            const st = document.createElement('style');
            st.id = 'hide-pause';
            st.textContent = '.screen.pause { visibility: hidden !important; }';
            document.head.append(st);
            document.body.classList.remove('in-screen');
          });
          await shot(page, dev, `1${n}-${id}-chips`);
          await page.evaluate(() => { document.getElementById('hide-pause')?.remove(); document.body.classList.add('in-screen'); });
          await expect(page.getByTestId('goal-chip-0')).toBeVisible();
        }
        const end = await playMissionLog(page, log, mid.next, log.length);
        expect(end.failed + mid.failed, `${id}: every bot command applies in the page`).toBe(0);
        expect(end.phase, `${id} won`).toBe('won');
        await page.evaluate(() => window.__game.pause(false)); // a player is not paused when the last wave dies
        await expect(page.getByTestId('mission-stars')).toBeVisible();
        stars[id] = (await page.evaluate(() => window.__game.getState().mission))!.stars;
        await expect(page.getByTestId('next-button')).toBeVisible();
        if (n === 0 || n === 4 || n === 8) {
          await page.waitForTimeout(1800); // the star stamps
          await shot(page, dev, `2${n}-${id}-result`);
        }
      }
      const data = await page.evaluate(() => window.__game.campaign());
      for (const id of MAIN) expect(data.best[id]?.stars, id).toBe(stars[id]);
      expect(data.done).toBe(true);

      // after mission 9 NEXT opens the campaign screen, finished
      await page.getByTestId('next-button').click();
      await expect(page.getByTestId('campaign-layer')).toBeVisible();
      await expect(page.getByTestId('map-card-mirror')).toBeEnabled();
      await shot(page, dev, '30-campaign-finished');

      // the three reward maps: a card picks the map and returns to the start screen; then the strip entries
      await page.getByTestId('map-card-mirror').click();
      await expect(page.getByTestId('campaign-layer')).toBeHidden();
      await expect(page.getByTestId('select-map-mirror')).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByTestId('map-teaser')).toBeHidden();
      await shot(page, dev, '31-strip-unlocked');
      const MECH = { mirror: 'beam', terraces: 'vents', veinfall: 'veins' } as const;
      for (const map of ['mirror', 'terraces', 'veinfall'] as const) {
        const entry = page.getByTestId(`select-map-${map}`);
        await entry.scrollIntoViewIfNeeded();
        await entry.click();
        await page.getByTestId('start-button').click();
        await expect.poll(() => page.evaluate(() => window.__game.getState().mech?.kind)).toBe(MECH[map]);
        await page.evaluate(() => { const g = window.__game; g.callNextWave(); g.advance(12); });
        await page.waitForTimeout(1200);
        await shot(page, dev, `4-${map}`);
        await page.evaluate(() => window.__game.pause(true));
        await page.getByTestId('pause-menu-button').click();
        // MENU autosaves the run (no question) or asks once when it cannot; leave either way
        const leave = page.getByTestId('menu-confirm-leave');
        await page.waitForTimeout(500);
        if (await leave.isVisible()) await leave.click();
        await expect(page.getByTestId('start-button')).toBeVisible();
      }
      console.log(`[walk ${dev}] stars`, JSON.stringify(stars));
      expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
      expect(errs).toEqual([]);
    });
  });
}
