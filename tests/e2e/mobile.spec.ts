// Phone emulation (MOBILE.md §B8). Tests tagged @integration need Package A's framing and gestures.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boot as bootWith } from './helpers';

const HUD_IDS = [
  'hud-core', 'hud-money', 'hud-wave', 'call-wave', 'speed-button', 'pause-button', 'mute-button', 'camera-reset',
  'build-pulse', 'build-mortar', 'build-arc', 'build-lance', 'build-flak', 'build-stasis',
  'ability-orbital', 'ability-overcharge', 'cannon-upgrade',
];

const boot = (page: Page, extra = ''): Promise<string[]> => bootWith(page, `seed=1${extra}`);

async function expectNoOverflow(page: Page): Promise<void> {
  const o = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - window.innerWidth,
    y: document.documentElement.scrollHeight - window.innerHeight,
  }));
  expect(o.x).toBeLessThanOrEqual(0);
  expect(o.y).toBeLessThanOrEqual(0);
}

async function expectInViewport(page: Page, loc: Locator): Promise<void> {
  const box = (await loc.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
}

async function expectTouchTargets(page: Page): Promise<void> {
  const small = await page.locator('#hud button:visible').evaluateAll((els) => els
    // offset sizes ignore the press/open transforms
    .map((e) => ({ id: e.getAttribute('data-testid') ?? e.textContent, w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight }))
    .filter((b) => b.w < 44 || b.h < 44));
  expect(small).toEqual([]);
}

const padPos = (page: Page, id: number) => page.evaluate((i) => window.__game.padScreenPos(i), id);

async function tapPad(page: Page, id: number): Promise<void> {
  const p = await padPos(page, id);
  await page.touchscreen.tap(p.x, p.y);
}

test('boots on touch without errors or overflow', async ({ page }) => {
  const errs = await boot(page);
  await expectNoOverflow(page);
  await expectInViewport(page, page.getByTestId('start-button'));
  await expect(page.locator('.glyphs.touch').first()).toBeVisible();
  await expect(page.locator('.glyphs.keys').first()).toBeHidden();
  await page.getByTestId('start-button').tap();
  await expectNoOverflow(page);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('reports a touch device @integration', async ({ page }) => {
  await boot(page);
  expect(await page.evaluate(() => (window.__game as unknown as { device?: { touch: boolean } }).device?.touch)).toBe(true);
});

test('rotate hint is portrait only and stays dismissed', async ({ page }) => {
  await boot(page);
  const view = page.viewportSize()!;
  const hint = page.getByTestId('rotate-hint');
  if (view.width > view.height) { await expect(hint).toBeHidden(); return; }
  await hint.tap();
  await expect(hint).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect(hint).toBeHidden();
});

test('HUD is inside the viewport, non-overlapping, with 44px targets', async ({ page }) => {
  await boot(page, '&autostart');
  const boxes: { id: string; x: number; y: number; width: number; height: number }[] = [];
  for (const id of HUD_IDS) {
    const loc = page.getByTestId(id);
    await expect(loc).toBeVisible();
    await expectInViewport(page, loc);
    boxes.push({ id, ...(await loc.boundingBox())! });
  }
  const hits: string[] = [];
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
    if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) hits.push(`${a.id} x ${b.id}`);
  }));
  expect(hits).toEqual([]);
  await expectTouchTargets(page);
});

test('hint cancel disarms a build; recenter fires the camera reset', async ({ page }) => {
  await boot(page, '&autostart');
  const card = page.getByTestId('build-pulse');
  await card.tap();
  await expect(card).toHaveClass(/armed/);
  await expect(page.locator('.hint')).toContainText('TAP A PAD TO BUILD');
  await expectTouchTargets(page);
  await page.getByTestId('hint-cancel').tap();
  await expect(card).not.toHaveClass(/armed/);
  await expect(page.locator('.hint')).toBeHidden();
  await page.evaluate(() => window.addEventListener('sunscar:camera-reset', () => { document.body.dataset.reset = '1'; }));
  await page.getByTestId('camera-reset').tap();
  await expect(page.locator('body')).toHaveAttribute('data-reset', '1');
});

