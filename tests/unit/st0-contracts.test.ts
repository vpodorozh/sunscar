// ST-0 contracts (docs/tech/STEAM.md §9 ST-0): portal members, steam adapter over a fake bridge, storage seam,
// settings v2, input mode, virtual pad, dispatchAction, the steam build mode.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBus, type AppEvent } from '../../src/app/bus';
import type { DesktopBridge } from '../../src/app/desktop/bridge';
import { Game } from '../../src/app/game';
import { dispatchAction } from '../../src/app/input';
import { createInputMode, installInputModeDom } from '../../src/app/inputMode';
import { PAD_AXES, PAD_BUTTONS } from '../../src/app/pad/types';
import { setVirtualPad, virtualPadSource } from '../../src/app/pad/virtual';
import { parseParams } from '../../src/app/params';
import { achievementApiName, createSteam } from '../../src/app/portal/steam';
import { createProfile, PROFILE_KEY } from '../../src/app/profile';
import { createSettings, defaultSettings, sanitizeSettings } from '../../src/app/settings';
import * as storage from '../../src/app/storage';
import type { CameraRig } from '../../src/render/camera';
import { FEATS } from '../../src/sim/data/feats';
import { portalPlugin } from '../../scripts/vite-portal';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

const g = globalThis as Record<string, unknown>;
afterEach(() => {
  delete g.sunscarDesktop;
  delete g.__sunscarStore;
  removeStorage();
  storage.resetStorageForTests();
  setVirtualPad(null);
});

function fakeBridge(log: string[]): DesktopBridge {
  const listeners: ((open: boolean) => void)[] = [];
  return {
    boot: { isDeck: false, steam: true, platform: 'darwin' },
    storage: { snapshot: () => ({}), set: () => {}, remove: () => {} },
    steam: {
      available: async () => { log.push('available'); return true; },
      isDeck: async () => false,
      unlock: async (name) => { log.push(`unlock:${name}`); return true; },
      onOverlay: (cb) => { listeners.push(cb); log.push('onOverlay'); },
    },
    display: {
      get: async () => ({ mode: 'fullscreen', width: 1280, height: 800 }),
      set: async (c) => c,
      list: async () => [],
    },
    pad: { onXInput: () => {} },
    app: {
      quit: () => log.push('quit'),
      openExternal: (u) => log.push(`open:${u}`),
      version: async () => '0.0.0',
      setGameplay: (on) => log.push(`gameplay:${on}`),
      onFocusLost: () => log.push('onFocusLost'),
    },
  };
}

describe('steam adapter (stub over the desktop bridge)', () => {
  it('maps feat ids to API names, unique for every feat', () => {
    expect(achievementApiName('untouched')).toBe('FEAT_UNTOUCHED');
    const names = FEATS.map((f) => achievementApiName(f.id));
    expect(new Set(names).size).toBe(FEATS.length);
    for (const n of names) expect(n).toMatch(/^FEAT_[A-Z0-9_]+$/);
  });

  it('forwards to the bridge', async () => {
    const log: string[] = [];
    g.sunscarDesktop = fakeBridge(log);
    const a = createSteam();
    expect(a.name).toBe('steam');
    expect(a.capabilities).toEqual({ share: true, installHint: false, externalLinks: true, achievements: true, quit: true, display: true });
    await a.init();
    a.gameplayStart();
    a.unlockAchievement('untouched');
    a.onHostPause(() => {});
    a.openLink('https://example.invalid/');
    a.quit();
    expect(log).toEqual(['available', 'gameplay:true', 'unlock:FEAT_UNTOUCHED', 'onOverlay', 'onFocusLost', 'open:https://example.invalid/', 'quit']);
  });

  it('without a bridge, or with a throwing one, does nothing', async () => {
    for (const broken of [false, true]) {
      if (broken) g.sunscarDesktop = new Proxy({}, { get: () => { throw new Error('boom'); } });
      const a = createSteam();
      await expect(a.init()).resolves.toBeUndefined();
      expect(() => { a.gameplayStart(); a.gameplayStop(); a.unlockAchievement('x'); a.quit(); a.onHostPause(() => {}); a.openLink('x'); }).not.toThrow();
    }
  });
});

describe('storage backing seam', () => {
  it('prefers globalThis.__sunscarStore over localStorage', () => {
    const ls = new MemoryStorage();
    const desk = new MemoryStorage();
    installStorage(ls);
    g.__sunscarStore = desk;
    storage.resetStorageForTests();
    expect(storage.storageAvailable).toBe(true);
    storage.safeSet('k', 'v');
    expect(desk.getItem('k')).toBe('v');
    expect(ls.getItem('k')).toBeNull();
    storage.safeRemove('k');
    expect(desk.getItem('k')).toBeNull();
  });
});

describe('settings v2 (reserved ST-0 fields)', () => {
  afterEach(() => vi.useRealTimers());

  it('migrates a v1 document: stored values kept, new fields defaulted', () => {
    vi.useFakeTimers();
    const ls = new MemoryStorage();
    installStorage(ls);
    storage.resetStorageForTests();
    ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices: { settings: { v: 1, d: { master: 0.4, speed: 2, quality: 'mobile-low' } } } }));
    const s = createSettings(createProfile(), false);
    expect(s.get()).toEqual({ ...defaultSettings(false), master: 0.4, speed: 2, quality: 'mobile-low' });
  });

  it('sanitizes the new fields', () => {
    const base = defaultSettings();
    const s = sanitizeSettings({ uiScale: 175, renderScale: 0.34, padDeadzone: 9, padCursorSpeed: 'x', padInvertY: 1, padVibration: true }, base);
    expect(s).toMatchObject({ uiScale: 'auto', renderScale: 0.5, padDeadzone: 0.4, padCursorSpeed: 1, padInvertY: false, padVibration: true });
    expect(sanitizeSettings({ uiScale: 125, renderScale: 0.77 }, base)).toMatchObject({ uiScale: 125, renderScale: 0.8 });
  });
});

