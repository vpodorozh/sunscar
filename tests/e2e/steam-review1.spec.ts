// Release review #1: first-run start screen (S6), key rebinding (S7), pad hold-to-erase (S5).
import { expect, test } from '@playwright/test';
import { boot, waitReady } from './helpers';
import { FAKE_GAMEPAD_SCRIPT, setFakeGamepad } from './pad';

test('first run shows START and SETTINGS only; MORE OPTIONS reveals the rest; a finished first run keeps it', async ({ page }) => {
  await boot(page, 'coach=1');
  await expect(page.getByTestId('start-button')).toBeVisible();
  await expect(page.getByTestId('settings-open-start')).toBeVisible();
  for (const id of ['select-strip', 'arsenal-open', 'rivals-open']) await expect(page.getByTestId(id)).toBeHidden();
  await page.getByTestId('start-more').click();
  await expect(page.getByTestId('select-strip')).toBeVisible();
  await expect(page.getByTestId('arsenal-open')).toBeVisible();
  await page.getByTestId('start-button').click();
  await page.evaluate(() => { for (let i = 0; i < 100 && window.__game.getState().phase !== 'lost'; i++) window.__game.advance(30); });
  await page.reload();
  await waitReady(page);
  await expect(page.getByTestId('select-strip')).toBeVisible();
  await expect(page.getByTestId('start-more')).toBeHidden();
});

test('a rebound key works, swaps on conflict, persists and resets', async ({ page }) => {
  const errs = await boot(page, 'seed=1');
  await page.getByTestId('settings-open-start').click();
  await page.getByTestId('settings-controls').click();
  await page.getByTestId('key-pause').click();
  await page.keyboard.press('KeyU'); // taken by UPGRADE: swapped
  await expect(page.getByTestId('key-pause').locator('kbd')).toHaveText('U');
  await expect(page.getByTestId('key-upgrade').locator('kbd')).toHaveText('P');
  await expect(page.getByTestId('keys-status')).toContainText('UPGRADE');
  await page.getByTestId('key-sell').click();
  await page.keyboard.press('Escape'); // stops listening, the page stays
  await expect(page.getByTestId('key-sell').locator('kbd')).toHaveText('X');
  await page.keyboard.press('Escape'); // back to the first page
  await page.keyboard.press('Escape'); // close
  await expect(page.getByTestId('settings-panel')).toBeHidden();

  await page.reload();
  await waitReady(page);
  await page.getByTestId('start-button').click();
  await page.keyboard.press('KeyU');
  await expect(page.getByTestId('resume-button')).toBeVisible();
  await expect(page.getByTestId('resume-button').locator('kbd')).toHaveText('U');
  await page.getByTestId('settings-open').click();
  await page.getByTestId('settings-controls').click();
  await page.getByTestId('keys-reset').click();
  await expect(page.getByTestId('key-pause').locator('kbd')).toHaveText('P');
  expect(errs).toEqual([]);
});

test('pad: profile reset needs A held on HOLD TO ERASE; B drops the confirm, then leaves the page', async ({ page }) => {
  await page.addInitScript(FAKE_GAMEPAD_SCRIPT);
  await boot(page, 'deck');
  await page.getByTestId('settings-open-start').click();
  await page.getByTestId('settings-profile').click();
  await page.getByTestId('profile-reset').click();
  await expect(page.getByTestId('profile-reset-cancel')).toBeFocused();
  const press = async (button: Parameters<typeof setFakeGamepad>[1], ms: number) => {
    await setFakeGamepad(page, button);
    await page.waitForTimeout(ms);
    await setFakeGamepad(page, { buttons: {} });
    await page.waitForTimeout(600);
  };
  await press({ buttons: { b: 1 } }, 600);
  await expect(page.getByTestId('profile-confirm')).toBeHidden();
  await page.getByTestId('profile-reset').click();
  await press({ buttons: { right: 1 } }, 600);
  await expect(page.getByTestId('profile-reset-confirm')).toBeFocused();
  await press({ buttons: { a: 1 } }, 600); // let go early
  await expect(page.getByTestId('profile-status')).toHaveText('');
  await setFakeGamepad(page, { buttons: { a: 1 } });
  await expect(page.getByTestId('profile-status')).toHaveText('Profile reset');
  await setFakeGamepad(page, { buttons: {} });
  await page.waitForTimeout(600);
  await press({ buttons: { b: 1 } }, 600);
  await expect(page.getByTestId('settings-main')).toBeVisible();
});
