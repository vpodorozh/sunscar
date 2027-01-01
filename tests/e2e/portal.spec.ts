// Portal hygiene (PHASE1 P1-D): iframe sizes, no external requests, click-to-first-shot, no host-page scroll.
// `@shots` tests write docs/screenshots and are skipped unless SHOTS=1 (`npm run shots`).
import { expect, test, type Page } from '@playwright/test';
import { boot, bootUrl, waitReady } from './helpers';

const SIZES = [[640, 360], [800, 450], [836, 470], [1031, 580]] as const;

/** Visible HUD buttons outside the viewport, and pairs of visible HUD blocks that overlap. */
const layoutProblems = (page: Page) => page.evaluate(() => {
  const shown = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const name = (e: Element) => e.getAttribute('data-testid') ?? e.className;
  const bad: string[] = [];
  for (const b of [...document.querySelectorAll('#hud button')].filter(shown)) {
    const r = b.getBoundingClientRect();
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) bad.push(`${name(b)} outside`);
  }
  const blocks = [...document.querySelectorAll('#hud > .blk')].filter(shown);
  blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => {
    const p = a.getBoundingClientRect();
    const o = b.getBoundingClientRect();
    if (p.left < o.right - 0.5 && o.left < p.right - 0.5 && p.top < o.bottom - 0.5 && o.top < p.bottom - 0.5) bad.push(`${name(a)} x ${name(b)}`);
  }));
  return bad;
});

const overflow = (page: Page) => page.evaluate(() => ({
  x: Math.max(0, document.documentElement.scrollWidth - innerWidth),
  y: Math.max(0, document.documentElement.scrollHeight - innerHeight),
}));

async function startRun(page: Page): Promise<void> {
  await page.getByTestId('start-button').click();
  await expect(page.getByTestId('pause-button')).toBeVisible();
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('#hud > .tl')!).opacity)).toBe('1');
}

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('fits the frame without overflow or overlap', async ({ page }) => {
      const errs = await boot(page, 'seed=1');
      await expect(page.locator('#boot')).toHaveCount(0);
      expect(await overflow(page)).toEqual({ x: 0, y: 0 });
      await startRun(page);
      expect(await overflow(page)).toEqual({ x: 0, y: 0 });
      expect(await layoutProblems(page)).toEqual([]);
      expect(errs).toEqual([]);
    });

    test('screenshot @shots', async ({ page }) => {
      await boot(page, 'seed=1');
      await page.screenshot({ path: `docs/screenshots/phase1/start-${width}x${height}.png` });
      await startRun(page);
      await page.evaluate(() => window.__game.advance(20));
      await page.screenshot({ path: `docs/screenshots/phase1/run-${width}x${height}.png` });
    });
  });
}

test('boot and 30 s of play make no external requests', async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url);
  });
  await boot(page, 'seed=1');
  await startRun(page);
  await page.evaluate(() => window.__game.advance(30));
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);
});

test('first shot within 12 s of pressing START', async ({ page }) => {
  await boot(page, 'seed=1');
  const t0 = Date.now();
  await page.getByTestId('start-button').click();
  const ground = await page.evaluate(() => window.__game.worldToScreen(30, 12));
  await expect.poll(async () => {
    await page.mouse.click(ground.x, ground.y);
    return page.evaluate(() => window.__game.telemetry().some((e) => e.e === 'first_shot'));
  }, { timeout: 12_000 }).toBe(true);
  expect(Date.now() - t0).toBeLessThanOrEqual(12_000);
});

test('?stats counters survive a reload', async ({ page }) => {
  await boot(page, 'seed=1&stats');
  const stats = page.getByTestId('stats-overlay');
  await expect(stats).toContainText('runs: 0');
  await page.getByTestId('start-button').click();
  await expect(stats).toContainText('runs: 1');
  await page.reload();
  await waitReady(page);
  await expect(stats).toContainText('runs: 1');
  await expect(stats).toContainText('funnel: start');
});

test('embedded: keys and wheel do not scroll the host page, focus loss pauses', async ({ page }) => {
  await page.route('**/host.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><body style="margin:0;height:3000px">
      <iframe src="${bootUrl('seed=1')}" style="width:800px;height:450px;border:0;display:block"></iframe>
      <button id="outside">outside</button></body>`,
  }));
  await page.goto('/host.html');
  const frame = page.frames()[1] ?? (await page.waitForEvent('frameattached'));
  await expect.poll(() => frame.evaluate(() => window.__game?.ready === true).catch(() => false), { timeout: 10_000 }).toBe(true);
  const game = page.frameLocator('iframe');
  const scrollY = () => page.evaluate(() => window.scrollY);

  await page.mouse.move(400, 225);
  await page.mouse.wheel(0, 400); // over the start screen (#overlay)
  await game.getByTestId('start-button').click();
  for (const key of ['ArrowDown', 'ArrowDown', 'Space', 'ArrowRight', 'ArrowUp']) await page.keyboard.press(key);
  await page.mouse.wheel(0, 400); // over the battlefield
  await page.waitForTimeout(300);
  expect(await scrollY()).toBe(0);

  await page.locator('#outside').click();
  await expect(game.getByTestId('resume-button')).toBeVisible();
});
