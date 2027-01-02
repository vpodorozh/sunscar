// The generated player guide (scripts/build-guide.ts → public/guide.html).
import { expect, test } from '@playwright/test';
import { boot } from './helpers';

test('player guide renders its sections and icons without horizontal scroll', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (r) => { if (!r.url().includes('localhost')) external.push(r.url()); });
  await page.goto('/guide.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('SUNSCAR player guide');
  for (const id of ['basics', 'controls', 'hud', 'turrets', 'enemies', 'abilities', 'fortress', 'maps', 'modes', 'mutators', 'arsenal', 'app']) {
    await expect(page.locator(`section#${id} h2`)).toBeVisible();
    await expect(page.locator(`nav a[href="#${id}"]`)).toHaveCount(1);
  }
  await expect(page.locator('#turrets li .i svg')).toHaveCount(8);
  await expect(page.locator('#enemies li .i svg')).toHaveCount(13);
  await expect(page.locator('#enemies li .i svg').first()).toBeVisible();
  await expect(page.locator('#fortress li .i svg').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(external).toEqual([]);
});

test('SETTINGS → GUIDE opens the guide in a new tab', async ({ page }) => {
  const errs = await boot(page);
  await page.getByTestId('settings-open-start').click();
  const guide = page.getByTestId('settings-guide');
  await expect(guide).toBeVisible();
  const [tab] = await Promise.all([page.context().waitForEvent('page'), guide.click()]);
  await tab.waitForLoadState();
  expect(new URL(tab.url()).pathname).toMatch(/\/guide\.html$/);
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('SUNSCAR player guide');
  // the game tab keeps its settings panel open
  await expect(page.getByTestId('settings-panel')).toBeVisible();
  expect(errs).toEqual([]);
});
