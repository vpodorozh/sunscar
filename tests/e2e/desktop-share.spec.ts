// RELEASE_REVIEW_1 B2 in the Electron shell: SHARE copies a link that opens on the web (never app://), and the
// RIVALS import takes it back in (the desktop app cannot open links). Builds dist-steam and desktop/out first.
import { _electron as electron, expect, test } from '@playwright/test';
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitReady } from './helpers';

const ROOT = process.cwd();
const WEB = 'https://vpodorozh.github.io/sunscar/';
let userData = '';

test.beforeAll(() => {
  test.setTimeout(240_000);
  execSync('npm run build:steam && npm run desktop:build', { cwd: ROOT, stdio: 'ignore' });
  userData = mkdtempSync(join(tmpdir(), 'sunscar-desktop-share-'));
});
test.afterAll(() => { if (userData) rmSync(userData, { recursive: true, force: true }); });

test('SHARE copies a web link with no app://; pasting it into RIVALS verifies the replay', async () => {
  test.setTimeout(180_000);
  const app = await electron.launch({
    args: ['.'], cwd: ROOT,
    env: { ...process.env, SUNSCAR_USER_DATA: userData, SUNSCAR_HIDDEN: '1', SUNSCAR_QUERY: '?mute&nofx&test&seed=77' } as Record<string, string>,
  });
  const page = await app.firstWindow();
  await waitReady(page);
  expect(page.url()).toMatch(/^app:\/\//);
  await page.evaluate(() => {
    const g = window.__game;
    g.start();
    g.placeTurret(0, 'pulse');
    g.placeTurret(3, 'mortar');
    g.advance(900);
  });
  await expect(page.getByTestId('gameover')).toBeVisible();
  await expect.poll(async () => {
    await page.getByTestId('share-button').click();
    return page.evaluate(() => navigator.clipboard.readText());
  }, { timeout: 30_000 }).toContain('#r=');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).not.toContain('app://');
  const link = text.split('\n').at(-1)!;
  expect(link.startsWith(`${WEB}?c=`)).toBe(true);
  expect(await page.locator('body').innerText()).not.toContain('app://');

  // back to the menu, paste the whole share text into RIVALS
  await page.getByTestId('over-menu-button').click();
  await expect(page.getByTestId('start-button')).toBeVisible();
  await page.getByTestId('rivals-open').click();
  await page.getByTestId('rivals-paste').click();
  await expect(page.getByTestId('rivals-panel')).toBeHidden();
  await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 60_000 });
  await page.getByTestId('rivals-open').click();
  await expect(page.getByTestId('rivals-entry')).toHaveCount(1);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  await app.close();
});
