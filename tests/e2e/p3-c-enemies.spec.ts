// P3-C: the four new enemies in endless. Seed 1's wave 21 on The Scar rolls all of them (jammer, bulwark, burrower,
// splitter: see generateEndlessWave); the preview shows their glyphs, and the bot kills the wave with their models,
// death effects and sounds running, without console errors.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const P3C = ['splitter', 'jammer', 'burrower', 'bulwark'];

const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

test('wave preview lists the new enemies with their glyphs', async ({ page }) => {
  const errs = await boot(page, '?seed=1&wave=21&god');
  await page.evaluate(() => window.__game.start());
  await frames(page, 5);
  for (const t of P3C) {
    const icon = page.locator(`.wprev [data-enemy="${t}"] svg`);
    await expect(icon).toHaveCount(1);
  }
  expect(errs).toEqual([]);
});

test('endless wave 21: all four spawn, die and clear the wave without errors', async ({ page }) => {
  test.setTimeout(150_000);
  const errs = await boot(page, '?seed=1&wave=21&god&autoplay');
  let s = await page.evaluate(() => window.__game.getState());
  // P3-F: the Scar insertions raise the wave-21 start money, so the bot's build (and the clear time) shifted: 200 s cap
  for (let i = 0; i < 100 && s.stats.wavesCleared < 1; i++) {
    s = await page.evaluate(() => window.__game.advance(2));
    await frames(page, 2); // render the live wave between chunks (models, parts, fx)
  }
  expect(s.endless).toBe(true);
  expect(s.stats.wavesCleared).toBeGreaterThanOrEqual(1);
  // splitter children add spawns beyond the table counts; every spawn of the wave was resolved
  expect(s.stats.kills).toBeGreaterThan(40);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});
