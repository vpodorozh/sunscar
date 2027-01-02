// P1-0: debug-hook gating, profile export / reset / import, app bus telemetry.
import { expect, test } from '@playwright/test';
import { boot, waitReady } from './helpers';

type Doc = { v: number; slices: Record<string, { v: number; d: Record<string, unknown> }> };
const flagsOf = (doc: unknown) => (doc as Doc).slices.flags!.d;

test('write methods are absent without ?test; read methods stay', async ({ page }) => {
  await page.goto('/?seed=1&mute&nofx');
  await waitReady(page);
  const shape = await page.evaluate(() => {
    const g = window.__game as unknown as Record<string, unknown>;
    return {
      placeTurret: typeof g.placeTurret, advance: typeof g.advance, start: typeof g.start,
      getState: typeof g.getState, telemetry: typeof g.telemetry, profile: typeof g.profile,
      quality: typeof (window as unknown as { __quality?: unknown }).__quality,
    };
  });
  expect(shape).toEqual({
    placeTurret: 'undefined', advance: 'undefined', start: 'undefined',
    getState: 'function', telemetry: 'function', profile: 'function', quality: 'undefined',
  });
});

test('telemetry records boot and run events', async ({ page }) => {
  const errs = await boot(page, 'seed=1');
  const boot0 = await page.evaluate(() => window.__game.telemetry());
  expect(boot0.find((e) => e.e === 'app_boot')).toEqual({ e: 'app_boot', firstVisit: true });
  await page.getByTestId('start-button').click();
  await page.evaluate(() => window.__game.fireCannon(50, -40));
  await page.evaluate(() => window.__game.advance(600));
  const names = (await page.evaluate(() => window.__game.telemetry())).map((e) => e.e);
  expect(names).toEqual(expect.arrayContaining(['app_boot', 'run_start', 'first_shot', 'wave_clear', 'run_end']));
  expect(names.filter((n) => n === 'run_end')).toHaveLength(1);
  await page.getByTestId('retry-button').click();
  const after = (await page.evaluate(() => window.__game.telemetry())).map((e) => e.e);
  expect(after.slice(-2)).toEqual(['retry', 'run_start']);
  // second boot is not a first visit
  await page.reload();
  await waitReady(page);
  expect((await page.evaluate(() => window.__game.telemetry())).find((e) => e.e === 'app_boot')).toEqual({ e: 'app_boot', firstVisit: false });
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('export → reset → import restores rotateHintSeen', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const errs = await boot(page, 'seed=1');
  // legacy key → migrated into flags on the next load
  await page.evaluate(() => localStorage.setItem('sunscar.rotate-hint', '1'));
  await page.reload();
  await waitReady(page);
  expect(flagsOf(await page.evaluate(() => window.__game.profile())).rotateHintSeen).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('sunscar.rotate-hint'))).toBeNull();

  await page.getByTestId('start-button').click();
  await page.evaluate(() => window.__game.pause(true));
  await expect(page.getByTestId('profile-export')).toBeHidden(); // not on the pause screen
  await page.getByTestId('settings-open').click();
  await page.getByTestId('settings-profile').click();
  await expect(page.getByTestId('profile-export')).toBeVisible();

  await page.getByTestId('profile-export').click();
  const code = await page.getByTestId('profile-code').inputValue();
  expect(code).toMatch(/^SSC1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);

  await page.getByTestId('profile-reset').click();
  await expect(page.getByTestId('profile-reset-cancel')).toBeFocused();
  await page.getByTestId('profile-reset-confirm').click(); // a short press does nothing
  expect(flagsOf(await page.evaluate(() => window.__game.profile())).rotateHintSeen).toBe(true);
  await page.getByTestId('profile-reset-confirm').focus();
  await page.keyboard.down('Enter');
  await expect(page.getByTestId('profile-status')).toHaveText('Profile reset');
  await page.keyboard.up('Enter');
  expect(flagsOf(await page.evaluate(() => window.__game.profile())).rotateHintSeen).toBe(false);

  await page.getByTestId('profile-import').click();
  await page.getByTestId('profile-code').pressSequentially('p 1');
  await page.getByTestId('profile-code').fill('SSC1.garbage.00000000');
  await page.getByTestId('profile-apply').click();
  await expect(page.getByTestId('profile-status')).toHaveText('Code is damaged');
  await page.getByTestId('profile-code').fill(code);
  await page.getByTestId('profile-apply').click();
  await expect(page.getByTestId('profile-status')).toHaveText('Profile imported');
  expect(flagsOf(await page.evaluate(() => window.__game.profile())).rotateHintSeen).toBe(true);

  // typing in the code box did not trigger game shortcuts (still paused)
  expect(await page.evaluate(() => window.__game.getState().paused)).toBe(true);
  // persisted
  await page.reload();
  await waitReady(page);
  expect(flagsOf(await page.evaluate(() => window.__game.profile())).rotateHintSeen).toBe(true);
  expect(errs).toEqual([]);
});

test('screens expose empty, collapsed slots', async ({ page }) => {
  await boot(page, 'seed=1');
  const slots = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.slot')].map((n) => `${n.dataset.screen}:${n.dataset.slot}`));
  expect(slots.sort()).toEqual([
    'over:next', 'over:rewards', 'over:score', 'over:share', 'pause:footer', 'pause:settings',
    'start:campaign', 'start:daily', 'start:footer', 'start:meta', 'start:modes', 'start:resume',
  ]);
  // `meta` holds SETTINGS (P1-C), `modes` the select strip (P2-B), `daily` the Daily Strike entry (P2-D), `campaign`
  // the CAMPAIGN button (CAMPAIGN §2.1)
  const startSlots = page.locator('.screen.start .slot:not([data-slot="meta"]):not([data-slot="modes"]):not([data-slot="daily"]):not([data-slot="campaign"])');
  for (let i = 0; i < (await startSlots.count()); i++) await expect(startSlots.nth(i)).toBeHidden();
});
