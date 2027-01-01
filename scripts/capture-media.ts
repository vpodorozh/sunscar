// Media capture (roadmap 4.4, PHASE4 P4-B). A plain Playwright library script, not a test:
//
//   node scripts/capture-media.ts            # uses dist/ (builds it first if missing)
//   node scripts/capture-media.ts --build    # rebuild first
//
// Serves dist/ with `vite preview`, lets the autoplay bot (`?autoplay&seed&god&money&wave&test`) fight boss waves on all
// three maps and photographs the loud moments (an orbital strike landing, a boss dying, a big combo). Writes:
//   public/og.png, docs/media/cover.png         1200×630 link-preview card (HUD hidden, wordmark)
//   docs/media/landscape-{1..5}.png             1280×720
//   docs/media/portrait-{1..5}.png              720×1280 (phone emulation, 360×640 @2x)
//   public/screenshots/{wide,narrow}-{1,2}.png  manifest screenshots (copies of the first two of each)
//   docs/media/clip.webm                        ~6 s of the Scar boss wave (GIF conversion is an owner action)
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.MEDIA_PORT ?? 4290);
const BASE = `http://localhost:${PORT}`;
const MEDIA = join(ROOT, 'docs/media');
const SHOTS = join(ROOT, 'public/screenshots');
const LAUNCH = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };

type Moment = 'orbital' | 'boss' | 'combo';

interface Scene {
  map: 'scar' | 'glasspan' | 'twinmaw';
  wave: number;
  seed: number;
  money: number;
  /** Sim seconds fast-forwarded (bot builds and the wave walks in) before watching in real time. */
  lead: number;
  /** Moments worth a photo, in order of preference; the first one seen wins. */
  want: Moment[];
}

// five scenes per orientation: each map's boss, plus two crowded mid-game waves
const SCENES: Scene[] = [
  { map: 'scar', wave: 10, seed: 2, money: 9000, lead: 10, want: ['orbital', 'combo', 'boss'] },
  { map: 'glasspan', wave: 20, seed: 1, money: 30000, lead: 14, want: ['orbital', 'combo', 'boss'] },
  { map: 'twinmaw', wave: 20, seed: 1, money: 30000, lead: 14, want: ['boss', 'combo', 'orbital'] },
  { map: 'scar', wave: 15, seed: 5, money: 12000, lead: 12, want: ['combo', 'orbital'] },
  { map: 'glasspan', wave: 13, seed: 3, money: 9000, lead: 12, want: ['orbital', 'combo'] },
];

const WIDE: BrowserContextOptions = { viewport: { width: 1280, height: 720 } };
const NARROW: BrowserContextOptions = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

function url(s: Scene): string {
  return `${BASE}/?map=${s.map}&wave=${s.wave}&seed=${s.seed}&money=${s.money}&len=siege&god&autoplay&mute&test`;
}

async function open(page: Page, s: Scene): Promise<void> {
  await page.goto(url(s));
  await page.waitForFunction(() => window.__game?.ready === true, undefined, { timeout: 20_000 });
  await page.evaluate((lead) => {
    const g = window.__game;
    g.start();
    g.advance(3);
    g.callNextWave();
    g.advance(lead);
  }, s.lead);
  if (s.want[0] === 'orbital') {
    // fast-forward until the bot's Orbital Lance is about to come off cooldown, so the strike lands on camera
    await page.evaluate(() => {
      const g = window.__game;
      for (let t = 0; t < 90 && g.getState().abilities.orbital.cd > 1.2; t += 0.25) g.advance(0.25);
    });
  }
}

/** Watch the running game (real time) until one of `want` happens; resolves with what was seen (null on timeout). */
async function waitMoment(page: Page, want: Moment[], timeoutMs = 30_000): Promise<Moment | null> {
  return page.evaluate(async ({ want, timeoutMs }) => {
    const g = window.__game;
    const s0 = g.getState();
    let lastCd = s0.abilities.orbital.cd;
    const bossDone = (s: ReturnType<typeof g.getState>) => s.stats.waveLog.filter((x) => x === 2).length;
    const bosses0 = bossDone(s0);
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      await new Promise((r) => setTimeout(r, 50));
      const s = g.getState();
      if (s.phase !== 'playing' && s.phase !== 'countdown') return null;
      const seen: string[] = [];
      if (s.abilities.orbital.cd > lastCd + 1) seen.push('orbital');
      if (bossDone(s) > bosses0) seen.push('boss');
      if (s.combo.count >= 8) seen.push('combo');
      lastCd = s.abilities.orbital.cd;
      // the preferred moment only, for a while; then any of them
      const hit = performance.now() - t0 < 8000 ? (seen.includes(want[0]!) ? want[0] : undefined) : want.find((m) => seen.includes(m));
      if (hit) return hit;
    }
    return null;
  }, { want, timeoutMs });
}

