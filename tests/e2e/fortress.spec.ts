// Fortress Works (docs/tech/FORTRESS.md §9 e2e): the FORT chip and a click on the fortress open the panel, FORGE turns
// Solite into Oasite (click and hold), cards buy tiers, keyboard B / Esc / R, the pad (LT+Y, A, d-pad, B, LT+X),
// resume keeps the fortress, a run with fortress commands shares a replay that verifies.
import { expect, test, type Page } from '@playwright/test';
import type { PadSnapshot } from '../../src/app/pad/types';
import { boot, bootUrl, waitReady } from './helpers';

type Btn = keyof PadSnapshot['buttons'];
const state = (page: Page) => page.evaluate(() => window.__game.getState());
const frames = (page: Page, n = 2) =>
  page.evaluate((k) => new Promise<void>((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const panel = (page: Page) => page.getByTestId('fort-panel');

async function start(page: Page, query = 'seed=1&money=40000'): Promise<string[]> {
  const errs = await boot(page, query);
  await page.evaluate(() => window.__game.start());
  return errs;
}

test('chip opens the panel; FORGE ×2 then ARRAY: Solite, Oasite and turret damage follow', async ({ page }) => {
  const errs = await start(page);
  const chip = page.getByTestId('fort-chip');
  await expect(chip).toBeVisible();
  await expect(page.getByTestId('hud-oasite')).toBeHidden(); // nothing until the first forge
  await chip.click();
  await expect(panel(page)).toBeVisible();
  const m0 = (await state(page)).money;
  const forge = page.getByTestId('fort-forge');
  await expect(forge).toContainText('360');
  await forge.click();
  await forge.click();
  let s = await state(page);
  expect(s.money).toBe(m0 - 360 - 376);
  expect(s.fort?.oasite).toBe(2);
  await expect(page.getByTestId('hud-oasite')).toContainText('2');
  await expect(page.getByTestId('fort-card-array')).toHaveAttribute('data-state', 'ok');
  await page.getByTestId('fort-card-array').click();
  s = await state(page);
  expect(s.fort?.array).toBe(1);
  expect(s.fort?.oasite).toBe(1);
  expect(s.mods.turretDmgMult).toBeCloseTo(1.0405, 4);
  await expect(page.getByTestId('fort-card-array')).toContainText('1');
  // BASTION is locked below cannon level 3, GREEN FLASH below rank 6
  await expect(page.getByTestId('fort-card-bastion')).toHaveAttribute('data-state', 'locked');
  await expect(page.getByTestId('fort-card-flash')).toHaveAttribute('data-state', 'locked');
  await page.getByTestId('fort-close').click();
  await expect(panel(page)).toBeHidden();
  expect(errs).toEqual([]);
});

test('a card tapped while short on Oasite nudges FORGE without moving it (owner report: FORGE slid behind the cards)', async ({ page }) => {
  const errs = await start(page);
  await page.getByTestId('fort-chip').click();
  const forge = page.getByTestId('fort-forge');
  await forge.click(); // 1 Oasite: ARRAY (2) is short
  await expect(page.getByTestId('fort-card-array')).toHaveAttribute('data-state', 'short');
  // FORGE's offset inside the panel (the panel itself slides in 10 px on open, so absolute y is not stable)
  const offset = () => page.evaluate(() => {
    const y = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().y;
    return y('fort-forge') - y('fort-panel');
  });
  const before = await offset();
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('fort-card-array').click();
    await frames(page, 3);
    expect(await forge.evaluate((b) => getComputedStyle(b).position)).not.toBe('absolute');
    expect(Math.abs((await offset()) - before)).toBeLessThan(1);
    const now = (await forge.boundingBox())!;
    const cards = (await page.getByTestId('fort-card-array').boundingBox())!;
    expect(now.y + now.height).toBeLessThanOrEqual(cards.y + 1); // FORGE stays above the cards
  }
  await forge.click();
  expect((await state(page)).fort?.forged).toBe(2);
  expect(errs).toEqual([]);
});

test('a click on the fortress opens the panel and does not fire the cannon; holding FORGE repeats', async ({ page }) => {
  const errs = await start(page);
  await page.waitForTimeout(800); // let the opening camera settle
  const p = await page.evaluate(() => window.__game.worldToScreen(54, 0));
  await page.mouse.click(p.x, p.y);
  await expect(panel(page)).toBeVisible();
  expect((await state(page)).abilities.cannon.cd).toBe(0);
  const box = (await page.getByTestId('fort-forge').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.mouse.up();
  const forged = (await state(page)).fort?.forged ?? 0;
  expect(forged).toBeGreaterThanOrEqual(4); // 1 on press + repeats every 0.14 s after 0.35 s
  await page.waitForTimeout(300);
  expect((await state(page)).fort?.forged).toBe(forged); // release stops it
  // a pad selection closes the panel
  await page.evaluate(() => window.__game.openFortress(true));
  const pad = await page.evaluate(() => window.__game.padScreenPos(0));
  await page.mouse.click(pad.x, pad.y);
  await expect(panel(page)).toBeHidden();
  expect(errs).toEqual([]);
});

test('keyboard: B toggles, Esc closes, Enter on a card buys, R casts the flash', async ({ page }) => {
  const errs = await start(page);
  await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 24; i++) g.forge(); });
  await page.keyboard.press('b');
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  expect((await state(page)).phase).not.toBe('menu');
  await page.keyboard.press('b');
  await expect(panel(page)).toBeVisible();
  await page.getByTestId('fort-card-battery').focus();
  await page.keyboard.press('Enter');
  expect((await state(page)).fort?.battery).toBe(1);
  await page.keyboard.press('Space'); // Space inside the panel activates the card, it never calls the wave
  expect((await state(page)).fort?.battery).toBe(2);
  // the flash: rank 6 (tiers bought) unlocks the charge, R casts it (0.5 s telegraph)
  await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__game.fortify('array'); });
  expect((await state(page)).fort?.rank).toBeGreaterThanOrEqual(6);
  await page.getByTestId('fort-card-flash').click();
  expect((await state(page)).fort?.charge).toBe(1);
  await expect(page.getByTestId('flash-button')).toBeVisible();
  await page.evaluate(() => window.__game.spawn('raider', 3));
  await page.keyboard.press('r');
  await page.evaluate(() => window.__game.advance(1));
  const s = await state(page);
  expect(s.fort?.charge).toBe(0);
  expect(s.fort?.flashes).toBe(1);
  await expect(page.getByTestId('flash-button')).toBeHidden();
  expect(errs).toEqual([]);
});

