// P4-F Shifting Sands: the UNCHARTED entry on the select strip plays a generated map; a `?mapseed=` link pins one; a
// new seed rebuilds the world (terrain, pads, camera) and the run plays without errors.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

type W = { __world: { mapId(): string; mapKey(): string } };
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);
const worldKey = (page: Page) => page.evaluate(() => (window as unknown as W).__world.mapKey());

test('UNCHARTED on the select strip plays a generated map that renders and fits the camera', async ({ page }) => {
  const errs = await boot(page, 'seed=3');
  const btn = page.getByTestId('select-map-gen');
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(btn).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('start-button').click();
  await frames(page, 10);
  const key = await worldKey(page);
  expect(key).toMatch(/^gen:\d+$/);
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.pads.length).toBeGreaterThanOrEqual(14);
  const cam = await page.evaluate(() => window.__game.camera());
  expect(cam.distance).toBeLessThanOrEqual(140);
  // a real click builds on a pad of the generated map
  await page.getByTestId('build-pulse').click();
  const p = await page.evaluate(() => window.__game.padScreenPos(0));
  await page.mouse.click(p.x, p.y);
  expect((await page.evaluate(() => window.__game.getState())).turrets.some((t) => t.padId === 0)).toBe(true);
  await page.evaluate(() => window.__game.advance(30));
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('a ?mapseed= link pins the generated map; another seed is another world', async ({ page }) => {
  const errs = await boot(page, 'map=gen&mapseed=12345&seed=1');
  await frames(page, 5);
  expect(await worldKey(page)).toBe('gen:12345');
  const a = await page.evaluate(() => window.__game.getState().pads.map((q) => `${q.x},${q.z}`).join(' '));
  await page.goto(page.url().replace('mapseed=12345', 'mapseed=777'));
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true)).toBe(true);
  await frames(page, 5);
  expect(await worldKey(page)).toBe('gen:777');
  const b = await page.evaluate(() => window.__game.getState().pads.map((q) => `${q.x},${q.z}`).join(' '));
  expect(b).not.toBe(a);
  await page.getByTestId('start-button').click();
  await page.evaluate(() => window.__game.advance(40));
  expect((await page.evaluate(() => window.__game.getState())).phase).toBe('playing');
  expect(errs).toEqual([]);
});
