// P3-A maps: buy Glasspan / Twin Maw in the Arsenal, pick them on the select strip, START renders the new world
// without errors and the default framing sits inside the zoom clamp; a Twin Maw one-sided storm wave runs.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

type W = { __world: { rebuild(): void; geometries(): number; mapId(): string } };
const grant = (page: Page, n: number) => page.evaluate((k) => (window.__game as unknown as { grantCores(n: number): boolean }).grantCores(k), n);
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);
const MIN_DIST = 35;

test('buy both maps, switch on the select strip: each renders, fits the camera, plays', async ({ page }) => {
  const errs = await boot(page, 'seed=5');
  // locked maps are not on the strip until bought
  await expect(page.getByTestId('select-map-glasspan')).toBeHidden();
  expect(await grant(page, 400)).toBe(true);
  await page.getByTestId('arsenal-open').click();
  await page.getByTestId('unlock-glasspan').click();
  await page.getByTestId('unlock-twinmaw').click();
  await page.getByTestId('arsenal-close').click();

  for (const [map, pads] of [['glasspan', 14], ['twinmaw', 24], ['scar', 22]] as const) {
    await page.getByTestId(`select-map-${map}`).click();
    await expect(page.getByTestId(`select-map-${map}`)).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('start-button').click();
    await frames(page, 10);
    const s = await page.evaluate(() => window.__game.getState());
    expect(s.pads).toHaveLength(pads);
    expect(await page.evaluate(() => (window as unknown as W).__world.mapId())).toBe(map);
    const cam = await page.evaluate(() => window.__game.camera());
    expect(cam.distance).toBeGreaterThanOrEqual(MIN_DIST);
    expect(cam.distance).toBeLessThanOrEqual(140); // the map hull fits without an extreme pull-back (Scar ≈ 105)
    // a real click builds on the first pad
    await page.getByTestId('build-pulse').click();
    const p = await page.evaluate(() => window.__game.padScreenPos(0));
    expect(p.x).toBeGreaterThan(0);
    expect(p.y).toBeGreaterThan(0);
    await page.mouse.click(p.x, p.y);
    expect((await page.evaluate(() => window.__game.getState())).turrets.some((t) => t.padId === 0)).toBe(true);
    // back to the start screen for the next map
    await page.evaluate(() => window.__game.advance(900));
    await expect(page.getByTestId('retry-button')).toBeVisible();
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true)).toBe(true);
  }
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('Twin Maw storm wave (one-sided storm) renders and plays without errors', async ({ page }) => {
  const errs = await boot(page, 'map=twinmaw&wave=7&seed=2&god');
  await page.getByTestId('start-button').click();
  await page.evaluate(() => window.__game.advance(20));
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.wave).toBe(7);
  expect(s.storm).toBe(true);
  await frames(page, 30);
  expect(await page.evaluate(() => (window as unknown as W).__world.mapId())).toBe('twinmaw');
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('Glasspan late wave renders under load without errors', async ({ page }) => {
  const errs = await boot(page, 'map=glasspan&wave=10&seed=3&god&autoplay&speed=4');
  await expect.poll(() => page.evaluate(() => window.__game.getState().wave), { timeout: 15_000 }).toBeGreaterThanOrEqual(10);
  await page.waitForTimeout(4000);
  expect((await page.evaluate(() => window.__game.getState())).wave).toBeGreaterThanOrEqual(10);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});
