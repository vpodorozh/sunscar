// Performance sweep template (PHASE3 §P3-0 / §F): every registered map at its wave 20 under the mobile-low preset,
// bot playing at 1×. SwiftShader fps is only indicative (logged); the gate is on the preset's budgets: draw calls and
// live particles (sparks + smoke + debris caps of PRESETS['mobile-low']).
import { expect, test } from '@playwright/test';
import { PRESETS } from '../../src/app/device';
import { registeredMaps } from '../../src/sim/map';

const SAMPLE_S = 20;
const MAX_DRAW_CALLS = 180;
const LOW = PRESETS['mobile-low'];
const PARTICLE_CAP = LOW.sparks + LOW.smoke + LOW.debris;

for (const map of registeredMaps()) {
  test(`perf: ${map} wave 20 on mobile-low stays inside the draw-call and particle budgets`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs: string[] = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`/?q=low&map=${map}&wave=20&autoplay&speed=1&god&seed=1&mute&test`);
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
    const samples: { fps: number; drawCalls: number; particles: number }[] = [];
    for (let i = 0; i < SAMPLE_S; i++) {
      await page.waitForTimeout(1000);
      samples.push(await page.evaluate(() => { const p = window.__game.perf(); return { fps: p.fps, drawCalls: p.drawCalls, particles: p.particles }; }));
    }
    const fps = samples.map((x) => x.fps).sort((a, b) => a - b)[samples.length >> 1]!;
    const maxCalls = Math.max(...samples.map((x) => x.drawCalls));
    const maxParticles = Math.max(...samples.map((x) => x.particles));
    const state = await page.evaluate(() => window.__game.getState());
    test.info().annotations.push({ type: 'perf', description: `${map}: median fps ${fps.toFixed(1)} (SwiftShader), max draw calls ${maxCalls}, max particles ${maxParticles}, wave ${state.wave}, alive ${state.enemiesAlive}` });
    console.log(`[perf] ${map}: median fps ${fps.toFixed(1)}, max draw calls ${maxCalls}, max particles ${maxParticles}, wave ${state.wave}`);
    expect(state.wave).toBeGreaterThanOrEqual(20);
    expect(maxCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    expect(maxParticles).toBeLessThanOrEqual(PARTICLE_CAP);
    expect(errs).toEqual([]);
  });
}
