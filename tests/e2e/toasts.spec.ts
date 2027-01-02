// Feat toasts (RELEASE_REVIEW_2 M3): never over a screen title or a focused control. Runs on desktop (1280×720), the
// Deck layout (1280×800) and, through the phone projects, on phones.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

/** What a visible toast intersects: titles and kickers of open screens, and the focused element. */
const covered = (page: Page) => page.evaluate(() => {
  const shown = (n: Element) => n.getClientRects().length > 0 && n.checkVisibility({ visibilityProperty: true });
  const toasts = [...document.querySelectorAll('.toast')].filter(shown).map((n) => n.getBoundingClientRect());
  const targets = [...document.querySelectorAll('#overlay .screen:not(.hidden) :is(h1, h2, h3, .kicker)'), document.activeElement!]
    .filter((n) => n !== document.body && shown(n));
  return targets.filter((n) => {
    const b = n.getBoundingClientRect();
    return toasts.some((a) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
  }).map((n) => n.getAttribute('data-testid') ?? n.textContent);
});

/** No toast over anything for a second (long enough for a held queue to have leaked one). */
async function expectClear(page: Page): Promise<void> {
  for (let i = 0; i < 5; i++) {
    expect(await covered(page)).toEqual([]);
    await expect(page.locator('.toast:visible')).toHaveCount(0);
    await page.waitForTimeout(200);
  }
}

for (const layout of ['default', 'desktop', 'deck'] as const) {
  test(`feat toasts wait for the field: ${layout}`, async ({ page }, info) => {
    const phone = !['chromium', 'deck'].includes(info.project.name);
    test.skip(phone && layout !== 'default', 'phones use their own viewport');
    if (layout !== 'default') await page.setViewportSize({ width: 1280, height: layout === 'deck' ? 800 : 720 });
    const errs = await boot(page, `seed=3${layout === 'deck' ? '&deck' : ''}`);
    await page.getByTestId('start-button').click();
    expect((await page.evaluate(() => window.__game.advance(900))).phase).toBe('lost');

    await expect(page.getByTestId('gameover')).toBeVisible();
    await expectClear(page);
    await page.getByTestId('over-menu-button').click();
    await expectClear(page);
    await page.getByTestId('arsenal-open').click();
    await expectClear(page);
    await page.getByTestId('arsenal-close').click();

    // back on the field: the feats arrive
    await page.getByTestId('start-button').click();
    await expect(page.getByTestId('toast')).toContainText('FIRST STAND');
    await expect(page.getByTestId('toast')).toHaveCount(1);
    await page.waitForTimeout(600); // entrance animation
    const box = (await page.getByTestId('toast').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
    expect(await covered(page)).toEqual([]);
    expect(errs).toEqual([]);
  });
}
