// P2-A render smoke: the map rebuild path (World.setMap) runs scar → scar without leaking GPU geometries, and the
// game keeps working afterwards (pads pickable, turret placed with real input).
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

type W = { __world: { rebuild(): void; geometries(): number; mapId(): string } };

const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

test('world rebuild scar → scar: no geometry leak, pads still work', async ({ page }) => {
  const errs = await boot(page, '?seed=1');
  await frames(page, 10);
  expect(await page.evaluate(() => (window as unknown as W).__world.mapId())).toBe('scar');
  const baseline = await page.evaluate(() => (window as unknown as W).__world.geometries());
  expect(baseline).toBeGreaterThan(5);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as unknown as W).__world.rebuild());
    await frames(page, 5);
  }
  const after = await page.evaluate(() => (window as unknown as W).__world.geometries());
  expect(Math.abs(after - baseline)).toBeLessThanOrEqual(2);

  await page.getByTestId('start-button').click();
  await page.getByTestId('build-pulse').click();
  const p = await page.evaluate(() => window.__game.padScreenPos(17));
  await page.mouse.click(p.x, p.y);
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.turrets).toMatchObject([{ padId: 17, type: 'pulse' }]);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('phase-2 params parse without changing the default run', async ({ page }) => {
  const errs = await boot(page, '?seed=3&map=scar&len=siege&diff=veteran&mut=bogus');
  const s = await page.evaluate(() => window.__game.getState());
  expect(s).toMatchObject({ phase: 'menu', seed: 3, money: 250, coreHp: 20 });
  expect(s.pads).toHaveLength(22);
  expect(errs).toEqual([]);
});
