// Steam store-asset kit (docs/tech/STEAM.md §6, ST-D). Everything is photographed from the real game: the autoplay bot
// plays, the script drives the frame loop on a virtual clock (1/60 s per step) and shoots the moments.
//
//   npm run capture:steam                      # art + screenshots + trailer
//   npm run capture:steam -- --only=art        # art | shots | trailer (comma separated)
//   npm run capture:steam -- --build           # rebuild dist/ first
//
// Writes steam/store/ : capsules, library art, page background, screenshots/01..08.jpg, trailer/*.mp4 (untracked).
// Needs a GPU (headless Chromium with ANGLE/Metal on macOS; CAPTURE_SWIFTSHADER=1 forces software, slow) and, for the
// trailer, ffmpeg with libx264. The trailer audio is the game's own synth rendered through an OfflineAudioContext.
import { spawn, execFileSync, execSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.MEDIA_PORT ?? 4291);
const BASE = `http://localhost:${PORT}`;
const OUT = join(ROOT, 'steam/store');
const SHOTS = join(OUT, 'screenshots');
const TRAILER = join(OUT, 'trailer');
const FPS = 60;
const RATE = 48_000;

const GPU = process.env.CAPTURE_SWIFTSHADER === '1'
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  : [...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist'];

type MapId = 'scar' | 'glasspan' | 'twinmaw';

// ---- page side ----------------------------------------------------------------------------------------------------

/** Installed before the game boots: a virtual clock for requestAnimationFrame / performance.now and, when asked, an
 *  OfflineAudioContext standing in for the AudioContext. */
function harness(audioSeconds: number): void {
  const w = window as any;
  // three.js announces every scene to a devtools hook; key art uses it to hide the enemy HP bars
  const scenes: any[] = [];
  const devtools = new EventTarget();
  devtools.addEventListener('observe', (e) => { const d = (e as CustomEvent).detail; if (d?.isScene) scenes.push(d); });
  w.__THREE_DEVTOOLS__ = devtools;
  /** HP bars are the two instanced meshes drawn last (render order 29 / 30, render/enemyViews.ts). */
  w.__hideBars = () => {
    for (const s of scenes) s.traverse((o: any) => { if (o.isInstancedMesh && (o.renderOrder === 29 || o.renderOrder === 30)) o.visible = false; });
  };
  let now = 0;
  let queue: ((t: number) => void)[] = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => queue.push(cb);
  window.cancelAnimationFrame = () => {};
  const seen = new WeakSet<Animation>();
  /** `ms` of animation time; the game clock stands still when `frozen` (the sim does not step). */
  const tick = (ms: number, frozen = false) => {
    if (!frozen) now += ms;
    const run = queue;
    queue = [];
    for (const cb of run) cb(now);
    // CSS animations follow the same clock, so banners and cards move at game speed in the recording
    for (const a of document.getAnimations()) {
      try {
        if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime = 0; }
        else a.currentTime = Number(a.currentTime ?? 0) + ms;
      } catch { /* a scroll-driven or finished animation */ }
    }
  };
  w.__tick = (n = 1) => { for (let i = 0; i < n; i++) tick(1000 / 60); };
  w.__hold = (n = 1) => { for (let i = 0; i < n; i++) tick(1000 / 60, true); };

  if (!audioSeconds) return;
  const Offline = window.OfflineAudioContext;
  let actx: OfflineAudioContext | null = null;
  let done: Promise<AudioBuffer> | null = null;
  let frame = 0;
  w.AudioContext = class extends Offline {
    constructor() { super(2, Math.ceil((audioSeconds + 0.1) * 48000), 48000); actx = this; }
    override get state(): AudioContextState { return 'running'; }
    override resume() { return Promise.resolve(); }
    override suspend(_t?: number) { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  };
  /** One video frame: run the game at the current audio time, then render audio up to the next frame boundary. */
  w.__frame = async () => {
    if (!actx) { tick(1000 / 60); return; }
    tick(1000 / 60);
    const next = Offline.prototype.suspend.call(actx, ++frame / 60);
    if (!done) done = actx.startRendering();
    else await Offline.prototype.resume.call(actx);
    await next;
  };
  /** Finish the render and return the recording as a base64 16-bit stereo WAV. */
  w.__wav = async () => {
    if (!actx || !done) return '';
    await Offline.prototype.resume.call(actx);
    const buf = await done;
    const n = Math.min(buf.length, Math.round(audioSeconds * 48000));
    const out = new DataView(new ArrayBuffer(44 + n * 4));
    const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true);
    out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, 48000, true); out.setUint32(28, 192000, true);
    out.setUint16(32, 4, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * 4, true);
    const ch = [buf.getChannelData(0), buf.getChannelData(1)];
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 2; c++) out.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, ch[c]![i]!)) * 32767, true);
    }
    const bytes = new Uint8Array(out.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
}

