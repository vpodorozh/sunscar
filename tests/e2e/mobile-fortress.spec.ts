// Fortress Works on phones (FORTRESS §4.6): tapping the fortress (or the FORT chip) opens a docked sheet — bottom in
// portrait, right-hand in landscape — that fits the viewport, has ≥ 44 px targets, and covers no live HUD control.
// Runs in the phone projects (playwright.config.ts `phone()`).
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const rect = (page: Page, sel: string) => page.evaluate((q) => {
  const out: { sel: string; x: number; y: number; w: number; h: number }[] = [];
  for (const n of document.querySelectorAll<HTMLElement>(q)) {
    if (!n.checkVisibility({ visibilityProperty: true })) continue;
    const r = n.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ sel: q, x: r.x, y: r.y, w: r.width, h: r.height });
  }
  return out;
}, sel);
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;

async function sheetCheck(page: Page): Promise<void> {
  const errs = await boot(page, 'seed=1&money=40000');
  await page.evaluate(() => window.__game.start());
  await page.waitForTimeout(800);
  const panel = page.getByTestId('fort-panel');

  // tap the fortress itself when it is on screen and not under HUD chrome; the FORT chip always works
  const p = await page.evaluate(() => window.__game.worldToScreen(54, 0));
  const onCanvas = await page.evaluate(({ x, y }) => x > 0 && y > 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y)?.tagName === 'CANVAS', p);
  if (onCanvas) {
    await page.touchscreen.tap(p.x, p.y);
    await expect(panel).toBeVisible();
    expect((await page.evaluate(() => window.__game.getState())).abilities.cannon.cd).toBe(0); // the tap did not fire
    await page.getByTestId('fort-close').tap();
    await expect(panel).toBeHidden();
  }
  await page.getByTestId('fort-chip').tap();
  await expect(panel).toBeVisible();
  const forged = () => page.evaluate(() => window.__game.getState().fort?.forged ?? 0);
  await page.getByTestId('fort-forge').tap();
  await expect.poll(forged).toBe(1);
  await page.getByTestId('fort-forge').tap();
  await expect.poll(forged).toBe(2); // owner report: a second forge must always go through
  await page.getByTestId('fort-card-array').tap();
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.fort?.array).toBe(1);
  await page.getByTestId('fort-forge').tap();
  await expect.poll(forged).toBe(3); // and forging keeps working after buying a card
  await page.waitForTimeout(300); // sheet-in animation

  const vp = page.viewportSize()!;
  const [pr] = await rect(page, '#fort-panel');
  expect(pr, 'panel').toBeDefined();
  expect(pr!.x).toBeGreaterThanOrEqual(-1);
  expect(pr!.y).toBeGreaterThanOrEqual(-1);
  expect(pr!.x + pr!.w).toBeLessThanOrEqual(vp.width + 1);
  expect(pr!.y + pr!.h).toBeLessThanOrEqual(vp.height + 1);
  // every control inside the sheet is reachable (inside the viewport) and at least 44 px tall
  for (const c of [...await rect(page, '#fort-panel .fc'), ...await rect(page, '#fort-panel .fp-forge'), ...await rect(page, '#fort-panel .fp-x')]) {
    expect(c.h, c.sel).toBeGreaterThanOrEqual(44);
    expect(c.y + c.h, c.sel).toBeLessThanOrEqual(vp.height + 1);
  }
  // the sheet covers no visible HUD control (build bar, ability buttons, top bar, call-wave)
  const chrome = [
    ...await rect(page, '#hud > .build .card'), ...await rect(page, '#hud > .abil .ab'),
    ...await rect(page, '#hud > .tl'), ...await rect(page, '#hud > .tc'), ...await rect(page, '#hud > .tr button'),
  ];
  for (const c of chrome) expect(overlap(pr!, c), `${c.sel} at ${Math.round(c.x)},${Math.round(c.y)}`).toBe(false);

  await page.getByTestId('fort-close').tap();
  await expect(panel).toBeHidden();
  expect(errs).toEqual([]);
}

test('the fortress sheet opens by tap, fits, has big targets and covers no HUD control', async ({ page }) => sheetCheck(page));

// the small phones of the layout contract (360 × 740 portrait, 640 × 360 landscape), once (iPhone 15 project)
for (const viewport of [{ width: 360, height: 740 }, { width: 640, height: 360 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });
    test('the fortress sheet fits', async ({ page }, info) => {
      test.skip(info.project.name !== 'iphone-15', 'one project is enough for the extra sizes');
      await sheetCheck(page);
    });
  });
}