test('pad: LT+Y opens, A forges, d-pad walks the cards, A buys, B closes, LT+X casts', async ({ page }) => {
  const errs = await start(page);
  const setPad = (s: Partial<PadSnapshot>) => page.evaluate((v) => window.__game.pad(v), { id: 'virtual', buttons: { ...(s.buttons ?? {}) }, axes: { ...(s.axes ?? {}) } });
  const tap = async (b: Btn, hold: Partial<PadSnapshot['buttons']> = {}) => {
    await setPad({ buttons: { ...hold, [b]: 1 } }); await frames(page);
    await setPad({ buttons: hold }); await frames(page);
  };
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? null);
  await setPad({}); await frames(page);
  await tap('y', { lt: 1 });
  await setPad({}); await frames(page);
  await expect(panel(page)).toBeVisible();
  await expect.poll(focused).toBe('fort-forge');
  await tap('a');
  await tap('a');
  expect((await state(page)).fort?.oasite).toBeGreaterThanOrEqual(2); // a slow SwiftShader frame can outlast the 0.35 s hold delay
  await tap('down'); // spatial: the nearest usable card under FORGE's centre (locked BASTION is skipped)
  await expect.poll(focused).toBe('fort-card-battery');
  await tap('left');
  await expect.poll(focused).toBe('fort-card-array');
  await tap('a');
  expect((await state(page)).fort?.array).toBe(1);
  await tap('b');
  await expect(panel(page)).toBeHidden();
  // LT+X casts a held charge
  await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 24; i++) g.forge(); for (let i = 0; i < 5; i++) g.fortify('array'); g.fortify('flash'); g.spawn('raider', 2); });
  await tap('x', { lt: 1 });
  await setPad({});
  await page.evaluate(() => window.__game.advance(1));
  expect((await state(page)).fort?.flashes).toBe(1);
  expect(errs).toEqual([]);
});

