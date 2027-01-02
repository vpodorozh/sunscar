// ST-B focus scopes (STEAM.md §3.3 / §8): for each scope, every focus target is reached by a d-pad walk, focus is never
// on a hidden or disabled element, B closes the scope and focus returns to the control that opened it.
import { expect, test, type Page } from '@playwright/test';
import type { PadSnapshot } from '../../src/app/pad/types';
import { botTick, createBot } from '../../src/sim/bot';
import { continueEndless } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState } from '../../src/sim/types';
import { boot } from './helpers';

type Btn = keyof PadSnapshot['buttons'];
interface FocusInfo { scope: string | null; focused: string | null; index: number; usable: boolean }
interface GameExtra { focusInfo(): FocusInfo; focusTargets(): (string | null)[]; focusIndex(i: number): boolean; focusMove(d: string): void; padInfo(): { hoverPad: number | null; cursor: { x: number; y: number } } }

const frames = (page: Page, n = 2) =>
  page.evaluate((k) => new Promise<void>((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const setPad = (page: Page, buttons: PadSnapshot['buttons'] = {}, axes: PadSnapshot['axes'] = {}) =>
  page.evaluate((v) => window.__game.pad(v), { id: 'virtual', buttons, axes });
async function tap(page: Page, b: Btn): Promise<void> {
  await setPad(page, { [b]: 1 });
  await frames(page);
  await setPad(page);
  await frames(page);
}
const info = (page: Page) => page.evaluate(() => (window.__game as unknown as GameExtra).focusInfo());
const focusIndex = (page: Page, i: number) => page.evaluate((k) => (window.__game as unknown as GameExtra).focusIndex(k), i);

const SLIDERS = /^(set-master|set-music|set-sfx|set-shake|set-language|select)$/;

/**
 * Breadth-first d-pad walk over the open scope, run in the page through the navigation engine the d-pad uses: from
 * every reached target, each direction is tried and the landing target recorded. Left / right are skipped on sliders
 * and selects (they change the value there). Every target must be reached and focus must always sit on a visible,
 * enabled target of the scope. Pad presses themselves are exercised by the open / close / pick steps around it.
 */
async function walkAll(page: Page, scope: string): Promise<void> {
  await expect.poll(async () => (await info(page)).scope).toBe(scope);
  if ((await info(page)).index < 0) await tap(page, 'down');
  const r = await page.evaluate((src) => {
    const g = window.__game as unknown as GameExtra;
    const sliders = new RegExp(src);
    const names = g.focusTargets();
    const start = g.focusInfo().index;
    const seen = new Set<number>([start]);
    const queue = [start];
    const bad: string[] = [];
    while (queue.length) {
      const i = queue.shift()!;
      for (const d of ['up', 'down', 'left', 'right']) {
        g.focusIndex(i);
        if ((d === 'left' || d === 'right') && sliders.test(g.focusInfo().focused ?? '')) continue;
        g.focusMove(d);
        const now = g.focusInfo();
        if (!now.usable) bad.push(`${d} from ${names[i]} → ${now.focused}`);
        if (now.index >= 0 && !seen.has(now.index)) { seen.add(now.index); queue.push(now.index); }
      }
    }
    g.focusIndex(start);
    return { total: names.length, start, missed: names.filter((_, i) => !seen.has(i)), bad, scope: g.focusInfo().scope };
  }, SLIDERS.source);
  expect(r.total).toBeGreaterThan(0);
  expect(r.start).toBeGreaterThanOrEqual(0);
  expect(r.scope).toBe(scope);
  expect(r.bad, `focus left the usable targets in ${scope}`).toEqual([]);
  expect(r.missed, `unreachable in ${scope}`).toEqual([]);
}

/** Reach the control named `name` with real d-pad presses: a path is found in the page (BFS), then pressed. */
async function focusByPad(page: Page, name: string): Promise<void> {
  if ((await info(page)).index < 0) await tap(page, 'down');
  const path = await page.evaluate(({ want, src }) => {
    const g = window.__game as unknown as GameExtra;
    const sliders = new RegExp(src);
    const names = g.focusTargets();
    const goal = names.indexOf(want);
    const start = g.focusInfo().index;
    const prev = new Map<number, [number, string]>();
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length && !seen.has(goal)) {
      const i = queue.shift()!;
      for (const d of ['up', 'down', 'left', 'right']) {
        g.focusIndex(i);
        if ((d === 'left' || d === 'right') && sliders.test(g.focusInfo().focused ?? '')) continue;
        g.focusMove(d);
        const j = g.focusInfo().index;
        if (j >= 0 && !seen.has(j)) { seen.add(j); prev.set(j, [i, d]); queue.push(j); }
      }
    }
    g.focusIndex(start);
    if (goal < 0 || !seen.has(goal)) return null;
    const out: string[] = [];
    for (let k = goal; k !== start; k = prev.get(k)![0]) out.unshift(prev.get(k)![1]);
    return out;
  }, { want: name, src: SLIDERS.source });
  expect(path, `no d-pad path to ${name}`).not.toBeNull();
  for (const d of path!) await tap(page, d as Btn);
  expect((await info(page)).focused).toBe(name);
}

test.describe.configure({ timeout: 240_000 });

test('start screen and its sub-scopes: mutators, Arsenal (LB / RB tabs), rivals', async ({ page }) => {
  const errs = await boot(page, 'deck&seed=1');
  await tap(page, 'down'); // first input: focus lands on START, no move
  expect((await info(page)).focused).toBe('start-button');
  await walkAll(page, 'start');

  // mutator disclosure (shown once a mutator is available; Arsenal may lock them all on a fresh profile)
  const disc = page.getByTestId('select-mutators');
  if (await disc.isVisible()) {
    await focusByPad(page, 'select-mutators');
    await tap(page, 'a');
    await walkAll(page, 'mutators');
    await tap(page, 'b');
    await expect.poll(async () => (await info(page)).focused).toBe('select-mutators');
  }

  // Arsenal: LB / RB switch tabs, B closes back to the opener
  await focusByPad(page, 'arsenal-open');
  await tap(page, 'a');
  await expect(page.getByTestId('arsenal-panel')).toBeVisible();
  await walkAll(page, 'arsenal');
  const sel = () => page.locator('.ars-tab[aria-selected="true"]').getAttribute('data-testid');
  const tab0 = await sel();
  await tap(page, 'rb');
  expect(await sel()).not.toBe(tab0);
  await tap(page, 'lb');
  expect(await sel()).toBe(tab0);
  await tap(page, 'b');
  await expect(page.getByTestId('arsenal-panel')).toBeHidden();
  await expect.poll(async () => (await info(page)).focused).toBe('arsenal-open');

  // rivals
  await focusByPad(page, 'rivals-open');
  await tap(page, 'a');
  await expect(page.getByTestId('rivals-panel')).toBeVisible();
  await walkAll(page, 'rivals');
  await tap(page, 'b');
  await expect(page.getByTestId('rivals-panel')).toBeHidden();
  await expect.poll(async () => (await info(page)).focused).toBe('rivals-open');

  // select strip: LB / RB on a segment picks the neighbour option
  await focusByPad(page, 'select-difficulty-veteran');
  await tap(page, 'rb');
  await expect(page.getByTestId('select-difficulty-scorched')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('menu');
  expect(errs).toEqual([]);
});

test('pause, its settings and profile rows; over screen (RETRY initial)', async ({ page }) => {
  const errs = await boot(page, 'deck&seed=2&difficulty=scorched&length=skirmish');
  await tap(page, 'a');
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).toBe('countdown');
  await tap(page, 'menu');
  await expect.poll(async () => (await info(page)).focused).toBe('resume-button');
  await walkAll(page, 'pause');
  await focusByPad(page, 'settings-open');
  await tap(page, 'a');
  await walkAll(page, 'settings');
  await tap(page, 'b');
  await expect(page.getByTestId('settings-panel')).toBeHidden();
  await expect.poll(async () => (await info(page)).focused).toBe('settings-open');
  await tap(page, 'b'); // B on the pause screen resumes
  expect(await page.evaluate(() => window.__game.loopInfo().paused)).toBe(false);

  for (let i = 0; i < 40 && (await page.evaluate(() => window.__game.getState().phase)) !== 'lost'; i++) await page.evaluate(() => window.__game.advance(20));
  await expect(page.getByTestId('retry-button')).toBeVisible();
  await expect.poll(async () => (await info(page)).focused).toBe('retry-button');
  await walkAll(page, 'over');
  expect(errs).toEqual([]);
});

test('turret panel: walk, B closes and returns to the battlefield', async ({ page }) => {
  await boot(page, 'deck&seed=3&money=3000');
  await tap(page, 'a');
  await page.evaluate(() => window.__game.placeTurret(0, 'pulse'));
  for (let i = 0; i < 160; i++) {
    const pi = await page.evaluate(() => (window.__game as unknown as GameExtra).padInfo());
    if (pi.hoverPad === 0) break;
    const p = await page.evaluate(() => window.__game.padScreenPos(0));
    const dx = p.x - pi.cursor.x, dy = p.y - pi.cursor.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, 0.35 + d / 400);
    await setPad(page, {}, { lx: (dx / d) * k, ly: (dy / d) * k });
    await frames(page, 1);
  }
  await setPad(page);
  await tap(page, 'a');
  await expect(page.getByTestId('turret-panel')).toBeVisible();
  await walkAll(page, 'turret');
  // never SELL by accident: walking does not sell, only A on SELL does
  expect((await page.evaluate(() => window.__game.getState().turrets)).length).toBe(1);
  await tap(page, 'b');
  await expect(page.getByTestId('turret-panel')).toBeHidden();
  await expect.poll(async () => (await info(page)).scope).toBeNull();
});

// ---- Gauntlet boon draft (three cards, A picks): a draft state prepared in Node, resumed with CONTINUE ----
function draftState(): GameState {
  const s = createGame({ seed: 4, length: 'skirmish', difficulty: 'recruit' });
  const bot = createBot();
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won'; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  if (s.phase !== 'won' || !continueEndless(s).ok) throw new Error('bot did not win Skirmish Recruit');
  for (let i = 0; i < 60 * 3600 && (s.phase as string) === 'playing'; i++) {
    if (s.draft) return JSON.parse(serialize(s)).state as GameState;
    botTick(bot, s); step(s, FIXED_DT); s.events.length = 0;
  }
  throw new Error('no draft');
}

test('boon draft: focus on the first card, d-pad walks the cards, A picks', async ({ page }) => {
  const st = draftState();
  const save = { v: 1, savedAt: 1, wave: st.wave, runKey: 'scar:skirmish:recruit', state: serialize(st) };
  await page.addInitScript((doc) => {
    if (localStorage.getItem('sunscar.profile.v1')) return;
    localStorage.setItem('sunscar.profile.v1', doc);
  }, JSON.stringify({ v: 1, slices: { run: { v: 1, d: save } } }));
  await boot(page, 'deck&resume=1');
  // CONTINUE by pad: focus it, A
  await tap(page, 'down');
  await focusByPad(page, 'continue-run');
  await tap(page, 'a');
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
  if (await page.evaluate(() => window.__game.loopInfo().paused)) await tap(page, 'menu'); // mid-combat saves resume paused
  await expect(page.getByTestId('draft')).toBeVisible();
  await expect.poll(async () => (await info(page)).focused).toBe('draft-card-1');
  await walkAll(page, 'draft');
  await focusIndex(page, 1);
  const want = await page.getByTestId('draft-card-2').getAttribute('data-boon');
  await tap(page, 'a');
  await expect.poll(() => page.evaluate(() => window.__game.getState().draft)).toBeNull();
  const boons = await page.evaluate(() => (window.__game.getState() as unknown as { mods?: { boons?: Record<string, number> } }).mods?.boons ?? null);
  if (boons) expect(Object.keys(boons)).toContain(want);
});

test('integration (1.2.0): first run by pad with a rebound pause key: MORE OPTIONS, START, pause → MENU', async ({ page }) => {
  const errs = await boot(page, 'deck&coach=1&seed=3');
  // keyboard: PAUSE moves to U (swapped with UPGRADE); the pad layout must not follow it
  await page.getByTestId('settings-open-start').click();
  await page.getByTestId('settings-controls').click();
  await page.getByTestId('key-pause').click();
  await page.keyboard.press('KeyU');
  await expect(page.getByTestId('key-pause').locator('kbd')).toHaveText('U');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-panel')).toBeHidden();

  // first-run screen: START, SETTINGS and MORE OPTIONS, all reachable by d-pad
  await expect(page.getByTestId('select-strip')).toBeHidden();
  await walkAll(page, 'start');
  await focusByPad(page, 'start-more');
  await tap(page, 'a');
  await expect(page.getByTestId('select-strip')).toBeVisible();
  await expect.poll(async () => (await info(page)).focused ?? '').toMatch(/^select-/);
  await walkAll(page, 'start'); // no hole where MORE OPTIONS was

  await focusByPad(page, 'start-button');
  await tap(page, 'a');
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
  await tap(page, 'menu'); // the pad's Menu button still pauses
  await expect.poll(async () => (await info(page)).focused).toBe('resume-button');
  await focusByPad(page, 'pause-menu-button');
  await tap(page, 'a');
  if (await page.getByTestId('menu-confirm').isVisible()) {
    await focusByPad(page, 'menu-confirm-leave');
    await tap(page, 'a');
  }
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).toBe('menu');
  // MORE OPTIONS was opened in this session: the full screen stays (no second toggle), and the pad is on it
  await expect(page.getByTestId('select-strip')).toBeVisible();
  await expect(page.getByTestId('start-more')).toBeHidden();
  await tap(page, 'down');
  await expect.poll(async () => (await info(page)).scope).toBe('start');
  expect(errs).toEqual([]);
});
