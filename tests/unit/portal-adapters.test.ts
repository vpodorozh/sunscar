import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createGameplayTracker, createHostMute, gameplayActive } from '../../src/app/features/portal';
import { createCrazyGames } from '../../src/app/portal/crazygames';
import { createPoki } from '../../src/app/portal/poki';
// @ts-expect-error plain ESM script without types
import { checkCode, checkHtml } from '../../scripts/portal-checklist.mjs';
import { PORTAL_SDK, portalPlugin, stripPagesOnly } from '../../scripts/vite-portal';

const g = globalThis as Record<string, unknown>;
afterEach(() => { delete g.PokiSDK; delete g.CrazyGames; });

const NO_CAPS = { share: false, installHint: false, externalLinks: false, achievements: false, quit: false, display: false };

describe.each([['crazygames', createCrazyGames], ['poki', createPoki]] as const)('%s adapter', (_, create) => {
  it('without an SDK, or with a throwing one, does nothing', async () => {
    const boom = () => { throw new Error('boom'); };
    for (const broken of [false, true]) {
      if (broken) {
        g.PokiSDK = { init: boom };
        g.CrazyGames = { SDK: { init: boom } };
      }
      const a = create();
      expect(a.capabilities).toEqual(NO_CAPS);
      await expect(a.init()).resolves.toBeUndefined();
      expect(() => { a.gameplayStart(); a.gameplayStop(); a.happyMoment(); a.muteChanged(true); a.openLink('x'); a.unlockAchievement('untouched'); a.quit(); }).not.toThrow();
    }
  });
});

describe('SDK calls', () => {
  it('poki: queued until init settles (also when rejected), in order', async () => {
    const calls: string[] = [];
    const rec = (n: string) => () => { calls.push(n); };
    g.PokiSDK = { init: () => Promise.reject(new Error('adblock')), gameLoadingFinished: rec('loaded'), gameplayStart: rec('start'), gameplayStop: rec('stop') };
    const a = createPoki();
    const p = a.init();
    a.gameplayStart();
    expect(calls).toEqual([]);
    await p;
    a.gameplayStop();
    expect(calls).toEqual(['loaded', 'start', 'stop']);
  });

  it('crazygames: loading, gameplay, happytime and host mute', async () => {
    const calls: string[] = [];
    const rec = (n: string) => () => { calls.push(n); };
    let change: (s: { muteAudio: boolean }) => void = () => {};
    g.CrazyGames = { SDK: { init: async () => {}, game: {
      loadingStart: rec('loadingStart'), loadingStop: rec('loadingStop'), gameplayStart: rec('start'), gameplayStop: rec('stop'),
      happytime: rec('happy'), settings: { muteAudio: true }, addSettingsChangeListener: (fn: typeof change) => { change = fn; },
    } } };
    const a = createCrazyGames();
    const mutes: boolean[] = [];
    a.onHostMute((m) => mutes.push(m));
    await a.init();
    a.gameplayStart(); a.happyMoment(); a.gameplayStop();
    change({ muteAudio: false });
    expect(calls).toEqual(['loadingStart', 'loadingStop', 'start', 'happy', 'stop']);
    expect(mutes).toEqual([true, false]);
  });
});

describe('gameplay state', () => {
  it('is active only in a running, unpaused, input-seen run without a draft', () => {
    expect(gameplayActive('playing', false, false, true)).toBe(true);
    expect(gameplayActive('countdown', false, false, true)).toBe(true);
    const off: Parameters<typeof gameplayActive>[] = [['menu', false, false, true], ['won', false, false, true],
      ['lost', false, false, true], ['playing', true, false, true], ['playing', false, true, true], ['playing', false, false, false]];
    for (const args of off) {
      expect(gameplayActive(...args)).toBe(false);
    }
  });

  it('never reports the same edge twice in a row', () => {
    const log: string[] = [];
    const track = createGameplayTracker(() => log.push('start'), () => log.push('stop'));
    for (const v of [false, true, true, false, false, true]) track(v);
    expect(log).toEqual(['start', 'stop', 'start']);
  });

  it('host mute restores the player choice', () => {
    let muted = false;
    const m = createHostMute(() => muted, (v) => { muted = v; });
    m.host(false);
    expect(muted).toBe(false);
    m.host(true);
    muted = false; // player presses M while the host mutes
    m.sync();
    expect(muted).toBe(true);
    m.host(false);
    expect(muted).toBe(false);
    muted = true; // player's own mute survives a host cycle
    m.host(true); m.host(false);
    expect(muted).toBe(true);
  });
});

describe('portal build', () => {
  const html = '<head>\n<!-- pages-only:start -->\n<link rel="canonical" href="https://x.example/">\n<!-- pages-only:end -->\n<title>t</title>\n</head>';

  it('only touches portal modes and strips pages-only blocks', () => {
    expect(portalPlugin('production')).toBeNull();
    expect(portalPlugin('poki')).not.toBeNull();
    expect(stripPagesOnly(html)).toBe('<head>\n<title>t</title>\n</head>');
    // the real index.html start marker carries a note
    expect(stripPagesOnly(html.replace('pages-only:start -->', 'pages-only:start (why: see PHASE4) -->'))).toBe('<head>\n<title>t</title>\n</head>');
    expect(stripPagesOnly(readFileSync('index.html', 'utf8'))).not.toMatch(/pages-only|vpodorozh\.github\.io/);
  });

  it('checklist rejects external and absolute URLs', () => {
    const sdk = `<script src="${PORTAL_SDK.poki}"></script>`;
    expect(checkHtml(`${sdk}<link href="./a.css">`, 'poki')).toEqual([]);
    expect(checkHtml(`${sdk}<img src="/a.png"><a href="//evil.example/">`, 'poki')).toHaveLength(2);
    expect(checkHtml('', 'poki')).toHaveLength(1);
    expect(checkCode('a.js', '"http://www.w3.org/1999/xhtml"')).toEqual([]);
    expect(checkCode('a.js', 'fetch("https://evil.example/x")')).toHaveLength(1);
  });
});
