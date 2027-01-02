// The generated player guide (scripts/build-guide.ts → public/guide.html).
import { expect, test } from '@playwright/test';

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
