// ST-0 smoke for the `desktop` project: the Electron shell boots dist-steam from app://sunscar/ with WebGL, exposes
// the bridge, backs the profile with a file, and runs with the recording fake Steam and without Steam at all.
// Builds dist-steam and desktop/out first (about 15 s).
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitReady } from './helpers';
import { FAKE_GAMEPAD_SCRIPT, setFakeGamepad } from './pad';

const ROOT = process.cwd(); // playwright runs from the repo root
const dirs: string[] = [];

test.beforeAll(() => {
  test.setTimeout(240_000);
  execSync('npm run build:steam && npm run desktop:build', { cwd: ROOT, stdio: 'ignore' });
});
test.afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

function launch(userData: string, env: Record<string, string> = {}): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.'],
    cwd: ROOT,
    env: { ...process.env, SUNSCAR_USER_DATA: userData, SUNSCAR_HIDDEN: '1', SUNSCAR_QUERY: '?mute&nofx&test', ...env } as Record<string, string>,
  });
}

const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sunscar-desktop-')); dirs.push(d); return d; };

test('boots from app:// with WebGL, fake Steam, file-backed profile that survives a relaunch', async () => {
  const userData = tmp();
  const log = join(userData, 'fake-steam.jsonl');
  let app = await launch(userData, { SUNSCAR_FAKE_STEAM: '1', SUNSCAR_FAKE_STEAM_LOG: log });
  let page = await app.firstWindow();
  await waitReady(page);
  expect(page.url()).toMatch(/^app:\/\/sunscar\/index\.html\?/);
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('webgl2');
    return { webgl2: !!ctx, draws: window.__game.perf().drawCalls };
  });
  expect(gl.webgl2).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__game.perf().drawCalls)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { sunscarDesktop: { steam: { available(): Promise<boolean> } } }).sunscarDesktop.steam.available())).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { sunscarDesktop: { steam: { unlock(n: string): Promise<boolean> } } }).sunscarDesktop.steam.unlock('FEAT_UNTOUCHED'))).toBe(true);
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { call: string; args: unknown[] });
  expect(calls.map((c) => c.call)).toEqual(expect.arrayContaining(['init', 'onOverlay', 'unlock']));
  expect(calls.find((c) => c.call === 'unlock')!.args).toEqual(['FEAT_UNTOUCHED']);
  expect(await page.evaluate(() => (window as unknown as { sunscarDesktop: { boot: unknown } }).sunscarDesktop.boot))
    .toEqual({ isDeck: false, steam: true, platform: process.platform });
  // storage.ts writes through __sunscarStore into <userData>/save/profile.json
  await page.evaluate(() => (globalThis as unknown as { __sunscarStore: Storage }).__sunscarStore.setItem('st0.smoke', 'kept'));
  const file = join(userData, 'save', 'profile.json');
  await expect.poll(() => existsSync(file) && (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>)['st0.smoke']).toBe('kept');
  expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object)).toContain('sunscar.profile.v1');
  // simulated Gamepad API inside Electron
  await app.context().addInitScript(FAKE_GAMEPAD_SCRIPT);
  await page.reload();
  await waitReady(page);
  await setFakeGamepad(page, { buttons: { menu: 1 }, axes: {} });
  expect(await page.evaluate(() => navigator.getGamepads()[0]!.buttons[9]!.pressed)).toBe(true);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  await app.close();

  app = await launch(userData, { SUNSCAR_FAKE_STEAM: '1', SUNSCAR_FAKE_STEAM_LOG: log });
  page = await app.firstWindow();
  await waitReady(page);
  expect(await page.evaluate(() => (globalThis as unknown as { __sunscarStore: Storage }).__sunscarStore.getItem('st0.smoke'))).toBe('kept');
  await app.close();
});

test('without Steam (no client or no SDK library) the game boots with local saves', async () => {
  const app = await launch(tmp());
  const page = await app.firstWindow();
  await waitReady(page);
  expect(await page.evaluate(() => (window as unknown as { sunscarDesktop: { steam: { available(): Promise<boolean> } } }).sunscarDesktop.steam.available())).toBe(false);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  await app.close();
});
