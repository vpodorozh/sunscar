// ST-A desktop shell (docs/tech/STEAM.md §8 `desktop-shell.spec.ts`): Electron with the recording fake Steam.
// Stored feats are re-sent at boot with the API name, an imported profile's feats follow; the overlay pauses and
// resumes; display rows switch mode and persist to machine.json; QUIT TO DESKTOP (with the in-run confirm) and a
// window close both flush the profile; the error page offers QUIT. Builds dist-steam and desktop/out first.
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitReady } from './helpers';

const ROOT = process.cwd();
const PROFILE_KEY = 'sunscar.profile.v1';
const dirs: string[] = [];

test.describe.configure({ mode: 'serial' });
test.beforeAll(() => {
  test.setTimeout(240_000);
  execSync('npm run build:steam && npm run desktop:build', { cwd: ROOT, stdio: 'ignore' });
});
test.afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sunscar-shell-')); dirs.push(d); return d; };

function launch(userData: string, env: Record<string, string> = {}): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.'],
    cwd: ROOT,
    env: {
      ...process.env, SUNSCAR_USER_DATA: userData, SUNSCAR_HIDDEN: '1', SUNSCAR_QUERY: '?mute&nofx&test',
      SUNSCAR_FAKE_STEAM: '1', SUNSCAR_FAKE_STEAM_LOG: join(userData, 'fake-steam.jsonl'), ...env,
    } as Record<string, string>,
  });
}

async function open(userData: string, env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await launch(userData, env);
  const page = await app.firstWindow();
  await waitReady(page);
  return { app, page };
}

const unlocks = (userData: string): string[] => {
  const f = join(userData, 'fake-steam.jsonl');
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').trim().split('\n').filter(Boolean)
    .map((l) => JSON.parse(l) as { call: string; args: string[] })
    .filter((c) => c.call === 'unlock').map((c) => c.args[0]!);
};

const savedDoc = (userData: string): { slices: Record<string, { d: Record<string, unknown> }> } | null => {
  const f = join(userData, 'save', 'profile.json');
  if (!existsSync(f)) return null;
  const raw = (JSON.parse(readFileSync(f, 'utf8')) as Record<string, string>)[PROFILE_KEY];
  return raw ? JSON.parse(raw) : null;
};

/** A profile file as the game writes it, with some feats unlocked (what a cloud sync or an earlier session leaves). */
function seedProfile(userData: string, feats: string[]): void {
  const doc = { v: 1, slices: { feats: { v: 1, d: { unlocked: Object.fromEntries(feats.map((f) => [f, 1])), progress: {} } } } };
  mkdirSync(join(userData, 'save'), { recursive: true });
  writeFileSync(join(userData, 'save', 'profile.json'), JSON.stringify({ [PROFILE_KEY]: JSON.stringify(doc) }));
}

const sendToRenderer = (app: ElectronApplication, channel: string, arg: unknown) =>
  app.evaluate(({ BrowserWindow }, [c, a]) => BrowserWindow.getAllWindows()[0]!.webContents.send(c as string, a), [channel, arg] as const);

test('stored and cloud-synced feats reach Steam with their API names; COPY CODE / PASTE FROM CLIPBOARD replace the text box', async () => {
  const userData = tmp();
  seedProfile(userData, ['untouched', 'daily']);
  const { app, page } = await open(userData);
  await expect.poll(() => unlocks(userData).sort()).toEqual(['FEAT_DAILY', 'FEAT_UNTOUCHED']);

  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  await app.close();

  // another machine synced a file with one more feat (Steam Cloud): the new feat is sent once at the next boot
  seedProfile(userData, ['untouched', 'daily', 'cannon3']);
  const again = await open(userData);
  await expect.poll(() => unlocks(userData).filter((n) => n === 'FEAT_CANNON3')).toHaveLength(1);
  await again.page.evaluate(() => window.__game.start());
  await again.page.evaluate(() => window.__game.pause(true));
  await again.page.getByTestId('settings-open').click();
  await again.page.getByTestId('settings-profile').click();
  await expect(again.page.getByTestId('profile-code')).toHaveCount(0); // no textarea in the steam build
  await expect(again.page.getByTestId('profile-export')).toHaveText(/COPY CODE/);
  await expect(again.page.getByTestId('profile-import')).toHaveText(/PASTE FROM CLIPBOARD/);
  // COPY CODE → clipboard (main-process clipboard reads it back) → PASTE FROM CLIPBOARD imports it.
  // The system clipboard is shared with the developer's machine: keep and restore what was there.
  const kept = await again.app.evaluate(({ clipboard }) => clipboard.readText());
  try {
    await again.page.getByTestId('profile-export').click();
    await expect.poll(() => again.app.evaluate(({ clipboard }) => clipboard.readText())).toMatch(/\S{20,}/);
    await again.page.getByTestId('profile-import').click();
    await expect(again.page.getByTestId('profile-status')).toHaveText(/imported/i);
    await again.app.evaluate(({ clipboard }) => clipboard.writeText('not a code'));
    await again.page.getByTestId('profile-import').click();
    await expect(again.page.getByTestId('profile-status')).toHaveText(/not a profile code/i);
  } finally {
    await again.app.evaluate(({ clipboard }, t) => clipboard.writeText(t), kept);
  }
  expect(await again.page.evaluate(() => window.__game.errors)).toEqual([]);
  await again.app.close();
});

