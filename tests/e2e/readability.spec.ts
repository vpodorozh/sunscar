// Release review #1 S2: field readability with effects on (bloom, storm, flood). Late-wave scenes on deterministic
// seeds, the bot playing with a full Fortress Works build so the field is under heavy fire.
//   npx playwright test readability.spec.ts --project=chromium            luminance gates
//   SHOTS=1 SHOTS_TAG=after npx playwright test readability.spec.ts ...   also writes docs/screenshots/readability/
// Gates, measured on the WebGL canvas with the DOM HUD hidden:
//   - no more than 5 % of the frame at full white (every channel ≥ 250) on a Nightbloom / Glasspan wave-20 Siege fight
//     (the review's bloom acceptance), and no more than 5 % near-white (every channel ≥ 235);
//   - Drowned Wadi storm + flood keeps contrast: luminance spread (p95 − p5) and RMS contrast above a floor, so pads,
//     turrets and enemies do not melt into one grey-green.
import { expect, test, type Page } from '@playwright/test';

const OUT = 'docs/screenshots/readability';
const TAG = process.env.SHOTS_TAG ?? 'after';

interface Stats { white: number; near: number; mean: number; rms: number; p5: number; p95: number }

async function openPage(page: Page, query: string, autoplay = true): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/?${query}&q=desktop&god${autoplay ? '&autoplay' : ''}&mute&test&len=siege`);
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  // SwiftShader frames are slow: freeze the adaptive quality ladder so bloom and shadows stay on (the desktop look)
  await page.evaluate(() => { (window as unknown as { __quality: { level: number } }).__quality.level = 99; });
  return errs;
}

/** Step the bot-played sim until `wave` is live, then a further `into` seconds; buy a broad Fortress Works build. */
async function reach(page: Page, wave: number, into: number, fortify = true): Promise<number> {
  return page.evaluate(([w, t, f]) => {
    const g = window.__game;
    g.start();
    for (let i = 0; i < 400 && g.getState().wave < w; i++) g.advance(0.25);
    if (f) {
      for (let i = 0; i < 3; i++) g.upgradeCannon();
      for (let i = 0; i < 40; i++) g.forge();
      for (let i = 0; i < 6; i++) g.fortify('battery');
      for (let i = 0; i < 4; i++) { g.fortify('array'); g.fortify('bastion'); }
    }
    g.advance(t);
    return g.getState().wave;
  }, [wave, into, fortify] as const);
}

/** Luminance statistics of the canvas alone (HUD hidden for the capture). */
async function measure(page: Page): Promise<Stats> {
  await page.evaluate(() => {
    const st = document.createElement('style');
    st.dataset.readability = '';
    st.textContent = '#hud,#hud-insets,#overlay{visibility:hidden!important}';
    document.head.append(st);
  });
  const buf = await page.locator('#game').screenshot();
  await page.evaluate(() => document.querySelectorAll('style[data-readability]').forEach((n) => n.remove()));
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const x = c.getContext('2d')!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const hist = new Uint32Array(256);
    let white = 0; let near = 0; let sum = 0; let sum2 = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]!; const g = d[i + 1]!; const b = d[i + 2]!;
      if (r >= 250 && g >= 250 && b >= 250) white++;
      if (r >= 235 && g >= 235 && b >= 235) near++;
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      sum += l; sum2 += l * l;
      hist[Math.min(255, Math.round(l * 255))]!++;
    }
    const pct = (q: number) => { let acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]!; if (acc >= q * n) return i / 255; } return 1; };
    const mean = sum / n;
    return { white: white / n, near: near / n, mean, rms: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), p5: pct(0.05), p95: pct(0.95) };
  }, buf.toString('base64'));
}

async function shot(page: Page, name: string): Promise<void> {
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/${TAG}-${name}.png` });
}

const log = (name: string, s: Stats) => {
  const line = `[readability] ${name}: white ${(s.white * 100).toFixed(2)}%  near-white ${(s.near * 100).toFixed(2)}%  mean ${s.mean.toFixed(3)}  rms ${s.rms.toFixed(3)}  p5–p95 ${s.p5.toFixed(3)}–${s.p95.toFixed(3)}`;
  console.log(line);
  test.info().annotations.push({ type: 'readability', description: line });
};

