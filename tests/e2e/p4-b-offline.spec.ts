// P4-B: offline PWA and safe updates.
// - offline: the preview build (registration opted in with `?sw=1` on localhost) works offline after one visit.
// - update / kill: worker script requests cannot be routed by Playwright, so dist/ is copied to temp dirs and served by
//   a small static server under /sunscar/ (the Pages subpath). A "deploy" swaps the served dir for one whose worker
//   has another build id; `sw-kill.json` {"kill":true} retires the worker.
// - the manifest's Daily shortcut and the install hint.
import { expect, test, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { dailyConfig } from '../../src/app/rotation';
import { boot, bootUrl, waitReady } from './helpers';

const NEXT_BUILD = 'e2e-next';

async function swActive(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const w = reg.active!;
    if (w.state !== 'activated') await new Promise<void>((r) => w.addEventListener('statechange', () => { if (w.state === 'activated') r(); }));
    return reg.scope;
  });
}

/** Version reported by the worker controlling the page (null: uncontrolled). */
function controllerVersion(page: Page): Promise<string | null> {
  return page.evaluate(() => new Promise<string | null>((resolve) => {
    const c = navigator.serviceWorker.controller;
    if (!c) { resolve(null); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve((e.data as { version: string }).version);
    c.postMessage({ type: 'version' }, [ch.port2]);
  }));
}

const sunscarCaches = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('sunscar-')));

test('works offline after one visit', async ({ page, context }) => {
  const errs = await boot(page, '?sw=1');
  const scope = await swActive(page);
  expect(new URL(scope).pathname).toBe('/');
  expect(await sunscarCaches(page)).toHaveLength(1);

  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  expect(await controllerVersion(page)).toMatch(/^[\w.-]+-[0-9a-f]{8}$/);
  // a shared link's query is ignored by the offline fallback
  await page.goto(bootUrl('?sw=1&c=whatever'));
  await waitReady(page);
  await page.getByTestId('start-button').click();
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
  // 1.3.0: the player guide is precached and opens offline too (Settings → GUIDE)
  await page.goto('/guide.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('SUNSCAR player guide');
  await context.setOffline(false);
  expect(errs.filter((e) => !/Failed to load resource|net::ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
});

test('Daily shortcut (?go=daily) starts today\'s Daily Strike and drops the param', async ({ page }) => {
  const DAY = '2027-01-01';
  const errs = await boot(page, `?go=daily&daily=${DAY}`);
  await expect.poll(() => page.evaluate(() => window.__game.getState().seed)).toBe(dailyConfig(DAY).seed);
  expect(await page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
  expect(new URL(page.url()).searchParams.has('go')).toBe(false);
  expect(errs).toEqual([]);
});

test('install hint from the second session; dismissal is remembered', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __prompted: number }).__prompted = 0;
    addEventListener('load', () => setTimeout(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt(): Promise<void>; userChoice: Promise<unknown> };
      e.prompt = () => { (window as unknown as { __prompted: number }).__prompted++; return Promise.resolve(); };
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      dispatchEvent(e);
    }, 50));
  });
  await boot(page, '?hint=1');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('pwa-install')).toBeHidden(); // first session
  await page.reload();
  await waitReady(page);
  await expect(page.getByTestId('pwa-install')).toBeVisible();
  await page.getByTestId('pwa-install-go').click();
  expect(await page.evaluate(() => (window as unknown as { __prompted: number }).__prompted)).toBe(1);
  await page.reload();
  await waitReady(page);
  await expect(page.getByTestId('pwa-install')).toBeVisible();
  await page.getByTestId('pwa-install-dismiss').click();
  await expect(page.getByTestId('pwa-install')).toBeHidden();
  await page.reload();
  await waitReady(page);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('pwa-install')).toBeHidden();
  // start screen only
  await page.getByTestId('start-button').click();
  await expect(page.getByTestId('pwa-install')).toBeHidden();
});