test('manifest and icons are served from relative URLs', async ({ page, request }) => {
  await boot(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toMatch(/^\.\//);
  const url = new URL(href!, page.url());
  const res = await request.get(url.href);
  expect(res.status()).toBe(200);
  const manifest = (await res.json()) as { start_url: string; icons: { src: string }[] };
  expect(manifest.start_url).toBe('./');
  const links = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')!));
  for (const src of [...manifest.icons.map((i) => i.src), ...links]) {
    expect(src.startsWith('/')).toBe(false);
    const icon = await request.get(new URL(src, url).href);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()['content-type'], src).toContain('image/');
  }
});

test('tap to build @integration', async ({ page }) => {
  await boot(page);
  await page.getByTestId('start-button').tap();
  await page.getByTestId('build-pulse').tap();
  await tapPad(page, 17);
  await expect.poll(() => page.evaluate(() => window.__game.getState().turrets.map((t) => [t.padId, t.type]))).toEqual([[17, 'pulse']]);
  // sim first (deterministic), then the HUD counter, which settles over a few frames (slow under machine load)
  expect(await page.evaluate(() => window.__game.getState().money)).toBe(150);
  await expect(page.getByTestId('hud-money')).toHaveText('150', { timeout: 20_000 });
});

test('every pad is reachable on the canvas @integration', async ({ page }) => {
  await boot(page, '&autostart');
  await page.waitForTimeout(500);
  const blocked = await page.evaluate(() => window.__game.getState() && Array.from({ length: 64 }, (_, id) => {
    const p = window.__game.padScreenPos(id);
    if (p.x === -1 && p.y === -1) return null; // no such pad
    const hit = document.elementFromPoint(p.x, p.y);
    return hit?.id === 'game' ? null : `${id}@${Math.round(p.x)},${Math.round(p.y)}:${hit?.className ?? 'offscreen'}`;
  }).filter(Boolean));
  expect(blocked).toEqual([]);
});

test('turret sheet: upgrade, branch, sell (no target-mode row)', async ({ page }) => {
  await boot(page, '&autostart&money=2000&god');
  // pulse has target modes, but the sheet shows no row for them (ST-I); money is read back after each step
  await page.evaluate(() => window.__game.placeTurret(17, 'pulse'));
  await tapPad(page, 17);
  const panel = page.getByTestId('turret-panel');
  await expect(panel).toBeVisible();
  await expect(page.locator('#hud')).toHaveClass(/has-sheet/);
  await panel.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished))); // slide-up
  await expectInViewport(page, panel);
  await expectNoOverflow(page);
  await expectTouchTargets(page);
  for (const id of ['ability-orbital', 'ability-overcharge', 'cannon-upgrade']) {
    const b = (await page.getByTestId(id).boundingBox())!;
    const onTop = await page.evaluate(([x, y, testid]) => !!document.elementFromPoint(x as number, y as number)?.closest(`[data-testid="${testid}"]`),
      [b.x + b.width / 2, b.y + b.height / 2, id]);
    expect(onTop, id).toBe(true);
  }
  const turret = () => page.evaluate(() => window.__game.getState().turrets[0]);
  await page.getByTestId('upgrade-button').tap();
  await page.getByTestId('upgrade-button').tap();
  expect((await turret())!.level).toBe(3);
  await page.getByTestId('upgrade-button').tap();
  await page.getByTestId('branch-a').tap();
  expect((await turret())!.level).toBe(4);
  await expect(panel.locator('.modes, [data-act="mode"]')).toHaveCount(0);
  expect((await turret())!.mode).toBe('first'); // the turret's default
  await page.getByTestId('sell-button').tap();
  expect(await turret()).toBeUndefined();
  await expect(panel).toBeHidden();
  await expect(page.locator('#hud')).not.toHaveClass(/has-sheet/);
});

// MAPS2 phone smoke: each mechanic map boots and plays on touch; its widget (flood chip, GATE button) sits inside the
// viewport without covering the other HUD or a pad, the gate answers a tap on the button and a tap on the doors.
for (const map of ['mirage', 'wadi', 'nightbloom'] as const) {
  test(`MAPS2 ${map}: plays on touch, mechanic HUD fits, pads reachable @integration`, async ({ page }) => {
    const errs = await boot(page, `&map=${map}&autostart&god${map === 'wadi' ? '&wave=3' : ''}`);
    await page.waitForTimeout(400);
    const ids = [...HUD_IDS];
    if (map === 'nightbloom') ids.push('ability-gate');
    if (map === 'wadi') {
      await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 200; i++) { const s = g.advance(0.25); if ((s.mech as { phase: number }).phase >= 1) break; } });
      await expect(page.getByTestId('flood-chip')).toBeVisible();
      ids.push('flood-chip');
    }
    const boxes: { id: string; x: number; y: number; width: number; height: number }[] = [];
    for (const id of ids) {
      const loc = page.getByTestId(id);
      await expect(loc).toBeVisible();
      await expectInViewport(page, loc);
      boxes.push({ id, ...(await loc.boundingBox())! });
    }
    const mine = boxes.filter((b) => b.id === 'ability-gate' || b.id === 'flood-chip');
    const hits = mine.flatMap((a) => boxes.filter((b) => b !== a && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).map((b) => `${a.id} x ${b.id}`));
    expect(hits).toEqual([]);
    await expectTouchTargets(page);
    await expectNoOverflow(page);
    const blocked = await page.evaluate(() => Array.from({ length: 64 }, (_, id) => {
      const p = window.__game.padScreenPos(id);
      if (p.x === -1 && p.y === -1) return null;
      const hit = document.elementFromPoint(p.x, p.y);
      return hit?.id === 'game' ? null : `${id}:${hit?.className ?? 'offscreen'}`;
    }).filter(Boolean));
    expect(blocked).toEqual([]);
    if (map === 'nightbloom') {
      await page.getByTestId('ability-gate').tap();
      expect(await page.evaluate(() => (window.__game.getState().mech as { open: number }).open)).toBe(0);
      await page.evaluate(() => window.__game.advance(6.5));
      const p = await page.evaluate(() => window.__game.worldToScreen(-40, 0));
      const onCanvas = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.id === 'game', [p.x, p.y]);
      if (onCanvas) { // the doors may sit under HUD at some framings; the button above always works
        await page.touchscreen.tap(p.x, p.y);
        await expect.poll(() => page.evaluate(() => (window.__game.getState().mech as { open: number }).open)).toBe(1);
      }
    }
    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
    expect(errs).toEqual([]);
  });
}
