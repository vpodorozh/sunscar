// P1-B onboarding by play. Every test runs in a fresh browser context (empty storage = first visit).
// `coach=1` re-enables the coach under `&test` (boot() always adds it); the natural path is checked without `&test`.
import { devices, expect, test, type Page } from '@playwright/test';
import { boot, waitReady } from './helpers';

const OPENING_COUNTDOWN = 3;
const OPENING_PADS = [17, 15];

async function ringCenter(page: Page): Promise<{ x: number; y: number }> {
  await expect(page.getByTestId('coach-hold')).toBeVisible();
  const box = (await page.getByTestId('coach-hold').locator('.coach-ring').first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function telemetryHas(page: Page, name: string): Promise<boolean> {
  return page.evaluate((n) => window.__game.telemetry().some((e) => e.e === n), name);
}

test('first run: short countdown, two turrets, fire ring; gone on the first shot and on the second visit', async ({ page }) => {
  const errs = await boot(page, 'coach=1');
  const s0 = await page.evaluate(() => window.__game.getState());
  expect(s0.turrets.map((t) => t.padId).sort()).toEqual([...OPENING_PADS].sort());
  expect(s0.money).toBe(250);
  // start screen: the legend is one line
  await expect(page.getByTestId('legend-line')).toBeVisible();
  await expect(page.locator('.screen.start .glyphs')).toHaveCount(2);

  await page.getByTestId('start-button').click();
  const t0 = Date.now();
  const c = await page.evaluate(() => window.__game.getState().countdown);
  expect(c).toBeLessThanOrEqual(OPENING_COUNTDOWN + 0.1);
  expect(c).toBeGreaterThan(0);

  const ring = page.getByTestId('coach-hold');
  await expect(ring).toBeVisible();
  await expect(ring).toContainText('CLICK TO FIRE');
  const p = await ringCenter(page);
  // the ring never takes input: the point under it is the canvas
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, p)).toBe('game');

  await page.mouse.click(p.x, p.y);
  await expect.poll(() => telemetryHas(page, 'first_shot'), { timeout: 12_000 }).toBe(true);
  expect(Date.now() - t0).toBeLessThan(12_000);
  await expect(ring).toBeHidden();

  // finish the first run (wave 3 cleared or run over) → firstRunDone
  for (let i = 0; i < 40; i++) {
    const done = await page.evaluate(() => (window.__game.profile() as { slices: { flags: { d: { firstRunDone: boolean } } } }).slices.flags.d.firstRunDone);
    if (done) break;
    await page.evaluate(() => window.__game.advance(30));
  }
  await expect.poll(() => page.evaluate(() => (window.__game.profile() as { slices: { flags: { d: { firstRunDone: boolean } } } }).slices.flags.d.firstRunDone)).toBe(true);

  await page.reload();
  await waitReady(page);
  expect((await page.evaluate(() => window.__game.getState())).turrets).toHaveLength(0);
  await page.getByTestId('start-button').click();
  expect(await page.evaluate(() => window.__game.getState().countdown)).toBeGreaterThan(OPENING_COUNTDOWN + 1);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('coach-hold')).toBeHidden();
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('natural first visit gets the opening; a seeded link does not', async ({ browser }) => {
  const a = await browser.newContext();
  const pa = await a.newPage();
  await pa.goto('/?mute&nofx');
  await waitReady(pa);
  expect((await pa.evaluate(() => window.__game.getState())).turrets).toHaveLength(2);
  await a.close();

  const b = await browser.newContext();
  const pb = await b.newPage();
  await pb.goto('/?seed=1&mute&nofx');
  await waitReady(pb);
  expect((await pb.evaluate(() => window.__game.getState())).turrets).toHaveLength(0);
  await b.close();
});

test('returning player (stored best, no firstRunDone) gets no opening and is marked done', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('sunscar.profile.v1')) return; // only seed the first load
    localStorage.setItem('sunscar.profile.v1', JSON.stringify({ v: 1, slices: {
      bests: { v: 1, d: { 'scar:siege:veteran': { score: 900, grade: 'D', wave: 4, at: 1 } } },
    } }));
  });
  const errs = await boot(page, 'coach=1');
  expect((await page.evaluate(() => window.__game.getState())).turrets).toHaveLength(0);
  await page.getByTestId('start-button').click();
  expect(await page.evaluate(() => window.__game.getState().countdown)).toBeGreaterThan(OPENING_COUNTDOWN + 1);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('coach-hold')).toBeHidden();
  expect(await page.evaluate(() => (window.__game.profile() as { slices: { flags: { d: { firstRunDone: boolean } } } }).slices.flags.d.firstRunDone)).toBe(true);
  expect(errs).toEqual([]);
});

