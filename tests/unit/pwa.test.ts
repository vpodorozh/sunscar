// P4-B: precache list / version, worker stamping, registration, update and install-hint rules, the pwa slice, the
// page-side update controller (fake container), and the discoverability metadata in index.html / the manifest.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  installHint, isIos, precacheList, PwaController, safeBuildId, shouldRegister, swVersion, updateAction, updateChipVisible,
  type InstallEnv,
} from '../../src/app/pwa';
import { sanitizePwa } from '../../src/app/slices/pwa';
import { stampWorker } from '../../scripts/vite-sw';

const DIST = [
  'index.html', 'manifest.webmanifest', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'apple-touch-icon.png', 'assets/index-abc.js', 'assets/index-def.css', 'assets/replayWorker-123.js',
  'sw.js', 'sw-kill.json', 'og.png', 'screenshots/wide-1.png', '.nojekyll', 'assets/index-abc.js.map',
];

describe('precache list', () => {
  it('lists the app shell and every asset, relative, sorted; never the worker, kill file, share media or dotfiles', () => {
    const list = precacheList(DIST);
    expect(list).toEqual([
      './apple-touch-icon.png', './assets/index-abc.js', './assets/index-def.css', './assets/replayWorker-123.js',
      './favicon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './index.html', './manifest.webmanifest',
    ]);
    for (const u of list) expect(u.startsWith('./')).toBe(true);
  });

  it('normalises Windows separators and is order-independent', () => {
    expect(precacheList(['assets\\a.js', 'index.html'])).toEqual(precacheList(['index.html', 'assets/a.js']));
  });
});

describe('worker version', () => {
  const list = precacheList(DIST);
  it('is build id + hash and changes with the list, the contents and the build', () => {
    const v = swVersion('a442af8', list, ['x']);
    expect(v).toMatch(/^a442af8-[0-9a-f]{8}$/);
    expect(swVersion('a442af8', list, ['x'])).toBe(v);
    expect(swVersion('a442af8', [...list, './assets/new.js'], ['x'])).not.toBe(v);
    expect(swVersion('a442af8', list, ['y'])).not.toBe(v);
    expect(swVersion('b000000', list, ['x'])).not.toBe(v);
  });

  it('makes a cache-name-safe build id', () => {
    expect(safeBuildId('2027-01-01T10:00:00.000Z')).toBe('2027-01-01T10-00-00.000Z');
    expect(safeBuildId('')).toBe('dev');
  });
});

describe('sw.js template', () => {
  const src = readFileSync('public/sw.js', 'utf8');

  it('unstamped, it is a valid script that does nothing (dev server)', () => {
    expect(() => new Function(src)).not.toThrow();
    expect(src).toContain('const STAMPED = !VERSION.startsWith');
  });

  it('stamps version, build and precache list into a valid script', () => {
    const out = stampWorker(src, 'abc-12345678', 'abc', ['./index.html', './assets/a.js']);
    expect(out).toContain('const VERSION = "abc-12345678"');
    expect(out).toContain('const BUILD = "abc"');
    expect(out).toContain('const PRECACHE = ["./index.html","./assets/a.js"]');
    expect(out).not.toContain('@@SW_');
    expect(() => new Function(out)).not.toThrow();
  });

  it('fails the build when a token is missing', () => {
    expect(() => stampWorker('const VERSION = 1;', 'v', 'b', [])).toThrow(/token/);
  });

  it('never skips waiting on its own, only deletes sunscar-* caches, and reads the kill switch uncached', () => {
    const code = src.replace(/\/\/.*$/gm, '');
    expect(code.match(/skipWaiting\(\)/g)).toHaveLength(1);
    expect(code).toMatch(/d\.type === 'skipWaiting'\) void self\.skipWaiting\(\)/);
    expect(code).toContain("const PREFIX = 'sunscar-'");
    expect(code).toMatch(/k\.startsWith\(PREFIX\)/);
    expect(code).toMatch(/sw-kill\.json'\), \{ cache: 'no-store' \}/);
    expect(code).not.toMatch(/cache\.put|\.put\(/); // network responses are never written into the cache
  });

  it('kill file ships disarmed', () => {
    expect(JSON.parse(readFileSync('public/sw-kill.json', 'utf8'))).toEqual({ kill: false });
  });
});

describe('registration', () => {
  const base = { portal: 'none', protocol: 'https:', hostname: 'vpodorozh.github.io', search: '', hasServiceWorker: true };
  it('registers on the Pages build over https', () => expect(shouldRegister(base)).toBe(true));
  it('never in portal builds or without service workers', () => {
    expect(shouldRegister({ ...base, portal: 'poki' })).toBe(false);
    expect(shouldRegister({ ...base, portal: 'crazygames' })).toBe(false);
    expect(shouldRegister({ ...base, hasServiceWorker: false })).toBe(false);
  });
  it('on localhost only with ?sw=1 (other e2e stay worker-free)', () => {
    const local = { ...base, protocol: 'http:', hostname: 'localhost' };
    expect(shouldRegister(local)).toBe(false);
    expect(shouldRegister({ ...local, search: '?test&sw=1' })).toBe(true);
    expect(shouldRegister({ ...local, hostname: 'example.com', search: '?sw=1' })).toBe(false);
  });
});

describe('update rules', () => {
  it('same build → silent; another build or no answer → prompt', () => {
    expect(updateAction('a442af8', 'a442af8')).toBe('silent');
    expect(updateAction('b111111', 'a442af8')).toBe('prompt');
    expect(updateAction(null, 'a442af8')).toBe('prompt');
  });
  it('chip only on the start screen, never during a run', () => {
    expect(updateChipVisible(true, 'menu')).toBe(true);
    for (const phase of ['countdown', 'playing', 'won', 'lost']) expect(updateChipVisible(true, phase)).toBe(false);
    expect(updateChipVisible(false, 'menu')).toBe(false);
  });
});

describe('install hint', () => {
  const env: InstallEnv = { sessions: 2, dismissed: false, capability: true, standalone: false, canPrompt: true, ios: false, phase: 'menu' };
  it('from the second session, with the native prompt where available', () => {
    expect(installHint(env)).toBe('prompt');
    expect(installHint({ ...env, sessions: 1 })).toBeNull();
    expect(installHint({ ...env, canPrompt: false, ios: true })).toBe('ios');
    expect(installHint({ ...env, canPrompt: false, ios: false })).toBeNull();
  });
  it('never when dismissed, installed, in a portal build or outside the start screen', () => {
    expect(installHint({ ...env, dismissed: true })).toBeNull();
    expect(installHint({ ...env, standalone: true })).toBeNull();
    expect(installHint({ ...env, capability: false })).toBeNull();
    expect(installHint({ ...env, phase: 'playing' })).toBeNull();
  });
  it('detects iOS and iPadOS', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'iPhone', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 14; Pixel 7)', 'Linux armv8l', 5)).toBe(false);
  });
});

