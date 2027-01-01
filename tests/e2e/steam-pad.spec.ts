// ST-B controller-only play (STEAM.md §8): the whole loop with nothing but a pad. The deterministic path drives the
// virtual pad (`__game.pad()`); one case goes through the simulated Web Gamepad API (tests/e2e/pad.ts) end to end.
import { expect, test, type Page } from '@playwright/test';
import type { PadSnapshot } from '../../src/app/pad/types';
import { boot } from './helpers';
import { FAKE_GAMEPAD_SCRIPT, setFakeGamepad } from './pad';

type Btn = keyof PadSnapshot['buttons'];
interface PadInfo {
  mode: string; device: string; connected: boolean; family: string; scope: string | null;
  cursor: { x: number; y: number }; cursorShown: boolean;
  hoverPad: number | null; selectedPad: number | null; armed: string | null; targeting: string | null; firing: boolean;
}
interface FocusInfo { scope: string | null; focused: string | null; index: number; usable: boolean }

/** Let at least one game frame run (rAF callbacks run in order; the frame loop re-registers each frame). */
export const frames = (page: Page, n = 2) =>
  page.evaluate((k) => new Promise<void>((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

/** Which simulated pad the helpers drive: the in-game virtual source or the Web Gamepad API stand-in. */
let driver: 'virtual' | 'web' = 'virtual';
const setPad = async (page: Page, s: Partial<PadSnapshot>) => {
  const snap = { id: s.id ?? (driver === 'web' ? 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)' : 'virtual'), buttons: { ...(s.buttons ?? {}) }, axes: { ...(s.axes ?? {}) } };
  if (driver === 'web') await setFakeGamepad(page, snap);
  else await page.evaluate((v) => window.__game.pad(v), snap);
};
/** Press and release one button (each edge seen by a frame). */
export async function tap(page: Page, b: Btn): Promise<void> {
  await setPad(page, { buttons: { [b]: 1 } });
  await frames(page);
  await setPad(page, {});
  await frames(page);
}
const padInfo = (page: Page) => page.evaluate(() => (window.__game as unknown as { padInfo(): PadInfo }).padInfo());
const focusInfo = (page: Page) => page.evaluate(() => (window.__game as unknown as { focusInfo(): FocusInfo }).focusInfo());
const state = (page: Page) => page.evaluate(() => window.__game.getState());

/** Steer the cursor with the left stick until it snaps onto pad `id`. */
async function stickTo(page: Page, id: number): Promise<void> {
  for (let i = 0; i < 160; i++) {
    const info = await padInfo(page);
    if (info.hoverPad === id) { await setPad(page, {}); await frames(page); return; }
    const p = await page.evaluate((k) => window.__game.padScreenPos(k), id);
    const dx = p.x - info.cursor.x, dy = p.y - info.cursor.y;
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, 0.35 + d / 400);
    await setPad(page, { axes: { lx: (dx / d) * k, ly: (dy / d) * k } });
    await frames(page, 1);
  }
  throw new Error(`cursor never reached pad ${id}`);
}

for (const d of ['virtual', 'web'] as const) test(`controller only (${d === 'web' ? 'Web Gamepad API' : 'virtual pad'}): start → build → upgrade → abilities → wave → pause → settings → game over → retry`, async ({ page }) => {
  driver = d;
  if (d === 'web') await page.addInitScript(FAKE_GAMEPAD_SCRIPT);
  const errs = await boot(page, 'deck&seed=3&money=3000&difficulty=scorched&length=skirmish');
  if (d === 'web') { await setPad(page, {}); await frames(page); }
  expect(await page.evaluate(() => document.documentElement.dataset.input)).toBe('pad'); // Deck: glyph lock (D9)
  await expect(page.getByTestId('legend-line-pad')).toBeVisible();
  await expect(page.getByTestId('legend-line')).toBeHidden();

  // A on the start screen: one input from the menu to the countdown
  await tap(page, 'a');
  await expect.poll(async () => (await state(page)).phase).toBe('countdown');
  const info0 = await padInfo(page);
  expect(info0.device).toBe('pad');
  expect(info0.scope).toBeNull();
  await expect(page.locator('.pad-cursor .pc-ring')).toBeVisible();
  await expect(page.locator('.build .bar-cap').first()).toBeVisible(); // LB / RB caps in pad mode

  // RB arms a card; steer onto a pad with the stick; A places
  await tap(page, 'rb');
  const armed = (await padInfo(page)).armed;
  expect(armed).not.toBeNull();
  await expect(page.locator('.build .card.armed')).toHaveCount(1);
  await stickTo(page, 0);
  await expect(page.locator('.pad-cursor')).toHaveAttribute('data-state', 'pad');
  await tap(page, 'a');
  await expect.poll(async () => (await state(page)).turrets.length).toBe(1);
  expect((await state(page)).turrets[0]!.type).toBe(armed);
  expect((await padInfo(page)).armed).toBeNull();

  // d-pad jumps always land on a pad
  await tap(page, 'right');
  const jumped = (await padInfo(page)).hoverPad;
  await tap(page, 'left');
  expect((await padInfo(page)).hoverPad).not.toBeNull();
  if (jumped !== null) expect(typeof jumped).toBe('number');
  await stickTo(page, 0);

  // A on the turret opens the panel and moves focus into it; A upgrades; X is the UPGRADE shortcut; B closes
  await tap(page, 'a');
  await expect(page.getByTestId('turret-panel')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('upgrade-button');
  expect((await focusInfo(page)).scope).toBe('turret');
  await tap(page, 'a');
  await expect.poll(async () => (await state(page)).turrets[0]!.level).toBe(2);
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('upgrade-button'); // focus survives the re-render
  await tap(page, 'x');
  await expect.poll(async () => (await state(page)).turrets[0]!.level).toBe(3);
  // no target-mode row (ST-I): Y in the panel cycles the mode (hidden shortcut) and the HUD names it in a callout
  await expect(page.locator('#turret-panel .modes, #turret-panel [data-act="mode"]')).toHaveCount(0);
  const mode0 = (await state(page)).turrets[0]!.mode;
  await tap(page, 'y');
  await expect.poll(async () => (await state(page)).turrets[0]?.mode).not.toBe(mode0);
  await expect(page.locator('#hud .callout')).toContainText('TARGET:');
  expect((await focusInfo(page)).scope).toBe('turret');
  expect((await state(page)).turrets).toHaveLength(1);
  await tap(page, 'b');
  await expect(page.getByTestId('turret-panel')).toBeHidden();
  await expect.poll(async () => (await padInfo(page)).scope).toBeNull();

  // Orbital with X, confirm with RT; hold RT fires the cannon; Y overcharge
  await stickTo(page, 0);
  await setPad(page, { axes: { lx: 0, ly: -0.8 } });
  await frames(page, 6);
  await setPad(page, {});
  await tap(page, 'x');
  expect((await padInfo(page)).targeting).toBe('orbital');
  await expect(page.locator('.pad-cursor')).toHaveAttribute('data-state', 'orbital');
  await setPad(page, { buttons: { rt: 1 } });
  await expect.poll(async () => (await state(page)).abilities.orbital.cd).toBeGreaterThan(0);
  expect((await padInfo(page)).targeting).toBeNull();
  await frames(page, 4);
  expect((await state(page)).abilities.cannon.cd).toBe(0); // the confirming pull does not go on to fire the cannon
  await setPad(page, {});
  await frames(page);
  await setPad(page, { buttons: { rt: 1 } });
  await expect.poll(async () => (await state(page)).abilities.cannon.cd).toBeGreaterThan(0);
  expect(await padInfo(page)).toMatchObject({ firing: true });
  await setPad(page, {});
  await frames(page);
  expect((await padInfo(page)).firing).toBe(false);
  await tap(page, 'y');
  await expect.poll(async () => (await state(page)).abilities.overcharge.cd).toBeGreaterThan(0);

  // right stick pans, LT + right stick rotates, L3 recentres
  const cam0 = await page.evaluate(() => window.__game.camera());
  await setPad(page, { axes: { rx: 1 } });
  await frames(page, 8);
  await setPad(page, { buttons: { lt: 1 }, axes: { rx: 1 } });
  await frames(page, 8);
  await setPad(page, {});
  const cam1 = await page.evaluate(() => window.__game.camera());
  expect(cam1.focusX !== cam0.focusX || cam1.focusZ !== cam0.focusZ).toBe(true);
  expect(cam1.yaw).not.toBeCloseTo(cam0.yaw, 3);

  // View calls the wave; R3 toggles speed
  await tap(page, 'view');
  await expect.poll(async () => (await state(page)).phase).toBe('playing');
  await tap(page, 'r3');
  await expect.poll(() => page.evaluate(() => window.__game.loopInfo().speed)).toBe(2);
  await tap(page, 'r3');

  // Menu pauses; focus lands on RESUME; walk to SETTINGS, open, change a slider, B closes back to SETTINGS
  await tap(page, 'menu');
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('resume-button');
  for (let i = 0; i < 6 && (await focusInfo(page)).focused !== 'settings-open'; i++) await tap(page, 'down');
  expect((await focusInfo(page)).focused).toBe('settings-open');
  await tap(page, 'a');
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).scope).toBe('settings');
  expect((await focusInfo(page)).focused).toBe('set-master');
  const vol0 = await page.getByTestId('set-master').inputValue();
  await tap(page, 'left');
  expect(await page.getByTestId('set-master').inputValue()).not.toBe(vol0);
  await tap(page, 'down'); // up / down leave a slider
  expect((await focusInfo(page)).focused).toMatch(/^set-(?!master)/);
  await tap(page, 'b');
  await expect(page.getByTestId('settings-panel')).toBeHidden();
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('settings-open');
  // Menu resumes from the pause screen
  await tap(page, 'menu');
  await expect(page.getByTestId('resume-button')).toBeHidden();
  expect(await page.evaluate(() => window.__game.loopInfo().paused)).toBe(false);

  // game over (Scorched Core 10), then A on RETRY reaches the countdown in one input
  for (let i = 0; i < 40 && (await state(page)).phase !== 'lost'; i++) await page.evaluate(() => window.__game.advance(20));
  await expect(page.getByTestId('retry-button')).toBeVisible();
  await expect.poll(async () => (await focusInfo(page)).focused).toBe('retry-button');
  await tap(page, 'a');
  await expect.poll(async () => (await state(page)).phase).toBe('countdown');

  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('first input wins: A on START works with nothing focused yet (kbm → pad); a mouse move hands back', async ({ page }) => {
  driver = 'virtual';
  const errs = await boot(page, 'seed=5');
  expect(await page.evaluate(() => document.documentElement.dataset.input)).toBe('kbm');
  await expect(page.getByTestId('legend-line')).toBeVisible();
  await tap(page, 'a');
  await expect.poll(async () => (await state(page)).phase).toBe('countdown');
  expect(await page.evaluate(() => document.documentElement.dataset.input)).toBe('pad');
  // a real mouse move hands the mode back (pointer visible again, key glyphs back)
  await page.mouse.move(200, 200);
  await page.mouse.move(400, 300);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.input)).toBe('kbm');
  await expect(page.getByTestId('pad-cursor')).toHaveClass(/\bhidden\b/);
  expect(errs).toEqual([]);
});

test('B never pauses; Menu does; keyboard glyphs swap to pad glyphs and back', async ({ page }) => {
  driver = 'virtual';
  await boot(page, 'seed=6');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).phase).not.toBe('menu');
  await expect(page.locator('[data-testid="call-wave"] kbd')).toHaveText('SPACE');
  await expect(page.locator('.build .bar-cap').first()).toBeHidden(); // LB / RB caps only in pad mode
  await tap(page, 'b');
  expect(await page.evaluate(() => window.__game.loopInfo().paused)).toBe(false);
  await expect(page.locator('[data-testid="call-wave"] kbd svg.pg-view')).toHaveCount(1);
  await expect(page.locator('[data-testid="pause-button"] kbd svg.pg-menu')).toHaveCount(1);
  await page.keyboard.press('KeyF');
  await expect(page.locator('[data-testid="call-wave"] kbd')).toHaveText('SPACE');
  await tap(page, 'menu');
  expect(await page.evaluate(() => window.__game.loopInfo().paused)).toBe(true);
});

test('real Web Gamepad path: DualSense id → PlayStation glyphs; A starts, RB arms, Menu pauses', async ({ page }) => {
  await page.addInitScript(FAKE_GAMEPAD_SCRIPT);
  const errs = await boot(page, 'deck&seed=7');
  const ds = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
  const press = async (b: Btn) => {
    await setFakeGamepad(page, { id: ds, buttons: { [b]: 1 }, axes: {} });
    await frames(page);
    await setFakeGamepad(page, { id: ds, buttons: {}, axes: {} });
    await frames(page);
  };
  await press('a');
  await expect.poll(async () => (await state(page)).phase).toBe('countdown');
  const info = await padInfo(page);
  expect(info.family).toBe('playstation');
  expect(info.connected).toBe(true);
  await press('rb');
  expect((await padInfo(page)).armed).not.toBeNull();
  // PlayStation shoulder label on the bar cap
  await expect(page.locator('.build .bar-cap').last()).toContainText('R1');
  await press('menu');
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await expect(page.locator('[data-testid="resume-button"] kbd svg.pg-menu')).toHaveCount(1);
  await press('b');
  await expect(page.getByTestId('resume-button')).toBeHidden();
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
