// RELEASE_REVIEW_1 B1 (MENU from pause and result screens) and B2 (paste a replay / challenge code into RIVALS).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { boot } from './helpers';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/replay-scar.json', import.meta.url), 'utf8')) as { code: string; hash: string };
const WEB = 'https://vpodorozh.github.io/sunscar/';

const phase = (page: Page) => page.evaluate(() => window.__game.getState().phase);
const runEnds = (page: Page) => page.evaluate(() => window.__game.telemetry().filter((e) => e.e === 'run_end').length);

test('pause MENU: an unsaved run asks once (KEEP PLAYING focused), LEAVE RUN returns to a working start screen', async ({ page }) => {
  const errs = await boot(page, 'seed=5');
  await page.evaluate(() => { window.__game.start(); window.__game.advance(40); window.__game.pause(true); });
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await page.getByTestId('pause-menu-button').click();
  await expect(page.getByTestId('menu-confirm')).toBeVisible();
  await expect(page.getByTestId('menu-confirm-stay')).toBeFocused();
  await expect(page.getByTestId('pause-menu-button')).toBeHidden();
  await page.getByTestId('menu-confirm-stay').click();
  await expect(page.getByTestId('menu-confirm')).toBeHidden();
  await expect(page.getByTestId('pause-menu-button')).toBeFocused();
  // resuming drops a pending question
  await page.getByTestId('pause-menu-button').click();
  await page.evaluate(() => window.__game.pause(false));
  await expect(page.getByTestId('resume-button')).toBeHidden();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(() => window.__game.pause(true));
  await expect(page.getByTestId('menu-confirm')).toBeHidden();
  await page.getByTestId('pause-menu-button').click();
  await page.getByTestId('menu-confirm-leave').click();
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect(page.getByTestId('resume-button')).toBeHidden();
  expect(await phase(page)).toBe('menu');
  expect((await page.evaluate(() => window.__game.getState())).turrets).toHaveLength(0);
  expect(await runEnds(page)).toBe(0);
  await page.getByTestId('start-button').click();
  await expect.poll(() => phase(page)).not.toBe('menu');
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('pause MENU with saving on: the run is kept and CONTINUE resumes it, no question asked', async ({ page }) => {
  const errs = await boot(page, 'seed=5&resume=1');
  await page.evaluate(() => { const g = window.__game; g.start(); g.placeTurret(17, 'pulse'); g.advance(40); g.pause(true); });
  const before = await page.evaluate(() => window.__game.getState());
  expect(before.phase).toBe('playing');
  await page.getByTestId('pause-menu-button').click();
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect(page.getByTestId('menu-confirm')).toBeHidden();
  await expect(page.getByTestId('continue-run')).toBeVisible();
  await page.getByTestId('continue-run').click();
  const after = await page.evaluate(() => window.__game.getState());
  expect(after.tick).toBe(before.tick);
  expect(after.wave).toBe(before.wave);
  expect(after.turrets).toHaveLength(1);
  expect(errs).toEqual([]);
});

test('result MENU: back to the start screen after a defeat, one run_end in total, RETRY still first', async ({ page }) => {
  const errs = await boot(page, 'seed=5');
  await page.evaluate(() => { window.__game.start(); window.__game.advance(900); });
  await expect(page.getByTestId('gameover')).toBeVisible();
  const order = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="gameover"] button'))
    .filter((b) => (b as HTMLElement).offsetParent !== null).map((b) => (b as HTMLElement).dataset.testid));
  expect(order[0]).toBe('retry-button');
  expect(order).toContain('over-menu-button');
  await page.getByTestId('over-menu-button').click();
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect(page.getByTestId('gameover')).toBeHidden();
  expect(await runEnds(page)).toBe(1);
  // the start screen works again: the Arsenal opens
  await page.getByTestId('arsenal-open').click();
  await expect(page.locator('.arsenal-layer')).toBeVisible();
  expect(errs).toEqual([]);
});

test.describe('RIVALS import', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('a pasted web replay link verifies and lands in Rivals; a raw run code becomes the challenge; junk is refused', async ({ page }) => {
    const errs = await boot(page, 'seed=5');
    await page.getByTestId('rivals-open').click();
    await expect(page.getByTestId('rivals-empty')).toBeVisible();
    // junk: refused, nothing rendered from it
    await page.getByTestId('rivals-import-input').fill('<img src=x onerror=alert(1)>');
    await page.getByTestId('rivals-import-go').click();
    await expect(page.getByTestId('rivals-import-msg')).toHaveText('NOT A REPLAY OR CHALLENGE CODE');
    expect(await page.locator('.rv-panel img').count()).toBe(0);
    // PASTE reads the clipboard (pad friendly): the whole share text with a web link
    await page.evaluate((t) => navigator.clipboard.writeText(t), `SUNSCAR · SIEGE · VETERAN\n1 · B\n${WEB}?c=${fixture.code}#r=${fixture.hash}`);
    await page.getByTestId('rivals-paste').click();
    await expect(page.getByTestId('rivals-panel')).toBeHidden();
    await expect(page.getByTestId('replay-panel')).toBeVisible();
    await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
    await expect(page.getByTestId('replay-note')).toHaveText('ADDED TO RIVALS');
    await page.getByTestId('rivals-open').click();
    await expect(page.getByTestId('rivals-entry')).toHaveCount(1);
    // a raw run code
    await page.getByTestId('rivals-import-input').fill(`  ${fixture.code} `);
    await page.getByTestId('rivals-import-input').press('Enter');
    await expect(page.getByTestId('rivals-panel')).toBeHidden();
    await expect(page.getByTestId('challenge-chip')).toBeVisible();
    const cfg = await page.evaluate(() => window.__game.getState());
    expect(cfg.phase).toBe('menu');
    expect(errs).toEqual([]);
    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  });
});

test('S9: QUALITY chosen mid-run says "applies after this run" and lands on MENU; on the start screen it lands on close', async ({ page }) => {
  const errs = await boot(page, 'seed=5');
  const low = () => page.locator('[data-testid="set-quality"] input[value="mobile-low"]');
  const tier = () => page.evaluate(() => document.documentElement.dataset.quality);
  const before = await tier();
  expect(before).not.toBe('mobile-low');
  await page.evaluate(() => { window.__game.start(); window.__game.advance(40); window.__game.pause(true); });
  await page.getByTestId('settings-open').click();
  await expect(page.locator('[data-testid="set-quality"] small')).toHaveText('applies after this run');
  await low().check({ force: true });
  await page.getByTestId('settings-close').click();
  expect(await tier()).toBe(before); // nothing mid-run
  await page.getByTestId('pause-menu-button').click();
  await page.getByTestId('menu-confirm-leave').click();
  await page.waitForLoadState('load');
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true && document.documentElement.dataset.quality)).toBe('mobile-low');
  // start screen: the note says it applies on close, and closing applies it
  await page.getByTestId('settings-open-start').click();
  await expect(page.locator('[data-testid="set-quality"] small')).toHaveText('applies on close');
  await page.locator('[data-testid="set-quality"] input[value="auto"]').check({ force: true });
  await page.getByTestId('settings-close').click();
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true && document.documentElement.dataset.quality)).toBe(before);
  expect(errs).toEqual([]);
});
