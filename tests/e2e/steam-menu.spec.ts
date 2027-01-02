// RELEASE_REVIEW_1 B1, pad only (deck project): pause → MENU → confirm → start screen → START; game over → MENU →
// start screen with the Arsenal reachable. Virtual pad (`__game.pad()`), sim advanced through the test hooks.
import { expect, test, type Page } from '@playwright/test';
import type { PadSnapshot } from '../../src/app/pad/types';
import { boot } from './helpers';

type Btn = keyof PadSnapshot['buttons'];
interface FocusInfo { scope: string | null; focused: string | null }

const frames = (page: Page, n = 2) =>
  page.evaluate((k) => new Promise<void>((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
async function tap(page: Page, b: Btn): Promise<void> {
  await page.evaluate((v) => window.__game.pad({ id: 'virtual', buttons: { [v]: 1 }, axes: {} }), b);
  await frames(page);
  await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: {}, axes: {} }));
  await frames(page);
}
const focusInfo = (page: Page) => page.evaluate(() => (window.__game as unknown as { focusInfo(): FocusInfo }).focusInfo());
const phase = (page: Page) => page.evaluate(() => window.__game.getState().phase);

/** D-pad `dir` until `id` has focus (at most 6 steps). */
async function padTo(page: Page, id: string, dir: Btn = 'right'): Promise<void> {
  for (let i = 0; i < 6; i++) {
    if ((await focusInfo(page)).focused === id) return;
    await tap(page, dir);
  }
  expect((await focusInfo(page)).focused).toBe(id);
}

test('pad only: pause MENU asks, LEAVE RUN reaches the start screen; result MENU reaches it too', async ({ page }) => {
  const errs = await boot(page, 'deck&seed=5&difficulty=scorched&length=skirmish');
  await tap(page, 'a');
  await expect.poll(() => phase(page)).toBe('countdown');
  await page.evaluate(() => window.__game.advance(40));
  expect(await phase(page)).toBe('playing');

  await tap(page, 'menu');
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('resume-button');
  await padTo(page, 'pause-menu-button');
  await tap(page, 'a');
  await expect(page.getByTestId('menu-confirm')).toBeVisible();
  expect((await focusInfo(page)).focused).toBe('menu-confirm-stay');
  await padTo(page, 'menu-confirm-leave');
  await tap(page, 'a');
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).scope).toBe('start');
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('start-button');

  await tap(page, 'a');
  await expect.poll(() => phase(page)).toBe('countdown');
  for (let i = 0; i < 40 && (await phase(page)) !== 'lost'; i++) await page.evaluate(() => window.__game.advance(20));
  await expect(page.getByTestId('retry-button')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('retry-button'); // RETRY stays first
  await padTo(page, 'over-menu-button');
  await tap(page, 'a');
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).scope).toBe('start');
  const targets = await page.evaluate(() => (window.__game as unknown as { focusTargets(): (string | null)[] }).focusTargets());
  expect(targets).toContain('arsenal-open');

  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
