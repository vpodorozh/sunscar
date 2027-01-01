// P3-E: the Sand Colossus finale on Glasspan. The wave preview shows its glyph; the bot fights the boss wave for 60 s of
// sim time with the model, parts, plate breaks, pods, fx and sounds rendering between chunks, without console errors.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

test('wave preview shows the Sand Colossus glyph on the Glasspan finale', async ({ page }) => {
  const errs = await boot(page, '?seed=1&map=glasspan&len=siege&wave=20&god');
  await page.evaluate(() => window.__game.start());
  await frames(page, 5);
  await expect(page.locator('.wprev [data-enemy="colossus"] svg')).toHaveCount(1);
  expect(errs).toEqual([]);
});

test('Glasspan wave 20: the colossus fight runs 60 s without errors', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await boot(page, '?seed=1&map=glasspan&len=siege&wave=20&money=30000&god&autoplay');
  let s = await page.evaluate(() => window.__game.getState());
  for (let i = 0; i < 20; i++) { // fast-forward in chunks, rendering the live fight in between
    s = await page.evaluate(() => window.__game.advance(2));
    await frames(page, 3);
  }
  // then real frames at speed 4, so plate breaks, pod launches and their fx / sounds run through the renderer
  await page.evaluate(() => window.__game.setSpeed(4));
  await page.waitForTimeout(8000);
  s = await page.evaluate(() => window.__game.getState());
  expect(s.wave).toBe(20);
  expect(['playing', 'won']).toContain(s.phase);
  expect(s.stats.kills).toBeGreaterThan(10);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});