test.describe('deploys under /sunscar/', () => {
  const PORT = Number(process.env.E2E_PORT ?? 4173) + 10;
  const ORIGIN = `http://localhost:${PORT}`;
  const APP = `${ORIGIN}/sunscar/`;
  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webm': 'video/webm',
  };
  let tmp = '';
  let dirs: Record<'v1' | 'v2' | 'kill', string>;
  let served = '';
  let server: Server;

  test.beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), 'sunscar-sw-'));
    dirs = { v1: join(tmp, 'v1'), v2: join(tmp, 'v2'), kill: join(tmp, 'kill') };
    for (const d of Object.values(dirs)) cpSync('dist', d, { recursive: true });
    // v2 = a new deploy: another build id in the worker, a marker in the HTML
    const sw = readFileSync(join(dirs.v2, 'sw.js'), 'utf8');
    const stamped = sw.replace(/const VERSION = "[^"]+"/, `const VERSION = "${NEXT_BUILD}-00000000"`).replace(/const BUILD = "[^"]+"/, `const BUILD = "${NEXT_BUILD}"`);
    expect(stamped).not.toBe(sw);
    writeFileSync(join(dirs.v2, 'sw.js'), stamped);
    const html = readFileSync(join(dirs.v2, 'index.html'), 'utf8');
    writeFileSync(join(dirs.v2, 'index.html'), html.replace('<head>', `<head><meta name="e2e-build" content="${NEXT_BUILD}">`));
    const guide = readFileSync(join(dirs.v2, 'guide.html'), 'utf8');
    writeFileSync(join(dirs.v2, 'guide.html'), guide.replace('<head>', `<head><meta name="e2e-build" content="${NEXT_BUILD}">`));
    writeFileSync(join(dirs.kill, 'sw-kill.json'), '{ "kill": true }\n');
    served = dirs.v1;
    server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url ?? '/', ORIGIN).pathname);
      if (path === '/sunscar') { res.writeHead(301, { location: '/sunscar/' }).end(); return; }
      if (!path.startsWith('/sunscar/')) { res.writeHead(404).end(); return; }
      const rel = normalize(path.slice('/sunscar/'.length) || 'index.html');
      if (rel.startsWith('..')) { res.writeHead(403).end(); return; }
      let body: Buffer;
      try { body = readFileSync(join(served, rel)); } catch { res.writeHead(404).end(); return; }
      // GitHub Pages sends max-age=600 on everything
      res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
      res.end(body);
    });
    await new Promise<void>((r) => server.listen(PORT, 'localhost', r));
  });

  test.afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(tmp, { recursive: true, force: true });
  });

  test.beforeEach(() => { served = dirs.v1; });

  /** First visit installs the worker; the second load is controlled by it. */
  async function visitControlled(page: Page): Promise<string> {
    await page.goto(`${APP}${bootUrl('?sw=1').slice(1)}`);
    await waitReady(page);
    const scope = await swActive(page);
    expect(scope).toBe(APP);
    await page.reload();
    await waitReady(page);
    const v = await controllerVersion(page);
    expect(v).not.toBeNull();
    return v!;
  }

  const update = (page: Page) => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
  const hasWaiting = (page: Page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);

  test('a deploy shows UPDATE READY on the start screen; the tap loads the new build', async ({ page }) => {
    const errs: string[] = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    const v1 = await visitControlled(page);
    await expect(page.getByTestId('pwa-update')).toBeHidden();

    served = dirs.v2;
    await update(page);
    await expect(page.getByTestId('pwa-update')).toBeVisible();
    await expect(page.getByTestId('pwa-update')).toHaveText('UPDATE READY — TAP TO RELOAD');
    expect(await controllerVersion(page)).toBe(v1); // nothing swapped behind the player's back

    await Promise.all([page.waitForEvent('load'), page.getByTestId('pwa-update').click()]);
    await waitReady(page);
    expect(await controllerVersion(page)).toBe(`${NEXT_BUILD}-00000000`);
    await expect(page.locator('meta[name=e2e-build]')).toHaveAttribute('content', NEXT_BUILD);
    await expect(page.getByTestId('pwa-update')).toBeHidden();
    expect(await sunscarCaches(page)).toEqual([`sunscar-${NEXT_BUILD}-00000000`]); // the old cache went on activate
    // the new build boots offline from its own cache under the subpath
    await page.context().setOffline(true);
    await page.reload();
    await waitReady(page);
    await expect(page.locator('meta[name=e2e-build]')).toHaveAttribute('content', NEXT_BUILD);
    // the precached guide updated with the build
    await page.goto(`${APP}guide.html`);
    await expect(page.locator('meta[name=e2e-build]')).toHaveAttribute('content', NEXT_BUILD);
    await page.context().setOffline(false);
    expect(errs).toEqual([]);
  });

  test('a deploy during a run changes nothing: no chip, no reload, same worker and cache', async ({ page }) => {
    const v1 = await visitControlled(page);
    await page.getByTestId('start-button').click();
    await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
    await page.evaluate(() => { (window as unknown as { __marker: boolean }).__marker = true; });

    served = dirs.v2;
    await update(page);
    await expect.poll(() => hasWaiting(page)).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.getByTestId('pwa-update')).toBeHidden();
    expect(await page.evaluate(() => window.__game.getState().phase)).not.toBe('menu');
    expect(await page.evaluate(() => (window as unknown as { __marker?: boolean }).__marker)).toBe(true); // no reload
    expect(await controllerVersion(page)).toBe(v1);
    expect(await sunscarCaches(page)).toHaveLength(2); // old build still cached for the running page
  });

  test('kill switch: caches gone, worker unregistered, the game still loads', async ({ page }) => {
    await visitControlled(page);
    await page.evaluate(() => caches.open('other-pages-project').then((c) => c.put('/x', new Response('x'))));
    served = dirs.kill;
    await page.reload();
    await waitReady(page);
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
    await expect.poll(() => sunscarCaches(page)).toEqual([]);
    expect(await page.evaluate(() => caches.keys())).toContain('other-pages-project'); // only sunscar-* is ever deleted
    await page.reload();
    await waitReady(page);
    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  });
});
