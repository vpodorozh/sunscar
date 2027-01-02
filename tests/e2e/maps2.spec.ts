// MAPS2: the three mechanic maps in the real app. Mirage Hollow is free on the strip, the Wadi and Nightbloom are
// bought in the Arsenal; each START renders without errors. Nightbloom's GATE button, the G key and the pad chord
// (LT + A; LT + Y is the Fortress Works panel since 1.1.0) toggle the sand gate; the Wadi's flood chip counts down and the wave preview tags flood waves; a turret on
// a Mirage grove pad shows its grove row.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

type W = { __world: { mapId(): string } };
const grant = (page: Page, n: number) => page.evaluate((k) => (window.__game as unknown as { grantCores(n: number): boolean }).grantCores(k), n);
const mech = (page: Page) => page.evaluate(() => window.__game.getState().mech as Record<string, unknown> | null);
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

test('strip: Mirage free, Wadi and Nightbloom bought; each map starts and renders', async ({ page }) => {
  const errs = await boot(page, 'seed=5');
  await expect(page.getByTestId('select-map-mirage')).toBeVisible();
  await expect(page.getByTestId('select-map-wadi')).toBeHidden();
  expect(await grant(page, 600)).toBe(true);
  await page.getByTestId('arsenal-open').click();
  await page.getByTestId('unlock-wadi').click();
  await page.getByTestId('unlock-nightbloom').click();
  await page.getByTestId('arsenal-close').click();
  for (const map of ['mirage', 'wadi', 'nightbloom'] as const) {
    await page.getByTestId(`select-map-${map}`).click();
    await expect(page.getByTestId(`select-map-${map}`)).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('start-button').click();
    await frames(page, 10);
    expect(await page.evaluate(() => (window as unknown as W).__world.mapId())).toBe(map);
    expect((await mech(page))?.kind).toBe(map === 'mirage' ? 'grove' : map === 'wadi' ? 'flood' : 'gates');
    await page.evaluate(() => window.__game.advance(3));
    await page.goto('/?seed=5&mute&nofx&test'); // back to the start screen (the profile keeps the unlocks)
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true)).toBe(true);
  }
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('Nightbloom: GATE button, G key and LT + A toggle the gate; LT + Y opens the fortress, not the gate', async ({ page }) => {
  const errs = await boot(page, 'map=nightbloom&seed=3&god');
  await page.evaluate(() => window.__game.start());
  const btn = page.getByTestId('ability-gate');
  await expect(btn).toBeVisible();
  expect((await mech(page))!.open).toBe(1);
  await btn.click();
  expect((await mech(page))!.open).toBe(0);
  await expect(btn).toHaveAttribute('data-open', 'north');
  await page.keyboard.press('KeyG'); // cooling down: refused
  expect((await mech(page))!.open).toBe(0);
  await page.evaluate(() => window.__game.advance(6.2));
  await page.keyboard.press('KeyG');
  expect((await mech(page))!.open).toBe(1);
  await expect(btn).toHaveAttribute('data-open', 'south');
  await page.evaluate(() => window.__game.advance(6.2));
  const chord = async (b: 'a' | 'y') => {
    await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: { lt: 1 }, axes: {} }));
    await frames(page, 3);
    await page.evaluate((k) => window.__game.pad({ id: 'virtual', buttons: { lt: 1, [k]: 1 }, axes: {} }), b);
    await frames(page, 3);
    await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: {}, axes: {} }));
    await frames(page, 2);
  };
  // LT + Y belongs to Fortress Works: the panel opens, the gate stays, Overcharge stays off
  await chord('y');
  await expect(page.getByTestId('fort-panel')).toBeVisible();
  expect((await mech(page))!.open).toBe(1);
  expect(await page.evaluate(() => window.__game.getState().abilities.overcharge.active)).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fort-panel')).toBeHidden();
  // pad chord: hold LT, press A
  await chord('a');
  expect((await mech(page))!.open).toBe(0);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('Drowned Wadi: the wave preview tags a flood wave and the chip counts the flood down', async ({ page }) => {
  const errs = await boot(page, 'map=wadi&seed=2&god&wave=3');
  await page.evaluate(() => window.__game.start());
  await expect(page.getByTestId('flood-tag')).toBeVisible(); // wave 3 is a flood wave
  const chip = page.getByTestId('flood-chip');
  await expect(chip).toBeHidden();
  // advance into the warning (flood delay after the wave starts)
  await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 200; i++) { const s = g.advance(0.25); if ((s.mech as { phase: number }).phase === 1) break; }
  });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText(/^FLOOD 0:0\d$/);
  await page.evaluate(() => {
    const g = window.__game;
    for (let i = 0; i < 200; i++) { const s = g.advance(0.25); if ((s.mech as { phase: number }).phase === 3) break; }
  });
  await expect(chip).toHaveText(/^FLOODED 0:\d\d$/);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('Mirage Hollow: a grove pad turret shows its grove row in the turret panel', async ({ page }) => {
  const errs = await boot(page, 'map=mirage&seed=2&god&money=2000');
  await page.evaluate(() => window.__game.start());
  const pad = 12; // a grove pad near the centre (mirage.ts mechanic.pads)
  expect((await page.evaluate((p) => window.__game.placeTurret(p, 'pulse'), pad)).ok).toBe(true);
  const pos = await page.evaluate((p) => window.__game.padScreenPos(p), pad);
  await page.mouse.move(pos.x, pos.y);
  await page.waitForTimeout(150);
  await page.mouse.click(pos.x, pos.y);
  await expect(page.getByTestId('turret-panel')).toBeVisible();
  await expect(page.getByTestId('mech-row')).toHaveText(/^GROVE 0\/5 · \+0% DMG$/);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
