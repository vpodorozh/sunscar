// P1-C: settings panel (pause + start), persistence, keyboard-only use, reduced motion, physical key mapping.
import { expect, test, type Page } from '@playwright/test';
import { boot, waitReady } from './helpers';

type Doc = { slices: { settings: { d: Record<string, unknown> } } };
const stored = async (page: Page) => ((await page.evaluate(() => window.__game.profile())) as Doc).slices.settings.d;
/** SETTINGS on whichever screen is up: `settings-open` (pause) or `settings-open-start` (start). */
const openButton = (page: Page) => page.locator('[data-testid="settings-open"], [data-testid="settings-open-start"]').filter({ visible: true });

async function pauseAndOpen(page: Page): Promise<void> {
  await page.getByTestId('start-button').click();
  await page.evaluate(() => window.__game.pause(true));
  // screens swap on the next frame: wait for the pause screen before picking the visible SETTINGS button
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await expect(page.getByTestId('start-button')).toBeHidden();
  await openButton(page).click();
  await expect(page.getByTestId('settings-panel')).toBeVisible();
}

test('open from pause, set shake 0, persists across reload', async ({ page }) => {
  const errs = await boot(page, 'seed=1');
  await pauseAndOpen(page);
  await page.getByTestId('set-shake').fill('0');
  await page.getByTestId('set-master').fill('40');
  await page.getByTestId('set-numbers').uncheck({ force: true });
  await page.getByTestId('set-speed').getByText('2×').click();
  await page.getByTestId('settings-close').click();
  await expect(page.getByTestId('settings-panel')).toBeHidden();
  await page.reload();
  await waitReady(page);
  expect(await stored(page)).toMatchObject({ shake: 0, master: 0.4, damageNumbers: false, speed: 2 });
  await openButton(page).click(); // start screen
  await expect(page.getByTestId('set-shake')).toHaveValue('0');
  await page.getByTestId('settings-close').click();
  await page.getByTestId('start-button').click();
  expect(await page.evaluate(() => window.__game.getState().speed)).toBe(2);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('reduced-motion first visit defaults to shake 0 and reduced flashes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page, 'seed=1');
  expect(await stored(page)).toMatchObject({ shake: 0, flash: 'reduced', hitstop: false });
  await openButton(page).click();
  await expect(page.getByTestId('set-shake')).toHaveValue('0');
  await expect(page.getByTestId('set-flash')).toBeChecked();
});

test('keyboard only: Tab / Enter open, change and close without reaching the game', async ({ page }) => {
  await boot(page, 'seed=1');
  await page.getByTestId('start-button').click();
  await page.keyboard.press('KeyP');
  // screens swap on the next frame (slow first frames under SwiftShader): wait for the pause screen itself
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await expect(page.getByTestId('start-button')).toBeHidden();
  await expect(openButton(page)).toBeVisible();
  const tabTo = async (id: string) => {
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate(() => document.activeElement?.getAttribute('data-testid')) === id) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`cannot Tab to ${id}`);
  };
  await tabTo('settings-open');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('set-master')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  expect((await stored(page)).master).toBe(0.95);
  await tabTo('set-hitstop');
  await page.keyboard.press('Space');
  expect((await stored(page)).hitstop).toBe(false);
  await page.keyboard.press('KeyP'); // swallowed: still paused behind the panel
  expect(await page.evaluate(() => window.__game.getState().paused)).toBe(true);
  await tabTo('settings-close');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('settings-panel')).toBeHidden();
  await expect(openButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-panel')).toBeHidden();
  expect(await page.evaluate(() => window.__game.getState().paused)).toBe(true);
});

test('AZERTY: physical KeyA pans the camera and does not arm orbital', async ({ page }) => {
  await boot(page, 'seed=1');
  await page.getByTestId('start-button').click();
  const before = await page.evaluate(() => window.__game.camera().focusX);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'q' })));
  await expect.poll(() => page.evaluate(() => window.__game.camera().focusX)).not.toBe(before);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA', key: 'q' })));
  await expect(page.getByTestId('ability-orbital')).not.toHaveClass(/active/);
});

for (const [w, h] of [[360, 740], [640, 360]] as const) {
  test(`panel fits ${w}x${h} without overflow`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await boot(page, 'seed=1');
    await openButton(page).tap();
    const layer = page.locator('.settings-layer');
    const o = await layer.evaluate((n) => ({
      x: n.scrollWidth - n.clientWidth, y: n.scrollHeight - n.clientHeight,
      dx: document.documentElement.scrollWidth - window.innerWidth,
    }));
    expect(o.x).toBeLessThanOrEqual(0);
    expect(o.y).toBeLessThanOrEqual(0);
    expect(o.dx).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/p1-c-settings-${w}x${h}.png` });
    await context.close();
  });
}
