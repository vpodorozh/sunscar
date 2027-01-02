// CAMPAIGN package D: Veinfall in the real app (the campaign lock is bypassed with ?map=, as links do). The map starts,
// renders with no console error and survives three world rebuilds; a turret on a vein pad earns the bonus (mech.left
// falls, mech.paid rises) and its turret panel shows the vein row.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

type W = { __world: { rebuild(): void; mapId(): string } };
type Veins = { kind: string; left: number[]; paid: number };
const mech = (page: Page) => page.evaluate(() => window.__game.getState().mech as unknown as Veins | null);
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

test('Veinfall starts, renders and survives three rebuilds', async ({ page }) => {
  const errs = await boot(page, 'map=veinfall&seed=4');
  await page.getByTestId('start-button').click();
  await frames(page, 10);
  expect(await page.evaluate(() => (window as unknown as W).__world.mapId())).toBe('veinfall');
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.pads).toHaveLength(21);
  expect((await mech(page))?.kind).toBe('veins');
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as unknown as W).__world.rebuild());
    await frames(page, 4);
  }
  await page.evaluate(() => window.__game.advance(8));
  await frames(page, 10);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('a vein pays: mech.left falls, mech.paid rises, the panel shows the vein row', async ({ page }) => {
  const errs = await boot(page, 'map=veinfall&seed=2&god&money=3000');
  await page.evaluate(() => window.__game.start());
  const pad = 5; // vein pad on lane B's approach (veinfall.ts mechanic.pads index 3)
  expect((await page.evaluate((p) => window.__game.placeTurret(p, 'pulse'), pad)).ok).toBe(true);
  await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 240; i++) { const s = g.advance(0.25); if (((s.mech as unknown as Veins).paid ?? 0) > 0) break; }
  });
  const m = (await mech(page))!;
  expect(m.paid).toBeGreaterThan(0);
  expect(m.left[3]).toBeLessThan(500);
  expect(m.left[3]! + m.paid).toBe(500);
  await frames(page, 6);
  const pos = await page.evaluate((p) => window.__game.padScreenPos(p), pad);
  await page.mouse.move(pos.x, pos.y);
  await page.waitForTimeout(150);
  await page.mouse.click(pos.x, pos.y);
  await expect(page.getByTestId('turret-panel')).toBeVisible();
  await expect(page.getByTestId('mech-row')).toHaveText(/^VEIN \d{1,3} ◆$/);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
