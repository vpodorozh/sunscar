// ST-0 smoke for the `deck` project (Chromium 1280×800): the Deck code path boots, the pad contracts are reachable
// (virtual pad hook, simulated Gamepad API), and keyboard input still runs through dispatchAction.
import { expect, test } from '@playwright/test';
import { boot } from './helpers';
import { FAKE_GAMEPAD_SCRIPT, setFakeGamepad } from './pad';

test('?deck boots at 1280×800; virtual pad hook and simulated Gamepad API reachable', async ({ page }) => {
  await page.addInitScript(FAKE_GAMEPAD_SCRIPT);
  const errs = await boot(page, 'deck');
  expect(page.viewportSize()).toEqual({ width: 1280, height: 800 });
  expect(await page.evaluate(() => document.documentElement.dataset.input)).toBe('pad'); // ST-B: Deck locks the glyph mode (D9)
  // virtual pad (read by ST-B's source list)
  expect(await page.evaluate(() => typeof window.__game.pad)).toBe('function');
  await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: { a: 1 }, axes: {} }));
  await page.evaluate(() => window.__game.pad(null));
  // simulated Web Gamepad API
  await setFakeGamepad(page, { buttons: { a: 1, rt: 0.8 }, axes: { lx: -0.5 } });
  const pad = await page.evaluate(() => {
    const p = navigator.getGamepads()[0]!;
    return { mapping: p.mapping, a: p.buttons[0]!.pressed, rt: p.buttons[7]!.value, lx: p.axes[0] };
  });
  expect(pad).toEqual({ mapping: 'standard', a: true, rt: 0.8, lx: -0.5 });
  // keyboard → dispatchAction: Space starts the run from the menu
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
