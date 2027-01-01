import { expect, test } from '@playwright/test';
import { boot } from './helpers';

test('boot, start via UI, place turret with real input', async ({ page }) => {
  const errs = await boot(page, '?seed=1');
  await expect(page.locator('canvas#game')).toBeVisible();
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('menu');
  await page.getByTestId('start-button').click();
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('countdown');
  await expect(page.getByTestId('hud-money')).toHaveText('250');
  await page.getByTestId('build-pulse').click();
  const p = await page.evaluate(() => window.__game.padScreenPos(17));
  await page.mouse.click(p.x, p.y);
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.turrets).toHaveLength(1);
  expect(s.turrets[0]).toMatchObject({ padId: 17, type: 'pulse' });
  await expect(page.getByTestId('hud-money')).toHaveText('150');
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('enemies spawn and die; defeat and retry', async ({ page }) => {
  const errs = await boot(page, '?seed=1&autostart');
  expect(await page.evaluate(() => window.__game.placeTurret(17, 'pulse'))).toEqual({ ok: true });
  expect(await page.evaluate(() => window.__game.placeTurret(17, 'pulse'))).toEqual({ ok: false, reason: 'occupied' });
  await page.evaluate(() => window.__game.placeTurret(15, 'pulse'));
  const s = await page.evaluate(() => window.__game.advance(60));
  expect(s.stats.spawned).toBeGreaterThanOrEqual(10);
  expect(s.stats.kills).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId('hud-money')).toHaveText(String(s.money));
  await page.evaluate(() => { for (const t of window.__game.getState().turrets) window.__game.sellTurret(t.id); });
  const end = await page.evaluate(() => window.__game.advance(600));
  expect(end.phase).toBe('lost');
  await expect(page.getByTestId('gameover')).toBeVisible();
  await page.getByTestId('retry-button').click();
  const r = await page.evaluate(() => window.__game.getState());
  expect(['menu', 'countdown']).toContain(r.phase);
  expect(r.money).toBe(250);
  expect(r.coreHp).toBe(20);
  expect(r.turrets).toHaveLength(0);
  expect(errs).toEqual([]);
});

test('select, upgrade, branch, sell via panel', async ({ page }) => {
  // stasis deals no damage, so no bounties change money while we click
  const errs = await boot(page, '?seed=1&autostart&money=2000&god');
  await page.evaluate(() => window.__game.placeTurret(17, 'stasis'));
  const p = await page.evaluate(() => window.__game.padScreenPos(17));
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('turret-panel')).toBeVisible();
  await page.getByTestId('upgrade-button').click();
  await page.getByTestId('upgrade-button').click();
  expect(await page.evaluate(() => window.__game.getState().turrets[0]!.level)).toBe(3);
  await page.getByTestId('upgrade-button').click();
  await page.getByTestId('branch-a').click();
  expect(await page.evaluate(() => window.__game.getState().turrets[0]!.level)).toBe(4);
  await expect(page.getByTestId('turret-panel')).toContainText('L4');
  const refund = Number(await page.getByTestId('sell-value').textContent());
  const before = await page.evaluate(() => window.__game.getState().money);
  await page.getByTestId('sell-button').click();
  const after = await page.evaluate(() => window.__game.getState());
  expect(after.turrets).toHaveLength(0);
  expect(after.money).toBe(before + refund);
  expect(errs).toEqual([]);
});

test('target mode: no panel row; T cycles it and the HUD names the new mode', async ({ page }) => {
  const errs = await boot(page, '?seed=1&autostart&money=2000&god');
  await page.evaluate(() => window.__game.placeTurret(17, 'pulse'));
  const p = await page.evaluate(() => window.__game.padScreenPos(17));
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('turret-panel')).toBeVisible();
  await expect(page.locator('#turret-panel .modes, #turret-panel [data-act="mode"]')).toHaveCount(0);
  const mode = () => page.evaluate(() => window.__game.getState().turrets[0]!.mode);
  expect(await mode()).toBe('first');
  await page.keyboard.press('t');
  await expect.poll(mode).toBe('last');
  await expect(page.locator('#hud .callout')).toHaveText('TARGET: LAST');
  await page.keyboard.press('t');
  await expect.poll(mode).toBe('strongest');
  await expect(page.locator('#hud .callout')).toHaveText('TARGET: STRONGEST');
  expect(errs).toEqual([]);
});

test('autoplay soak reaches wave 6 and renders', async ({ page }) => {
  const errs = await boot(page, '?seed=1&autostart&autoplay&speed=8');
  await expect.poll(() => page.evaluate(() => window.__game.getState().wave), { timeout: 90_000 }).toBeGreaterThanOrEqual(6);
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.enemiesAlive).toBeLessThanOrEqual(350);
  expect((await page.evaluate(() => window.__game.perf())).drawCalls).toBeGreaterThan(0);
  expect(errs).toEqual([]);
});

test('pause and speed keys', async ({ page }) => {
  await boot(page, '?seed=1&autostart');
  await page.locator('canvas#game').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('p');
  expect(await page.evaluate(() => window.__game.getState().paused)).toBe(true);
  const t0 = await page.evaluate(() => window.__game.getState().time);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__game.getState().time)).toBe(t0);
  await page.keyboard.press('p');
  expect(await page.evaluate(() => window.__game.getState().paused)).toBe(false);
  await page.keyboard.press('f');
  expect(await page.evaluate(() => window.__game.getState().speed)).toBe(2);
});