test('opening wave preview shows the real opening swarm', async ({ page }) => {
  await boot(page, 'coach=1');
  await page.getByTestId('start-button').click();
  const prev = page.locator('.wprev');
  await expect(prev).toBeVisible();
  await expect(prev.locator('.wi')).toHaveCount(1);
  await expect(prev.locator('.wi[data-enemy="scuttler"]')).toContainText('24');
});

test('build prompt: hinted pad after wave 1; building dismisses it', async ({ page }) => {
  const errs = await boot(page, 'coach=1');
  await page.getByTestId('start-button').click();
  // fire once so the ring is done, then clear wave 1
  const p = await ringCenter(page);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('coach-hold')).toBeHidden();
  for (let i = 0; i < 20; i++) {
    const s = await page.evaluate(() => window.__game.advance(2));
    if (s.stats.wavesCleared >= 1) break;
  }
  const build = page.getByTestId('coach-build');
  await expect(build).toBeVisible();
  // clicking through the arrow hits the pad underneath
  await page.getByTestId('build-pulse').click();
  const pad = await page.evaluate(() => {
    const order = [14, 16, 7, 13, 20, 3];
    const s = window.__game.getState();
    return order.find((id) => s.pads[id]!.turretId === null)!;
  });
  const pp = await page.evaluate((id) => window.__game.padScreenPos(id), pad);
  await page.mouse.click(pp.x, pp.y);
  await expect.poll(() => page.evaluate((id) => window.__game.getState().pads[id]!.turretId !== null, pad)).toBe(true);
  await expect(build).toBeHidden();
  expect(errs).toEqual([]);
});

const PHONES = ['iPhone 15', 'iPhone 15 landscape', 'Pixel 7', 'Pixel 7 landscape'] as const;
for (const name of PHONES) {
  test.describe(`phone: ${name}`, () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { defaultBrowserType, ...device } = devices[name];
    test.use(device);

    test('ring says HOLD TO FIRE and a tap on it fires', async ({ page }) => {
      const errs = await boot(page, 'coach=1');
      await page.getByTestId('start-button').tap();
      const ring = page.getByTestId('coach-hold');
      await expect(ring).toBeVisible();
      await expect(ring).toContainText('HOLD TO FIRE');
      await expect(page.getByTestId('legend-line-touch')).toBeHidden(); // start screen gone
      const p = await ringCenter(page);
      const view = page.viewportSize()!;
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(view.width);
      expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(view.height);
      await page.touchscreen.tap(p.x, p.y);
      await expect.poll(() => telemetryHas(page, 'first_shot'), { timeout: 12_000 }).toBe(true);
      await expect(ring).toBeHidden();
      expect(errs).toEqual([]);
    });
  });
}

test('first run survives select-strip changes: opening, default Skirmish, once only', async ({ page }) => {
  const errs = await boot(page, 'coach=1');
  await expect(page.getByTestId('start-kicker')).toHaveText('FORTRESS DEFENSE · 10 WAVES');
  // a mode change rebuilds the menu state: the one-shot opening must survive it
  await page.getByTestId('start-more').click(); // first run: the options sit behind the toggle
  await page.getByTestId('select-length-siege').click();
  await expect(page.getByTestId('start-kicker')).toHaveText('FORTRESS DEFENSE · 20 WAVES');
  await page.getByTestId('select-difficulty-recruit').click();
  await page.getByTestId('select-length-skirmish').click();
  await expect(page.getByTestId('start-kicker')).toHaveText('FORTRESS DEFENSE · 10 WAVES');
  let s = await page.evaluate(() => window.__game.getState());
  expect(s.turrets.map((t) => t.padId).sort()).toEqual([...OPENING_PADS].sort());
  await page.getByTestId('start-button').click();
  s = await page.evaluate(() => window.__game.getState());
  expect(s.countdown).toBeLessThanOrEqual(OPENING_COUNTDOWN + 0.1);
  expect(s.mods.finalWave).toBe(10);
  // lose, RETRY: no second opening
  await page.evaluate(() => window.__game.advance(900));
  await page.getByTestId('retry-button').click();
  s = await page.evaluate(() => window.__game.getState());
  expect(s.turrets).toHaveLength(0);
  expect(errs).toEqual([]);
});