test.describe('readability (S2)', () => {
  test.setTimeout(150_000);

  test('Drowned Wadi storm + flood keeps contrast', async ({ page }) => {
    // no bot: it calls waves early, and the storm ends with its wave. Build the bot's Wadi plan by hand instead.
    const errs = await openPage(page, 'map=wadi&wave=12&seed=2&money=900000', false);
    // wave 12 is a storm wave and a flood wave: step into the hold (water up, low pads under)
    const held = await page.evaluate(() => {
      const g = window.__game;
      g.start();
      const plan: [number, string][] = [[5, 'pulse'], [18, 'pulse'], [3, 'mortar'], [11, 'pulse'], [1, 'arc'], [7, 'lance'], [13, 'mortar'],
        [19, 'flak'], [0, 'pulse'], [15, 'pulse'], [8, 'mortar'], [16, 'stasis'], [10, 'pulse'], [4, 'arc'], [17, 'flak'], [9, 'lance']];
      for (const [pad, type] of plan) g.placeTurret(pad, type as never);
      const seen: string[] = [];
      for (let i = 0; i < 400; i++) {
        const s = g.advance(0.25);
        const m = s.mech as { phase: number; t: number } | undefined;
        if (i % 8 === 0) seen.push(`${s.wave}/${s.storm}/${m?.phase}/${m?.t}`);
        if (s.storm && m && m.phase === 3 && m.t < 12) return true;
      }
      return seen.join(' ');
    });
    expect(held).toBe(true);
    await page.waitForTimeout(4000); // storm fog lerp (~3 s) and the water fill settle in real frames
    await shot(page, 'wadi-storm-flood');
    const s = await measure(page);
    log('wadi storm+flood w12', s);
    expect(s.white).toBeLessThan(0.05);
    expect(s.p95 - s.p5).toBeGreaterThan(0.18); // before the fix: 0.145, after: ~0.21
    expect(s.rms).toBeGreaterThan(0.072); // before the fix: 0.063, after: ~0.081
    expect(errs).toEqual([]);
  });

  for (const [map, seed] of [['nightbloom', 4], ['glasspan', 3]] as const) {
    test(`${map} wave-20 heavy fire stays under 5 % full white`, async ({ page }) => {
      const errs = await openPage(page, `map=${map}&wave=20&seed=${seed}&money=900000`);
      expect(await reach(page, 20, 10)).toBe(20);
      // late-wave pressure: a dense column into the turret field so every gun, the ARRAY and the battery fire at once
      await page.evaluate(() => {
        const g = window.__game;
        g.spawn('raider', 30, 'A'); g.spawn('shieldbearer', 20, 'A'); g.spawn('walker', 4, 'A'); g.spawn('gunship', 8);
        g.advance(8);
      });
      await page.waitForTimeout(3500);
      await shot(page, `${map}-w20`);
      const a = await measure(page);
      await page.evaluate(() => window.__game.advance(3));
      await page.waitForTimeout(2500);
      const b = await measure(page);
      log(`${map} w20 (a)`, a);
      log(`${map} w20 (b)`, b);
      expect(Math.max(a.white, b.white)).toBeLessThan(0.05);
      expect(Math.max(a.near, b.near)).toBeLessThan(0.05);
      expect(errs).toEqual([]);
    });
  }

  // regression views (SHOTS only): one late wave on each remaining map
  for (const [map, wave, seed] of [['scar', 18, 2], ['mirage', 18, 2], ['twinmaw', 17, 2]] as const) {
    test(`${map} wave ${wave} regression view @shots`, async ({ page }) => {
      test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');
      const errs = await openPage(page, `map=${map}&wave=${wave}&seed=${seed}&money=900000`);
      expect(await reach(page, wave, 14)).toBe(wave);
      await page.waitForTimeout(3500);
      await shot(page, `${map}-w${wave}`);
      log(`${map} w${wave}`, await measure(page));
      expect(errs).toEqual([]);
    });
  }
});