test('the Steam overlay and focus loss pause the run; it resumes when neither holds', async () => {
  const { app, page } = await open(tmp());
  await page.evaluate(() => window.__game.start());
  await expect.poll(() => page.evaluate(() => window.__game.loopInfo().paused)).toBe(false);
  await sendToRenderer(app, 'steam:overlay', true);
  await expect.poll(() => page.evaluate(() => window.__game.loopInfo().paused)).toBe(true);
  await sendToRenderer(app, 'app:focus-lost', true);
  await sendToRenderer(app, 'steam:overlay', false);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__game.loopInfo().paused)).toBe(true); // window still unfocused
  await sendToRenderer(app, 'app:focus-lost', false);
  await expect.poll(() => page.evaluate(() => window.__game.loopInfo().paused)).toBe(false);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  await app.close();
});

test('display rows: fullscreen by default, windowed with a size, stored in machine.json and kept on relaunch', async () => {
  const userData = tmp();
  let { app, page } = await open(userData);
  await page.getByTestId('settings-open-start').click();
  await expect(page.getByTestId('set-display-mode')).toBeVisible();
  await expect(page.getByTestId('set-display-fullscreen')).toBeChecked();
  await expect(page.getByTestId('set-window-size')).toBeHidden();
  await page.getByTestId('set-display-windowed').check();
  await expect(page.getByTestId('set-window-size')).toBeVisible();
  const sizes = await page.getByTestId('set-window-size').locator('option').allTextContents();
  expect(sizes.length).toBeGreaterThan(0);
  const machine = join(userData, 'machine.json');
  await expect.poll(() => existsSync(machine) && (JSON.parse(readFileSync(machine, 'utf8')) as { mode: string }).mode).toBe('windowed');
  expect(await page.evaluate(() => (window as unknown as { sunscarDesktop: { display: { get(): Promise<{ mode: string }> } } }).sunscarDesktop.display.get()))
    .toMatchObject({ mode: 'windowed' });
  // machine.json is outside the Steam Cloud directory
  expect(existsSync(join(userData, 'save', 'machine.json'))).toBe(false);
  await app.close();

  ({ app, page } = await open(userData));
  await page.getByTestId('settings-open-start').click();
  await expect(page.getByTestId('set-display-windowed')).toBeChecked();
  await page.getByTestId('set-display-fullscreen').check();
  await expect.poll(() => (JSON.parse(readFileSync(machine, 'utf8')) as { mode: string }).mode).toBe('fullscreen');
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  await app.close();
});