test('resume: the fortress survives a reload', async ({ page }) => {
  const errs = await boot(page, 'seed=5&resume=1&money=20000');
  await page.evaluate(() => {
    const g = window.__game;
    g.start();
    g.placeTurret(0, 'pulse'); g.placeTurret(3, 'mortar');
    for (let i = 0; i < 6; i++) g.forge();
    g.fortify('battery'); g.fortify('battery'); g.fortify('plating');
    g.callNextWave();
  });
  await expect.poll(async () => (await page.evaluate(() => window.__game.advance(5))).stats.wavesCleared, { timeout: 60_000 }).toBeGreaterThanOrEqual(1);
  const pre = await state(page);
  await page.reload();
  await waitReady(page);
  await page.getByTestId('continue-run').click();
  const post = await state(page);
  expect(post.fort).toEqual(pre.fort);
  await expect(page.getByTestId('fort-chip')).toContainText(String(pre.fort!.oasite));
  await expect(page.getByTestId('hud-plating')).toBeVisible();
  expect(errs).toEqual([]);
});

test.describe('replay', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  test('a run with forge / fortify shares a link that verifies', async ({ page, browser }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await boot(page, 'seed=77'); // no ?money: a custom start is not a shareable replay
    const bought = await page.evaluate(() => {
      const g = window.__game;
      g.start();
      g.placeTurret(0, 'pulse');
      g.placeTurret(3, 'mortar');
      const log: string[] = [];
      for (let i = 0; i < 60; i++) {
        g.advance(2.1);
        g.fireCannon(20.37 - (i % 30) * 0.61, -3.11 + (i % 30) * 0.29);
        if (i > 10 && (g.getState().fort?.forged ?? 0) < 4 && g.forge().ok) log.push('forge');
        if ((g.getState().fort?.oasite ?? 0) >= 1 && g.fortify(log.includes('array') ? 'battery' : 'array').ok) log.push(log.includes('array') ? 'battery' : 'array');
      }
      g.advance(900);
      return log;
    });
    expect(bought).toContain('array');
    await expect(page.getByTestId('gameover')).toBeVisible();
    expect((await state(page)).fort?.array).toBe(1);
    await expect.poll(async () => {
      await page.getByTestId('share-button').click();
      return page.evaluate(() => navigator.clipboard.readText());
    }).toContain('#r=');
    const link = new URL((await page.evaluate(() => navigator.clipboard.readText())).split('\n').at(-1)!);
    const origin = new URL(page.url()).origin;
    await page.close();
    const ctx = await browser.newContext({ baseURL: origin });
    const fresh = await ctx.newPage();
    await fresh.goto(`${bootUrl(link.search)}${link.hash}`);
    await waitReady(fresh);
    await expect(fresh.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 60_000 });
    await ctx.close();
  });
});

test('reduced motion: the panel opens without animation and purchases still work', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errs = await start(page);
  await page.keyboard.press('b');
  await expect(panel(page)).toBeVisible();
  expect(await panel(page).evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  await page.getByTestId('fort-forge').click();
  expect((await state(page)).fort?.oasite).toBe(1);
  expect(errs).toEqual([]);
});