describe('input mode', () => {
  it('mirrors to data-input, emits input_mode on change, honours the lock', () => {
    const bus = createBus();
    const seen: AppEvent[] = [];
    bus.on('input_mode', (e) => seen.push(e));
    const root = { dataset: {} as DOMStringMap };
    const m = createInputMode('kbm', { root, bus });
    expect(root.dataset.input).toBe('kbm');
    m.set('kbm');
    m.set('pad');
    m.lock('pad');
    m.set('touch'); // locked: effective mode stays pad
    expect(m.get()).toBe('pad');
    expect(m.device()).toBe('touch');
    m.lock(null);
    expect(root.dataset.input).toBe('touch');
    expect(seen).toEqual([{ e: 'input_mode', mode: 'pad' }, { e: 'input_mode', mode: 'touch' }]);
  });

  it('a key press or a real mouse move leaves pad mode; nothing else changes', () => {
    const handlers = new Map<string, (e: unknown) => void>();
    const target = { addEventListener: (t: string, fn: (e: unknown) => void) => handlers.set(t, fn), removeEventListener: () => {} };
    const m = createInputMode('touch');
    installInputModeDom(m, target as unknown as Window);
    handlers.get('keydown')!({});
    expect(m.get()).toBe('touch'); // only the pad hands back
    m.set('pad');
    handlers.get('pointermove')!({ pointerType: 'mouse', movementX: 0, movementY: 1 });
    expect(m.get()).toBe('pad');
    handlers.get('pointermove')!({ pointerType: 'touch', movementX: 9, movementY: 9 });
    expect(m.get()).toBe('pad');
    handlers.get('pointermove')!({ pointerType: 'mouse', movementX: 5, movementY: 0 });
    expect(m.get()).toBe('kbm');
  });
});

describe('pad contract', () => {
  it('names follow the standard mapping', () => {
    expect(PAD_BUTTONS).toHaveLength(17);
    expect(PAD_BUTTONS.indexOf('a')).toBe(0);
    expect(PAD_BUTTONS.indexOf('menu')).toBe(9);
    expect(PAD_BUTTONS.indexOf('up')).toBe(12);
    expect(PAD_AXES).toEqual(['lx', 'ly', 'rx', 'ry']);
  });

  it('virtual pad copies its input and clears with null', () => {
    const snap = { id: 'virtual', buttons: { a: 1 }, axes: { lx: -1 } };
    setVirtualPad(snap);
    snap.buttons.a = 0;
    expect(virtualPadSource.poll(0)).toEqual({ id: 'virtual', buttons: { a: 1 }, axes: { lx: -1 } });
    setVirtualPad(null);
    expect(virtualPadSource.poll(0)).toBeNull();
  });
});

describe('dispatchAction (keyboard and pad share one path)', () => {
  const env = (game: Game) => {
    let resets = 0;
    let mutes = 0;
    const rig = { reset: () => { resets++; } } as unknown as CameraRig;
    return { e: { game, rig, toggleMute: () => { mutes++; } }, counts: () => ({ resets, mutes }) };
  };

  it('next starts from the menu, pause toggles, orbital toggles targeting, home and mute reach their hooks', () => {
    const game = new Game(parseParams('?seed=5&test'), createBus());
    const { e, counts } = env(game);
    dispatchAction('next', e);
    expect(game.state.phase).not.toBe('menu');
    dispatchAction('pause', e);
    expect(game.loop.paused).toBe(true);
    dispatchAction('pause', e);
    expect(game.loop.paused).toBe(false);
    dispatchAction('orbital', e);
    expect(game.ui.targeting).toBe('orbital');
    dispatchAction('cancel', e);
    expect(game.ui.targeting).toBeNull();
    dispatchAction('home', e);
    dispatchAction('mute', e);
    dispatchAction('forward', e); // pan: continuous, no-op here
    expect(counts()).toEqual({ resets: 1, mutes: 1 });
  });

  it('build arms the card without a pad under the cursor, places on the selected empty pad', () => {
    const game = new Game(parseParams('?seed=5&test'), createBus());
    const { e } = env(game);
    dispatchAction('next', e);
    dispatchAction('build1', e);
    const armed = game.ui.armed;
    expect(armed).not.toBeNull();
    dispatchAction('build1', e);
    expect(game.ui.armed).toBeNull();
    const pad = game.state.pads.find((p) => p.turretId === null)!;
    game.ui.selectedPad = pad.id;
    dispatchAction('build1', e);
    expect(game.state.pads[pad.id]!.turretId).not.toBeNull();
  });
});

describe('steam build mode', () => {
  it('writes dist-steam, defines VITE_PORTAL=steam, strips pages-only, injects no script', () => {
    const p = portalPlugin('steam')!;
    expect(p).not.toBeNull();
    const cfg = (p.config as () => { build: { outDir: string }; define: Record<string, string> })();
    expect(cfg.build.outDir).toBe('dist-steam');
    expect(cfg.define['import.meta.env.VITE_PORTAL']).toBe('"steam"');
    const t = p.transformIndexHtml as { handler: (h: string) => unknown };
    expect(t.handler('<head>\n<!-- pages-only:start -->\nX\n<!-- pages-only:end -->\n</head>')).toBe('<head>\n</head>');
  });

  it('parses ?deck', () => {
    expect(parseParams('?deck').deck).toBe(true);
    expect(parseParams('').deck).toBe(false);
  });
});