interface Run { map: MapId; seed: number; width: number; height: number; audio?: number; menu?: boolean }

async function openRun(browser: Browser, r: Run): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: r.width, height: r.height } });
  const page = await ctx.newPage();
  await page.addInitScript(harness, r.audio ?? 0);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?map=${r.map}&seed=${r.seed}&len=siege&god&test&q=desktop${r.menu ? '' : '&autoplay'}${r.audio ? '' : '&mute'}`);
  for (let i = 0; i < 200; i++) {
    const ready = await page.evaluate(() => { (window as any).__tick?.(1); return (window as any).__game?.ready === true; });
    if (ready) return page;
    await page.waitForTimeout(100);
  }
  throw new Error(`game did not boot: ${errors.join('; ')}`);
}

/** Fast-forward the bot's run (no rendering) until `wave` is running, then `extra` more sim seconds. */
async function toWave(page: Page, wave: number, extra: number): Promise<void> {
  await page.evaluate(({ wave, extra }) => {
    const g = (window as any).__game;
    if (g.getState().phase === 'menu') g.start();
    for (let i = 0; i < 4000 && g.getState().wave < wave; i++) g.advance(0.5);
    if (g.getState().wave < wave) throw new Error(`stuck at wave ${g.getState().wave}`);
    g.advance(extra);
  }, { wave, extra });
}

const tick = (page: Page, frames: number) => page.evaluate((n) => (window as any).__tick(n), frames);

/** Play rendered frames until the Orbital Lance is cast, plus `after` frames; gives up after `max` frames. */
async function untilOrbital(page: Page, after: number, max = 3600): Promise<void> {
  const hit = await page.evaluate((max) => {
    const w = window as any;
    let cd = w.__game.getState().abilities.orbital.cd;
    for (let i = 0; i < max; i++) {
      w.__tick(1);
      const next = w.__game.getState().abilities.orbital.cd;
      if (next > cd + 1) return true;
      cd = next;
    }
    return false;
  }, max);
  if (hit) await tick(page, after);
  else console.warn('  (no Orbital Lance seen; shooting the current frame)');
}

const hideUi = (page: Page) =>
  page.addStyleTag({ content: '#hud, #overlay { visibility: hidden !important; }' });

/** Low cinematic camera for key art (the play camera is near top-down): the sky and horizon come into frame. */
async function cinematic(page: Page, cam: { pos: [number, number, number]; look: [number, number, number]; fov: number }): Promise<void> {
  await page.evaluate(({ pos, look, fov }) => {
    const rig = (window as any).__rig;
    rig.apply = function apply() {
      const c = this.camera;
      c.position.set(pos[0], pos[1], pos[2]);
      c.lookAt(look[0], look[1], look[2]);
      if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
      c.updateMatrixWorld();
    };
    rig.update = function update() { this.apply(); };
    (window as any).__tick(2);
  }, cam);
}

// ---- key art, capsules, library art -------------------------------------------------------------------------------

/** SUNSCAR wordmark: hand-drawn geometric letters (no font dependency), with the icon's sun slits. */
function wordmark(): string {
  const S = 'M14 0H74V22H22V39H60L74 53V86L60 100H0V78H52V61H14L0 47V14Z';
  const U = 'M0 0H22V78H52V0H74V86L60 100H14L0 86Z';
  const N = 'M0 100V0H24L52 55V0H74V100H50L22 45V100Z';
  const C = 'M14 0H74V22H22V78H74V100H14L0 86V14Z';
  const A = 'M0 100V14L14 0H60L74 14V100H52V72H22V100ZM22 22V50H52V22Z';
  const R = 'M0 0H60L74 14V49L61 62L76 100H52L39 64H22V100H0ZM22 22V42H52V22Z';
  const letters = [S, U, N, S, C, A, R]
    .map((d, i) => `<path transform="translate(${i * 86} 0)" d="${d}" fill-rule="evenodd"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 600 110" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop offset="0" stop-color="#fff4d2"/><stop offset=".5" stop-color="#ffb057"/><stop offset="1" stop-color="#ff6a00"/>
      </linearGradient>
      <linearGradient id="fill" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#fff4d2"/><stop offset=".5" stop-color="#ffb057"/><stop offset="1" stop-color="#ff6a00"/>
      </linearGradient>
      <mask id="cuts" maskUnits="userSpaceOnUse" x="-10" y="-10" width="620" height="130">
        <rect x="-10" y="-10" width="620" height="130" fill="#fff"/>
        <rect x="-10" y="63" width="620" height="2.5" fill="#000"/><rect x="-10" y="74" width="620" height="3.5" fill="#000"/>
        <rect x="-10" y="86" width="620" height="4.5" fill="#000"/>
      </mask>
    </defs>
    <g mask="url(#cuts)" fill="url(#fill)">${letters}</g>
  </svg>`;
}

interface Art {
  file: string;
  w: number;
  h: number;
  bg?: string;
  /** CSS object-position of the background. */
  focus?: string;
  /** Logo width as a fraction of the asset width, and its vertical centre (fraction of height). */
  logo?: { w: number; y: number };
  dim?: number;
  transparent?: boolean;
}

async function compose(browser: Browser, a: Art): Promise<void> {
  const page = await browser.newPage({ viewport: { width: a.w, height: a.h }, deviceScaleFactor: 1 });
  const logo = a.logo
    ? `<div style="position:absolute;left:50%;top:${a.logo.y * 100}%;width:${a.logo.w * 100}%;transform:translate(-50%,-50%);filter:drop-shadow(0 ${a.h * 0.008}px ${a.h * 0.025}px rgba(0,0,0,.75))">${wordmark().replace('<svg ', '<svg width="100%" ')}</div>`
    : '';
  const shade = a.logo && a.bg
    ? `<div style="position:absolute;inset:0;background:radial-gradient(ellipse 75% 38% at 50% ${a.logo.y * 100}%,rgba(14,8,6,.72),rgba(14,8,6,0) 100%)"></div>`
    : '';
  const bg = a.bg
    ? `<img src="${a.bg}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${a.focus ?? '50% 50%'};filter:brightness(${a.dim ?? 1}) saturate(1.08)">`
    : '';
  await page.setContent(`<html><body style="margin:0;width:${a.w}px;height:${a.h}px;overflow:hidden;position:relative;background:${a.transparent ? 'transparent' : '#120b08'}">${bg}${shade}${logo}</body></html>`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const jpg = a.file.endsWith('.jpg');
  await page.screenshot({
    path: join(OUT, a.file), omitBackground: a.transparent === true,
    type: jpg ? 'jpeg' : 'png', ...(jpg ? { quality: 92 } : {}),
  });
  await page.close();
  console.log(`  ${a.file}  ${a.w}x${a.h}`);
}

interface View {
  /** Camera offset from the Sand Colossus: compass angle (radians), ground distance, height; look-at height. */
  angle: number;
  dist: number;
  height: number;
  lookY: number;
  fov: number;
  /** Sim seconds after wave 20 starts. */
  extra: number;
}

/** One HUD-less frame of the Sand Colossus on Glasspan through the cinematic camera, as a data URL. */
async function keyArt(browser: Browser, width: number, height: number, v: View): Promise<string> {
  const page = await openRun(browser, { map: 'glasspan', seed: 1, width, height });
  await toWave(page, 20, v.extra);
  await hideUi(page);
  await tick(page, 100);
  // where the Colossus stands 12 sim seconds into wave 20 on Glasspan with seed 1 (deterministic; re-aim if the
  // balance data changes)
  const boss = { x: -51, z: -23 };
  await cinematic(page, {
    pos: [boss.x + Math.sin(v.angle) * v.dist, v.height, boss.z + Math.cos(v.angle) * v.dist],
    look: [boss.x, v.lookY, boss.z],
    fov: v.fov,
  });
  await page.evaluate(() => (window as any).__hideBars());
  await tick(page, 2);
  const png = await page.screenshot({ type: 'png' });
  await page.context().close();
  return `data:image/png;base64,${png.toString('base64')}`;
}

async function art(browser: Browser): Promise<void> {
  console.log('art');
  const wide = await keyArt(browser, 3840, 2160, { angle: 0.7, dist: 52, height: 12, lookY: 11, fov: 40, extra: 12 });
  const tall = await keyArt(browser, 1800, 2400, { angle: 0.7, dist: 58, height: 22, lookY: 10, fov: 46, extra: 12 });
  const hero = await keyArt(browser, 3840, 1240, { angle: 0.7, dist: 60, height: 14, lookY: 8, fov: 26, extra: 12 });
  const list: Art[] = [
    { file: 'header_capsule_920x430.jpg', w: 920, h: 430, bg: wide, logo: { w: 0.72, y: 0.22 } },
    { file: 'small_capsule_462x174.jpg', w: 462, h: 174, bg: wide, dim: 0.45, logo: { w: 0.95, y: 0.5 } },
    { file: 'main_capsule_1232x706.jpg', w: 1232, h: 706, bg: wide, logo: { w: 0.68, y: 0.2 } },
    { file: 'vertical_capsule_748x896.jpg', w: 748, h: 896, bg: tall, logo: { w: 0.9, y: 0.2 } },
    { file: 'library_capsule_600x900.jpg', w: 600, h: 900, bg: tall, logo: { w: 0.9, y: 0.2 } },
    { file: 'library_header_920x430.jpg', w: 920, h: 430, bg: wide, logo: { w: 0.72, y: 0.22 } },
    { file: 'library_hero_3840x1240.png', w: 3840, h: 1240, bg: hero },
    { file: 'library_logo_1280x236.png', w: 1280, h: 236, logo: { w: 0.98, y: 0.5 }, transparent: true },
    { file: 'page_background_1438x810.jpg', w: 1438, h: 810, bg: wide, dim: 0.38 },
  ];
  for (const a of list) await compose(browser, a);
}

// ---- screenshots --------------------------------------------------------------------------------------------------

async function shot(page: Page, name: string): Promise<void> {
  const png = await page.screenshot({ path: join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 92 });
  console.log(`  screenshots/${name}.jpg  ${(png.length / 1024).toFixed(0)} KB`);
  await page.context().close();
}

const FULL = { width: 1920, height: 1080 };

/** HUD-visible gameplay at 1920×1080. */
async function screenshots(browser: Browser): Promise<void> {
  console.log('screenshots');
  mkdirSync(SHOTS, { recursive: true });

  const fight = async (name: string, map: MapId, seed: number, wave: number, extra: number) => {
    const page = await openRun(browser, { map, seed, ...FULL });
    await toWave(page, wave, extra);
    await tick(page, 90);
    await untilOrbital(page, 170);
    await shot(page, name);
  };
  await fight('01-glasspan-sand-colossus', 'glasspan', 1, 20, 14);
  await fight('02-scar-twin-leviathans', 'scar', 2, 20, 30);
  await fight('03-twinmaw-sand-colossus', 'twinmaw', 1, 20, 14);
  await fight('04-scar-leviathan', 'scar', 5, 10, 14);

  // the upgrade panel: click a standing turret
  {
    const page = await openRun(browser, { map: 'glasspan', seed: 3, ...FULL });
    await toWave(page, 7, 8);
    await tick(page, 90);
    const at = await page.evaluate(() => {
      const g = (window as any).__game;
      // the turret nearest the middle of the screen
      const list = g.getState().turrets.map((t: any) => g.padScreenPos(t.padId));
      list.sort((a: any, b: any) => Math.hypot(a.x - 960, a.y - 500) - Math.hypot(b.x - 960, b.y - 500));
      return list[0];
    });
    await page.mouse.click(at.x, at.y);
    await tick(page, 30);
    await shot(page, '05-turret-upgrade');
  }

  await fight('06-twinmaw-wave-8', 'twinmaw', 4, 8, 12);

  // Arsenal: the between-runs screen, on a fresh profile
  {
    const page = await openRun(browser, { map: 'scar', seed: 1, ...FULL, menu: true });
    await page.click('[data-testid="arsenal-open"]');
    await tick(page, 40);
    await shot(page, '07-arsenal');
  }

  // Gauntlet boon draft: win, continue into endless, wait for the cards
  {
    const page = await openRun(browser, { map: 'scar', seed: 2, ...FULL });
    await toWave(page, 20, 0);
    await page.evaluate(() => {
      const g = (window as any).__game;
      for (let i = 0; i < 2000 && g.getState().phase !== 'won'; i++) g.advance(0.5);
    });
    await tick(page, 60);
    await page.click('[data-testid="continue-button"]');
    // one sim step at a time until the draft opens (the bot would pick on the very next step), then freeze the clock
    const open = await page.evaluate(() => {
      const w = window as any;
      const g = w.__game;
      for (let i = 0; i < 60 * 600 && !g.getState().draft; i++) g.advance(1 / 60);
      if (!g.getState().draft) return false;
      w.__hold(60);
      return !document.querySelector('[data-testid="draft"]')?.classList.contains('hidden');
    });
    if (!open) throw new Error('no boon draft appeared');
    await shot(page, '08-gauntlet-boon-draft');
  }
}

// ---- trailer ------------------------------------------------------------------------------------------------------

interface Clip { name: string; map: MapId; seed: number; wave: number; extra: number; seconds: number; orbitalAt?: number }

// clip 1 is the micro trailer Steam cuts, so it opens on the loudest moment
const CLIPS: Clip[] = [
  { name: 'clip-1-sand-colossus', map: 'glasspan', seed: 1, wave: 20, extra: 16, seconds: 8, orbitalAt: 1.5 },
  { name: 'clip-2-build-up', map: 'glasspan', seed: 3, wave: 3, extra: 0, seconds: 7 },
  { name: 'clip-3-leviathan', map: 'scar', seed: 5, wave: 10, extra: 10, seconds: 8 },
  { name: 'clip-4-twin-maw', map: 'twinmaw', seed: 1, wave: 15, extra: 10, seconds: 7 },
  { name: 'clip-5-twin-leviathans', map: 'scar', seed: 2, wave: 20, extra: 28, seconds: 7, orbitalAt: 3 },
  { name: 'clip-6-last-wave', map: 'twinmaw', seed: 1, wave: 20, extra: 14, seconds: 8, orbitalAt: 3 },
];

function ffmpeg(args: string[]): ChildProcess {
  return spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
}

async function record(browser: Browser, c: Clip): Promise<void> {
  const page = await openRun(browser, { map: c.map, seed: c.seed, ...FULL, audio: c.seconds });
  await toWave(page, c.wave, c.extra);
  await tick(page, 45);
  if (c.orbitalAt !== undefined) {
    // run (unrecorded) until just before the bot's next strike so it lands on camera at `orbitalAt`
    await untilOrbital(page, 0);
    await page.evaluate((lead) => {
      const w = window as any;
      const g = w.__game;
      for (let i = 0; i < 2000 && g.getState().abilities.orbital.cd > lead; i++) w.__tick(3);
    }, c.orbitalAt);
  }
  // first user gesture: the game creates its (offline) audio context now, so the recording starts at t = 0
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup')));

  const silent = join(TRAILER, `${c.name}.video.mp4`);
  const enc = ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-b:v', '10M', '-maxrate', '14M', '-bufsize', '20M', '-pix_fmt', 'yuv420p', silent]);
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < c.seconds * FPS; i++) {
    await page.evaluate(() => (window as any).__frame());
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, optimizeForSpeed: true });
    if (!enc.stdin!.write(Buffer.from(data, 'base64'))) await once(enc.stdin!, 'drain');
  }
  enc.stdin!.end();
  const [code] = await once(enc, 'close');
  if (code !== 0) throw new Error(`ffmpeg failed for ${c.name}`);

  const wavB64 = await page.evaluate(() => (window as any).__wav() as Promise<string>);
  await page.context().close();
  const wav = join(TRAILER, `${c.name}.wav`);
  if (wavB64) writeFileSync(wav, Buffer.from(wavB64, 'base64'));
  else console.warn(`  (${c.name}: no audio rendered, writing silence)`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent,
    ...(wavB64 ? ['-i', wav] : ['-f', 'lavfi', '-i', `anullsrc=r=${RATE}:cl=stereo`]),
    '-c:v', 'copy', '-af', 'alimiter=limit=0.89:level=false', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', join(TRAILER, `${c.name}.mp4`)]);
  rmSync(silent);
  rmSync(wav, { force: true });
  console.log(`  trailer/${c.name}.mp4  ${c.seconds}s`);
}

async function trailer(browser: Browser): Promise<void> {
  console.log('trailer');
  mkdirSync(TRAILER, { recursive: true });
  for (const c of CLIPS) await record(browser, c);
  const list = join(TRAILER, 'list.txt');
  writeFileSync(list, CLIPS.map((c) => `file '${c.name}.mp4'`).join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', join(TRAILER, 'trailer.mp4')]);
  rmSync(list);
  console.log(`  trailer/trailer.mp4  ${CLIPS.reduce((n, c) => n + c.seconds, 0)}s`);
}

// ---- main ---------------------------------------------------------------------------------------------------------

async function waitServer(proc: ChildProcess): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error('vite preview exited (port in use?)');
    try { if ((await fetch(BASE)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no server on ${BASE}`);
}

async function main(): Promise<void> {
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',') ?? ['art', 'shots', 'trailer'];
  if (process.argv.includes('--build') || !existsSync(join(ROOT, 'dist/index.html'))) {
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  }
  mkdirSync(OUT, { recursive: true });
  const server = spawn(join(ROOT, 'node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  let browser: Browser | null = null;
  try {
    await waitServer(server);
    browser = await chromium.launch({ channel: 'chromium', args: GPU });
    if (only.includes('art')) await art(browser);
    if (only.includes('shots')) await screenshots(browser);
    if (only.includes('trailer')) await trailer(browser);
  } finally {
    await browser?.close();
    server.kill();
  }
}

await main();