describe('pwa slice', () => {
  it('sanitizes stored values', () => {
    expect(sanitizePwa(null)).toEqual({ sessions: 0, installDismissed: false });
    expect(sanitizePwa({ sessions: 3.7, installDismissed: true })).toEqual({ sessions: 3, installDismissed: true });
    expect(sanitizePwa({ sessions: -5, installDismissed: 'yes' })).toEqual({ sessions: 0, installDismissed: false });
    expect(sanitizePwa({ sessions: 1e12 }).sessions).toBe(1_000_000);
    expect(sanitizePwa({ sessions: Number.NaN }).sessions).toBe(0);
  });
});

// ── page-side controller against a fake ServiceWorkerContainer ──

class FakeWorker extends EventTarget {
  state = 'installing';
  posted: unknown[] = [];
  constructor(private readonly build: string | null) { super(); }
  postMessage(msg: { type: string }, ports?: MessagePort[]): void {
    this.posted.push(msg.type);
    if (msg.type === 'version' && ports?.[0] && this.build !== null) ports[0].postMessage({ version: `${this.build}-00000000`, build: this.build });
  }
  setState(s: string): void { this.state = s; this.dispatchEvent(new Event('statechange')); }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  updates = 0;
  update(): Promise<void> { this.updates++; return Promise.resolve(); }
}

class FakeContainer extends EventTarget {
  controller: object | null = {};
  reg = new FakeRegistration();
  register(): Promise<FakeRegistration> { return Promise.resolve(this.reg); }
}

async function setup(running: string) {
  const container = new FakeContainer();
  const ready: boolean[] = [];
  const reload = vi.fn();
  const c = new PwaController({
    container: container as unknown as ServiceWorkerContainer, runningBuild: running,
    onUpdateReady: (r) => ready.push(r), reload,
  });
  await c.register();
  return { container, c, ready, reload };
}

async function deploy(container: FakeContainer, build: string | null): Promise<FakeWorker> {
  const w = new FakeWorker(build);
  container.reg.installing = w;
  container.reg.dispatchEvent(new Event('updatefound'));
  w.setState('installed');
  container.reg.waiting = w;
  await vi.waitFor(() => expect(w.posted).toContain('version'));
  await new Promise((r) => setTimeout(r, 20));
  return w;
}