/** Extra delay so the effect is on screen (the orbital lance lands after its charge-up). */
const SETTLE: Record<Moment, number> = { orbital: 1100, boss: 150, combo: 0 };

/** A frame whose WebGL canvas came out black (SwiftShader hiccup) compresses to almost nothing: retry it. */
const MIN_PNG_BYTES = 300_000;

async function shoot(browser: Browser, ctxOpts: BrowserContextOptions, s: Scene, path: string): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    await open(page, s);
    const m = await waitMoment(page, s.want);
    await page.waitForTimeout(m ? SETTLE[m] : 0);
    const png = await page.screenshot({ path });
    await ctx.close();
    console.log(`  ${path.replace(`${ROOT}/`, '')}  ${s.map} w${s.wave}  ${m ?? 'timeout'}  ${(png.length / 1024).toFixed(0)} KB`);
    if (png.length >= MIN_PNG_BYTES) return;
  }
  throw new Error(`${path}: blank frame three times`);
}

/** Link-preview card: the Scar boss fight with the HUD hidden and the wordmark over the sky. */
async function cover(browser: Browser): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 } });
  const page = await ctx.newPage();
  const s = SCENES[0]!;
  await open(page, s);
  const m = await waitMoment(page, ['orbital', 'combo']);
  await page.waitForTimeout(m ? SETTLE[m] - 250 : 0);
  await page.evaluate(() => {
    for (const id of ['hud', 'overlay']) (document.getElementById(id) as HTMLElement).style.visibility = 'hidden';
    const card = document.createElement('div');
    card.style.cssText = 'position:fixed;left:56px;top:48px;z-index:200;color:#f4e3c8;pointer-events:none;'
      + 'font-family:ui-sans-serif,system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;text-shadow:0 2px 18px rgba(0,0,0,.55)';
    card.innerHTML = '<div style="font:700 15px ui-monospace,Menlo,monospace;letter-spacing:.32em;color:#ff8a1f">FORTRESS DEFENSE</div>'
      + '<div style="font-weight:900;font-size:112px;letter-spacing:-.045em;line-height:.95">SUNSCAR</div>'
      + '<div style="font:600 17px ui-monospace,Menlo,monospace;letter-spacing:.18em;margin-top:10px">PLAY FREE IN THE BROWSER</div>';
    document.body.append(card);
  });
  await page.waitForTimeout(250);
  const out = join(MEDIA, 'cover.png');
  await page.screenshot({ path: out });
  copyFileSync(out, join(ROOT, 'public/og.png'));
  console.log(`  docs/media/cover.png + public/og.png  ${m ?? 'timeout'}`);
  await ctx.close();
}

async function clip(browser: Browser): Promise<void> {
  const ctx = await browser.newContext(WIDE);
  const page = await ctx.newPage();
  const s = SCENES[0]!;
  await open(page, s);
  await page.screencast.start({ path: join(MEDIA, 'clip.webm'), size: { width: 1280, height: 720 } });
  await page.waitForTimeout(6000);
  await page.screencast.stop();
  console.log('  docs/media/clip.webm');
  await ctx.close();
}

async function waitServer(proc: ChildProcess): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) throw new Error('vite preview exited');
    try { if ((await fetch(BASE)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no server on ${BASE}`);
}

async function main(): Promise<void> {
  if (process.argv.includes('--build') || !existsSync(join(ROOT, 'dist/index.html'))) {
    execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
  }
  mkdirSync(MEDIA, { recursive: true });
  mkdirSync(SHOTS, { recursive: true });
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  const browser = await chromium.launch(LAUNCH);
  try {
    await waitServer(server);
    console.log('cover');
    await cover(browser);
    console.log('clip');
    await clip(browser);
    for (const [name, opts] of [['landscape', WIDE], ['portrait', NARROW]] as const) {
      console.log(name);
      for (let i = 0; i < SCENES.length; i++) await shoot(browser, opts, SCENES[i]!, join(MEDIA, `${name}-${i + 1}.png`));
    }
    for (const i of [1, 2]) {
      copyFileSync(join(MEDIA, `landscape-${i}.png`), join(SHOTS, `wide-${i}.png`));
      copyFileSync(join(MEDIA, `portrait-${i}.png`), join(SHOTS, `narrow-${i}.png`));
    }
  } finally {
    await browser.close();
    server.kill();
  }
}

await main();
