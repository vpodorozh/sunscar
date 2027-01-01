// P3-0: build bar from the turret registry (stubs hidden in a normal build) and the 8-card layouts, forced with
// `?allturrets`: desktop one row, phone portrait 2 × 4, phone landscape one scrollable row. Phone viewports are
// emulated inside the desktop `chromium` project (isMobile + hasTouch → pointer: coarse) so package agents cover them.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { boot } from './helpers';

const P1 = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis'];
const ALL = [...P1, 'rail', 'mine'];

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function box(loc: Locator): Promise<Box> {
  const b = await loc.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

async function cards(page: Page): Promise<string[]> {
  return page.locator('[data-testid="build-bar"] .card:visible').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('build-', '')));
}

async function phone(browser: Browser, width: number, height: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  return ctx.newPage();
}

test('normal build: the bar shows the six phase-1 turrets; Arsenal-locked P3-B cards stay hidden', async ({ page }) => {
  const errs = await boot(page, 'seed=1');
  expect(await cards(page)).toEqual(P1);
  await expect(page.getByTestId('build-rail')).toBeHidden(); // P3-B: available but locked until bought
  await expect(page.getByTestId('build-bar')).not.toHaveClass(/many/);
  expect(errs).toEqual([]);
});

test('desktop 1280×720: eight cards in one row, clear of the ability block', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errs = await boot(page, 'seed=1&allturrets');
  await page.evaluate(() => window.__game.start());
  expect(await cards(page)).toEqual(ALL);
  const boxes = await Promise.all(ALL.map((t) => box(page.getByTestId(`build-${t}`))));
  expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
  const abil = await box(page.locator('.abil'));
  expect(overlaps(await box(page.getByTestId('build-bar')), abil)).toBe(false);
  expect(errs).toEqual([]);
});

test('phone portrait 360×740: eight cards in 2 rows × 4, inside the viewport, clear of the abilities', async ({ browser }) => {
  const page = await phone(browser, 360, 740);
  const errs = await boot(page, 'seed=1&allturrets');
  await page.evaluate(() => window.__game.start());
  expect(await cards(page)).toEqual(ALL);
  const boxes = await Promise.all(ALL.map((t) => box(page.getByTestId(`build-${t}`))));
  const rows = [...new Set(boxes.map((b) => Math.round(b.y)))];
  expect(rows).toHaveLength(2);
  for (const b of boxes) {
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(360.5);
    expect(b.y + b.height).toBeLessThanOrEqual(740.5);
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
  }
  const bar = await box(page.getByTestId('build-bar'));
  expect(overlaps(bar, await box(page.locator('.abil')))).toBe(false);
  await page.screenshot({ path: test.info().outputPath('p3-0-bar-portrait.png') });
  expect(errs).toEqual([]);
  await page.context().close();
});

test('phone landscape 640×360: one scrollable row that snaps and stays clear of the abilities', async ({ browser }) => {
  const page = await phone(browser, 640, 360);
  const errs = await boot(page, 'seed=1&allturrets');
  await page.evaluate(() => window.__game.start());
  expect(await cards(page)).toEqual(ALL);
  const bar = page.getByTestId('build-bar');
  const boxes = await Promise.all(ALL.map((t) => box(page.getByTestId(`build-${t}`))));
  expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
  expect(overlaps(await box(bar), await box(page.locator('.abil')))).toBe(false);
  const scroll = await bar.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, snap: getComputedStyle(el).scrollSnapType }));
  expect(scroll.sw).toBeGreaterThan(scroll.cw);
  expect(scroll.snap).toContain('x');
  // the last card is reachable
  await page.getByTestId('build-mine').scrollIntoViewIfNeeded();
  const last = await box(page.getByTestId('build-mine'));
  const barBox = await box(bar);
  expect(last.x + last.width).toBeLessThanOrEqual(barBox.x + barBox.width + 1);
  await page.screenshot({ path: test.info().outputPath('p3-0-bar-landscape.png') });
  expect(errs).toEqual([]);
  await page.context().close();
});
