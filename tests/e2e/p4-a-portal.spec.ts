// P4-A: the Poki build, served from dist-poki by page.route with a fake SDK (the real one is blocked).
import { execSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { waitReady } from './helpers';

const ORIGIN = 'https://portal-build.test';
const DIST = resolve('dist-poki');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

test.beforeAll(() => { execSync('npm run build:poki', { stdio: 'pipe' }); });

async function open(page: Page, query: string, fakeSdk: boolean): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.route('https://game-cdn.poki.com/**', (r) => r.abort());
  await page.route(`${ORIGIN}/**`, async (r) => {
    const path = new URL(r.request().url()).pathname;
    const file = join(DIST, path === '/' ? 'index.html' : path);
    try {
      await r.fulfill({ body: await readFile(file), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
    } catch {
      await r.fulfill({ status: 404 });
    }
  });
  if (fakeSdk) {
    await page.addInitScript(() => {
      const calls: string[] = [];
      const rec = (n: string) => () => { calls.push(n); return Promise.resolve(); };
      Object.assign(window, { __sdk: calls, PokiSDK: { init: rec('init'), gameLoadingFinished: rec('loaded'), gameplayStart: rec('start'), gameplayStop: rec('stop') } });
    });
  }
  await page.goto(`${ORIGIN}/?${query}`);
  await waitReady(page);
  return errs;
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as { __sdk: string[] }).__sdk);

test('poki build: gameplay calls follow start, input, pause, resume, loss, retry', async ({ page }) => {
  const errs = await open(page, 'seed=1&mute&nofx&test', true);
  const boot = ['init', 'loaded'];
  await expect.poll(() => calls(page)).toEqual(boot);

  await page.getByTestId('start-button').click();
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('countdown');
  await page.waitForTimeout(200);
  expect(await calls(page)).toEqual(boot); // START's own pointerdown does not count

  await page.keyboard.press('Shift');
  await expect.poll(() => calls(page)).toEqual([...boot, 'start']);
  await page.evaluate(() => window.__game.pause(true));
  await expect.poll(() => calls(page)).toEqual([...boot, 'start', 'stop']);
  await page.evaluate(() => window.__game.pause(false));
  await expect.poll(() => calls(page)).toEqual([...boot, 'start', 'stop', 'start']);
  await page.evaluate(() => window.__game.advance(900));
  await expect(page.getByTestId('gameover')).toBeVisible();
  const lost = [...boot, 'start', 'stop', 'start', 'stop'];
  await expect.poll(() => calls(page)).toEqual(lost);
  await expect(page.getByTestId('share-button')).toHaveCount(0);

  await page.getByTestId('retry-button').click();
  await page.waitForTimeout(200);
  expect(await calls(page)).toEqual(lost);
  await page.keyboard.press('Shift');
  await expect.poll(() => calls(page)).toEqual([...lost, 'start']);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('poki build: boots without the SDK and exposes no write hooks', async ({ page }) => {
  const errs = await open(page, 'mute&nofx', false);
  await page.getByTestId('start-button').click();
  await page.keyboard.press('Shift');
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('countdown');
  expect(await page.evaluate(() => typeof window.__game.placeTurret)).toBe('undefined');
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});