describe('PwaController', () => {
  it('checks for an update on register', async () => {
    const { container } = await setup('a');
    expect(container.reg.updates).toBe(1);
  });

  it('a waiting worker of the same build is activated silently, with no chip and no reload', async () => {
    const { container, ready, reload } = await setup('a442af8');
    const w = await deploy(container, 'a442af8');
    expect(w.posted).toEqual(['version', 'skipWaiting']);
    expect(ready).toEqual([]);
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
  });

  it('another build shows the chip; the tap activates it and only then the tab reloads, once', async () => {
    const { container, c, ready, reload } = await setup('a442af8');
    const w = await deploy(container, 'b000001');
    expect(w.posted).toEqual(['version']);
    expect(ready).toEqual([true]);
    expect(c.apply()).toBe(true);
    expect(w.posted).toEqual(['version', 'skipWaiting']);
    container.dispatchEvent(new Event('controllerchange'));
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a worker that does not answer is offered, not forced', async () => {
    const { container, ready } = await setup('a442af8');
    const w = new FakeWorker(null);
    container.reg.installing = w;
    container.reg.dispatchEvent(new Event('updatefound'));
    vi.useFakeTimers();
    w.setState('installed');
    await vi.advanceTimersByTimeAsync(3100);
    vi.useRealTimers();
    expect(w.posted).toEqual(['version']);
    expect(ready).toEqual([true]);
  });

  it('the first install (no controller yet) offers nothing', async () => {
    const { container, ready } = await setup('a');
    container.controller = null;
    const w = new FakeWorker('a');
    container.reg.installing = w;
    container.reg.dispatchEvent(new Event('updatefound'));
    w.setState('installed');
    await new Promise((r) => setTimeout(r, 20));
    expect(w.posted).toEqual([]);
    expect(ready).toEqual([]);
  });

  it('a controller change nobody asked for (another tab updated) does not reload this tab', async () => {
    const { container, reload } = await setup('a');
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
  });
});

// ── discoverability (4.4) ──

describe('index.html metadata', () => {
  const html = readFileSync('index.html', 'utf8');
  const block = /<!-- pages-only:start[\s\S]*?-->([\s\S]*?)<!-- pages-only:end -->/.exec(html)?.[1] ?? '';

  it('has a description outside the pages-only block and a noscript fallback paragraph', () => {
    const outside = html.replace(block, '');
    expect(outside).toMatch(/<meta name="description" content="[^"]{80,200}"/);
    expect(outside).toMatch(/<noscript>[\s\S]*tower defense[\s\S]*<\/noscript>/);
  });

  it('keeps canonical, Open Graph, Twitter and JSON-LD inside one pages-only block with absolute Pages URLs', () => {
    expect(block).toContain('<link rel="canonical" href="https://vpodorozh.github.io/sunscar/" />');
    expect(block).toContain('<meta property="og:image" content="https://vpodorozh.github.io/sunscar/og.png" />');
    expect(block).toContain('<meta name="twitter:card" content="summary_large_image" />');
    for (const m of block.matchAll(/(?:href|content)="(https?:[^"]*)"/g)) expect(m[1]!.startsWith('https://vpodorozh.github.io/sunscar/')).toBe(true);
    expect(html.match(/pages-only:start/g)).toHaveLength(1);
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(block)![1]!);
    expect(ld).toMatchObject({ '@context': 'https://schema.org', '@type': 'VideoGame', name: 'SUNSCAR', url: 'https://vpodorozh.github.io/sunscar/' });
  });

  it('the share card is committed at link-preview size', () => {
    const png = readFileSync('public/og.png');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });
});

describe('manifest', () => {
  const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  it('has a Daily shortcut and screenshots that exist, all relative', () => {
    expect(m.shortcuts[0].url).toBe('./?go=daily');
    expect(m.screenshots.length).toBeGreaterThanOrEqual(2);
    for (const s of m.screenshots) {
      expect(s.src.startsWith('/')).toBe(false);
      expect(existsSync(`public/${s.src}`)).toBe(true);
      const png = readFileSync(`public/${s.src}`);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(s.sizes);
    }
    expect(new Set(m.screenshots.map((s: { form_factor: string }) => s.form_factor))).toEqual(new Set(['wide', 'narrow']));
  });
});

describe('PwaController kill switch (page side)', () => {
  it('does not register and retires the worker and sunscar-* caches when the kill file says so', async () => {
    const container = new FakeContainer();
    const reg = Object.assign(container.reg, { unregister: vi.fn(() => Promise.resolve(true)) });
    const register = vi.spyOn(container, 'register');
    const store = new Map<string, unknown>([['sunscar-a-1', 1], ['other-app', 1]]);
    const cs = { keys: async () => [...store.keys()], delete: async (k: string) => store.delete(k) } as unknown as CacheStorage;
    const c = new PwaController({
      container: Object.assign(container, { getRegistration: async () => reg }) as unknown as ServiceWorkerContainer,
      runningBuild: 'a', onUpdateReady: () => {}, reload: () => {}, killed: async () => true, caches: cs,
    });
    await c.register();
    expect(register).not.toHaveBeenCalled();
    expect(reg.unregister).toHaveBeenCalledTimes(1);
    expect([...store.keys()]).toEqual(['other-app']);
  });
});
