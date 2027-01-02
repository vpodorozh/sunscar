// CAMPAIGN §6 (project `deck`): pad only, start screen → CAMPAIGN → node → START → pause → MENU, and B closes the
// screen. No page scroll at 1280×800 and no campaign text under 14 screen px.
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
async function padTo(page: Page, id: string, dirs: Btn[]): Promise<void> {
  for (const d of dirs) {
    if ((await focusInfo(page)).focused === id) return;
    await tap(page, d);
  }
  expect((await focusInfo(page)).focused).toBe(id);
}

test('pad only: CAMPAIGN → node → START → pause → MENU; d-pad reaches the side node; B goes back', async ({ page }) => {
  const errs = await boot(page, 'deck&seed=5');
  await page.evaluate(() => window.__game.campaign({ best: Object.fromEntries(['m01', 'm02', 'm03', 'm04', 'm05'].map((id) => [id, { stars: 2, mask: 1 }])) }));
  await tap(page, 'right'); // first pad input places focus on START
  await padTo(page, 'campaign-button', ['right', 'right']);
  await tap(page, 'a');
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).scope).toBe('campaign');
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('mission-start');
  await padTo(page, 'mission-node-m05', ['left', 'right', 'right', 'right', 'right', 'right', 'right']);
  await tap(page, 'down');
  expect((await focusInfo(page)).focused).toBe('mission-node-s01');

  const small = await page.evaluate(() => {
    const small: string[] = [];
    const w = document.createTreeWalker(document.querySelector('.campaign-layer')!, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      const n = t.parentElement!;
      if (!t.textContent!.trim() || !n.checkVisibility()) continue;
      let z = 1;
      for (let e: Element | null = n; e; e = e.parentElement) z *= Number(getComputedStyle(e).zoom) || 1;
      const px = parseFloat(getComputedStyle(n).fontSize) * z;
      if (px < 14) small.push(`${t.textContent} ${px}`);
    }
    return small;
  });
  expect(small).toEqual([]);
  const over = await page.evaluate(() => {
    const s = document.querySelector('.campaign-layer')!;
    return [document.documentElement.scrollHeight - innerHeight, s.scrollHeight - s.clientHeight];
  });
  expect(over).toEqual([0, 0]);
  await expect(page.getByTestId('mission-start')).toBeInViewport({ ratio: 1 });
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/deck-select.png` });

  await tap(page, 'b');
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  await expect.poll(async () => (await focusInfo(page)).scope).toBe('start');
  await padTo(page, 'campaign-button', ['up', 'right', 'down', 'right']);
  await tap(page, 'a');
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('mission-start');
  await tap(page, 'a');
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  await expect(page.getByTestId('goal-chip-0')).toBeVisible();
  await page.evaluate(() => { window.__game.start(); window.__game.advance(8); });
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/deck-run.png` });
  await tap(page, 'menu');
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await padTo(page, 'pause-menu-button', ['right', 'right', 'right', 'down', 'right']);
  await tap(page, 'a');
  if (await page.getByTestId('menu-confirm').isVisible()) { // a barely started run leaves without asking
    await padTo(page, 'menu-confirm-leave', ['right', 'down']);
    await tap(page, 'a');
  }
  await expect(page.getByTestId('start-button')).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/deck-start.png` });
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