test('QUIT TO DESKTOP: asks once during a run, quits from the start screen, and the last change is on disk', async () => {
  const userData = tmp();
  let { app, page } = await open(userData);
  await page.evaluate(() => window.__game.start());
  await page.evaluate(() => window.__game.pause(true));
  await page.getByTestId('desk-quit-open-pause').click();
  await expect(page.getByTestId('desk-quit-yes-pause')).toBeVisible();
  await expect(page.getByTestId('desk-quit-no-pause')).toBeFocused();
  await page.getByTestId('desk-quit-no-pause').click();
  await expect(page.getByTestId('desk-quit-open-pause')).toBeVisible();
  // the confirmed quit closes the app
  await page.getByTestId('desk-quit-open-pause').click();
  let closed = app.waitForEvent('close');
  await page.getByTestId('desk-quit-yes-pause').click();
  await closed;

  // start screen: one press quits; a settings change made just before is written (profile debounce flushed)
  ({ app, page } = await open(userData));
  await page.getByTestId('settings-open-start').click();
  const before = await page.getByTestId('set-hitstop').isChecked();
  await page.getByTestId('set-hitstop').click();
  await page.getByTestId('settings-close').click();
  closed = app.waitForEvent('close');
  await page.getByTestId('desk-quit-open-start').click();
  await closed;
  expect(savedDoc(userData)?.slices.settings?.d.hitstop).toBe(!before);
});

test('closing the window flushes the pending profile write', async () => {
  const userData = tmp();
  const { app, page } = await open(userData);
  await page.getByTestId('settings-open-start').click();
  const before = await page.getByTestId('set-numbers').isChecked();
  await page.getByTestId('set-numbers').click();
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
  await closed;
  expect(savedDoc(userData)?.slices.settings?.d.damageNumbers).toBe(!before);
});

test('error page: names the GPU requirement and QUIT closes the app', async () => {
  const app = await launch(tmp(), { SUNSCAR_FORCE_ERROR: 'webgl' });
  const page = await app.firstWindow();
  await expect(page.getByTestId('desk-error-quit')).toBeVisible();
  await expect(page.locator('h1')).toHaveText(/GRAPHICS/);
  await expect(page.locator('p')).toContainText('WebGL 2');
  const closed = app.waitForEvent('close');
  await page.getByTestId('desk-error-quit').click();
  await closed;
});

// Visible window only (opt-in: it takes over the screen). On macOS the borderless fullscreen is simpleFullScreen,
// because native fullscreen did not engage from `fullscreen: true` + `show: false` (ST-I, STEAM.md §13 line 9).
test('visible window: boots covering the display, windowed and back (SUNSCAR_E2E_VISIBLE=1)', async () => {
  test.skip(!process.env.SUNSCAR_E2E_VISIBLE, 'opt-in: opens a visible fullscreen window');
  const app = await launch(tmp(), { SUNSCAR_HIDDEN: '' });
  const page = await app.firstWindow();
  await waitReady(page);
  const win = () => app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows()[0]!;
    const fs = w.isFullScreen() || (process.platform === 'darwin' && w.isSimpleFullScreen());
    return { fs, covers: w.getBounds().width >= screen.getDisplayMatching(w.getBounds()).size.width };
  });
  await expect.poll(win).toEqual({ fs: true, covers: true });
  type D = { sunscarDesktop: { display: { set(c: { mode: string }): Promise<unknown> } } };
  await page.evaluate(() => (window as unknown as D).sunscarDesktop.display.set({ mode: 'windowed' }));
  await expect.poll(async () => (await win()).fs).toBe(false);
  await page.evaluate(() => (window as unknown as D).sunscarDesktop.display.set({ mode: 'fullscreen' }));
  await expect.poll(win).toEqual({ fs: true, covers: true });
  await app.close();
});

// release review #1 S3: the start screen, QUIT included, and no page scroll at every desktop window size
test('start screen fits 1280×720, 1280×800, 1366×768 and 1920×1080 without scrolling', async () => {
  const { app, page } = await open(tmp());
  for (const [w, h] of [[1280, 720], [1280, 800], [1366, 768], [1920, 1080]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const s = document.querySelector<HTMLElement>('.screen.start')!;
      const out = [...s.querySelectorAll<HTMLElement>('button, .kicker')].filter((n) => {
        const r = n.getBoundingClientRect();
        return r.width > 0 && (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth);
      });
      return { over: s.scrollHeight - s.clientHeight, out: out.map((n) => n.dataset.testid ?? n.className) };
    });
    expect(m, `${w}×${h}`).toEqual({ over: 0, out: [] });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/steam-start-${w}x${h}.png` });
    await page.getByTestId('settings-open-start').click();
    expect(await page.locator('.settings-layer').evaluate((n) => n.scrollHeight - n.clientHeight), `settings ${w}×${h}`).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/steam-settings-${w}x${h}.png` });
    await page.getByTestId('settings-close').click();
  }
  await app.close();
});
