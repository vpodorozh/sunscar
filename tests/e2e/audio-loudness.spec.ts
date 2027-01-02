// Soundtrack levels (RELEASE_REVIEW_2 M1). Renders every theme through the real Engine + Music graph in an
// OfflineAudioContext (the modules are bundled with esbuild, no app build involved) and measures gated, K-weighted
// integrated loudness (ITU-R BS.1770): themes must match each other and combat must rise over calm on every map.
import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';

interface Clip { lufs: number; peak: number }

const ENTRY = `
import { Engine } from './src/audio/engine';
import { Music } from './src/audio/music';
import { rng } from './src/audio/music/theory';

const SR = 48000, TICK = 0.1, SKIP = 4, BARS = 8;

function biquad(x, [b0, b1, b2, a1, a2]) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x.map((v) => { const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; });
}
// BS.1770 K-weighting at 48 kHz: high shelf, then high pass
const kWeight = (x) => biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]),
  [1, -2, 1, -1.99004745483398, 0.99007225036621]);

function integrated(channels) {
  const block = SR * 0.4, hop = SR * 0.1, sq = channels.map((c) => kWeight(c));
  const powers = [];
  for (let s = 0; s + block <= sq[0].length; s += hop) {
    let p = 0;
    for (const c of sq) { let sum = 0; for (let i = s; i < s + block; i++) sum += c[i] * c[i]; p += sum / block; }
    powers.push(p);
  }
  const lk = (p) => -0.691 + 10 * Math.log10(p);
  const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length;
  const abs = powers.filter((p) => lk(p) > -70);
  const gate = lk(mean(abs)) - 10;
  return lk(mean(abs.filter((p) => lk(p) > gate)));
}

window.renderClip = async (map, kind) => {
  const r = rng(1234);
  Math.random = () => r(); // noise buffers and reverb impulse: same on every render
  const { THEMES } = await import('./src/audio/music/themes');
  const dur = SKIP + BARS * THEMES[map].barDur;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * SR), SR);
  const eng = new Engine(ctx, false);
  const music = new Music(eng);
  const combat = kind !== 'calm';
  const state = {
    phase: map === 'menu' ? 'menu' : 'playing',
    enemies: combat ? Array.from({ length: kind === 'combat' ? 90 : 12 }, () => ({ hp: 1, type: 'skitter' })) : [],
    spawners: [], wave: combat ? (kind === 'combat' ? 10 : 3) : 1,
    config: { map: map === 'menu' ? 'scar' : map, mapSeed: 0 }, mods: { finalWave: 10 },
  };
  music.update(TICK, state);
  for (let t = TICK; t < dur - TICK; t += TICK) {
    const at = Math.round((t * SR) / 128) * 128 / SR;
    void ctx.suspend(at).then(() => { music.update(TICK, state); void ctx.resume(); });
  }
  const buf = await ctx.startRendering();
  const ch = [0, 1].map((i) => buf.getChannelData(i).subarray(SKIP * SR));
  let peak = 0;
  for (const c of ch) for (const v of c) peak = Math.max(peak, Math.abs(v));
  return { lufs: integrated(ch.map((c) => Float64Array.from(c))), peak: 20 * Math.log10(peak) };
};
`;

const MAPS = ['scar', 'glasspan', 'twinmaw', 'mirage', 'wadi', 'nightbloom', 'mirror', 'terraces', 'veinfall', 'gen'];

async function bundle(): Promise<string> {
  const out = await build({
    stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: 'js' },
    bundle: true, write: false, format: 'iife', target: 'es2022',
  });
  return out.outputFiles[0]!.text;
}

const render = (page: Page, map: string, kind: 'calm' | 'skirmish' | 'combat'): Promise<Clip> =>
  page.evaluate(([m, k]) => (window as unknown as { renderClip(m: string, k: string): Promise<unknown> }).renderClip(m!, k!), [map, kind]) as Promise<Clip>;

test('themes are level-matched and combat rises over calm on every map', async ({ page }) => {
  test.setTimeout(240_000);
  await page.route('**/audio-harness', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audio</title>' }));
  await page.goto('/audio-harness');
  await page.addScriptTag({ content: await bundle() });

  const calm: Record<string, number> = {};
  const rows: string[] = [];
  const peaks: number[] = [];
  const lift: Record<string, [number, number]> = {};
  for (const map of ['menu', ...MAPS]) {
    const a = await render(page, map, 'calm');
    calm[map] = a.lufs;
    peaks.push(a.peak);
    if (map === 'menu') { rows.push(`menu        ${a.lufs.toFixed(1)}  peak ${a.peak.toFixed(1)}`); continue; }
    const s = await render(page, map, 'skirmish');
    const c = await render(page, map, 'combat');
    peaks.push(s.peak, c.peak);
    lift[map] = [s.lufs - a.lufs, c.lufs - a.lufs];
    rows.push(`${map.padEnd(11)} ${a.lufs.toFixed(1)}  skirmish +${lift[map]![0].toFixed(1)}  combat +${lift[map]![1].toFixed(1)}  peak ${Math.max(a.peak, s.peak, c.peak).toFixed(1)}`);
  }
  console.log(`integrated LUFS (calm)\n${rows.join('\n')}`);

  const levels = Object.values(calm);
  expect.soft(Math.max(...levels) - Math.min(...levels), 'calm level spread between themes, LU').toBeLessThanOrEqual(2);
  for (const map of MAPS) {
    expect.soft(lift[map]![0], `${map}: a small wave is not quieter than calm`).toBeGreaterThan(0);
    expect.soft(lift[map]![1], `${map}: full combat over calm, LU`).toBeGreaterThanOrEqual(2);
    expect.soft(lift[map]![1], `${map}: combat jump stays moderate, LU`).toBeLessThanOrEqual(5);
  }
  expect(Math.max(...peaks), 'peak dBFS').toBeLessThan(-3);
});
