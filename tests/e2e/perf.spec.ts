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
    // Drive the sim, not the wall clock: under machine load SwiftShader frames are slow and the pre-wave countdown
    // can outlast any fixed wait. Step the (bot-played) sim synchronously until wave 20 is live and its first enemies
    // are on the field, then sample real frames while nudging the sim forward each second.
    const reached = await page.evaluate(() => {
      const g = window.__game;
      for (let i = 0; i < 240 && g.getState().wave < 20; i++) g.advance(0.25); // ≤ 60 s of sim
      g.advance(6); // let the first spawn groups walk in
      return g.getState().wave;
    });
    expect(reached).toBeGreaterThanOrEqual(20);
    const samples: { fps: number; drawCalls: number; particles: number; alive: number }[] = [];
    for (let i = 0; i < SAMPLE_S; i++) {
      await page.evaluate(() => window.__game.advance(0.5)); // guaranteed sim progress (frames add the rest)
      await page.waitForTimeout(1000);
      samples.push(await page.evaluate(() => {
        const g = window.__game; const p = g.perf();
        return { fps: p.fps, drawCalls: p.drawCalls, particles: p.particles, alive: g.getState().enemiesAlive };
      }));
    }
    const fps = samples.map((x) => x.fps).sort((a, b) => a - b)[samples.length >> 1]!;
    const maxCalls = Math.max(...samples.map((x) => x.drawCalls));
    const maxParticles = Math.max(...samples.map((x) => x.particles));
    const state = await page.evaluate(() => window.__game.getState());
    test.info().annotations.push({ type: 'perf', description: `${map}: median fps ${fps.toFixed(1)} (SwiftShader), max draw calls ${maxCalls}, max particles ${maxParticles}, wave ${state.wave}, alive ${state.enemiesAlive}` });
    console.log(`[perf] ${map}: median fps ${fps.toFixed(1)}, max draw calls ${maxCalls}, max particles ${maxParticles}, wave ${state.wave}`);
    expect(state.wave).toBeGreaterThanOrEqual(20);
    // the budgets only mean something if the scene was busy: enemies on the field and the renderer drawing
    expect(Math.max(...samples.map((x) => x.alive))).toBeGreaterThan(0);
    expect(maxCalls).toBeGreaterThan(0);
    expect(maxCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    expect(maxParticles).toBeLessThanOrEqual(PARTICLE_CAP);
    expect(errs).toEqual([]);
  });
}

// P3-F worst case: the Sand Colossus (wave 20) on Twin Maw, twelve Cluster Field mine layers seeding both flanks and
// waves of Splitters bursting into scuttlers, on mobile-low. Same budgets as above.
test('perf: worst case (colossus + splitter swarms + cluster mines) on mobile-low stays inside the budgets', async ({ page }) => {
  test.setTimeout(150_000);
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('/?q=low&map=twinmaw&wave=20&speed=1&god&seed=1&mute&test&allturrets&money=200000');
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => {
    const g = window.__game;
    g.start();
    // mine layers on both flanks, upgraded into Cluster Field; a pulse + mortar line so the splitters die on screen
    const mines = [0, 3, 6, 10, 4, 9, 12, 15, 18, 22, 16, 21];
    const others: [number, 'pulse' | 'mortar' | 'arc'][] = [[1, 'pulse'], [13, 'pulse'], [5, 'mortar'], [17, 'mortar'], [2, 'arc'], [14, 'arc']];
    for (const p of mines) g.placeTurret(p, 'mine');
    for (const [p, t] of others) g.placeTurret(p, t);
    for (const t of g.getState().turrets) { g.upgradeTurret(t.id); g.upgradeTurret(t.id); g.chooseBranch(t.id, 'A'); }
    g.callNextWave(); // straight into wave 20 (the colossus)
  });
  const samples: { fps: number; drawCalls: number; particles: number }[] = [];
  for (let i = 0; i < SAMPLE_S; i++) {
    if (i % 4 === 0) await page.evaluate(() => window.__game.spawn('splitter', 16));
    await page.evaluate(() => window.__game.advance(1)); // guarantee sim progress (SwiftShader frames are slow)
    await page.waitForTimeout(1000);
    samples.push(await page.evaluate(() => { const p = window.__game.perf(); return { fps: p.fps, drawCalls: p.drawCalls, particles: p.particles }; }));
  }
  const state = await page.evaluate(() => window.__game.getState());
  const fps = samples.map((x) => x.fps).sort((a, b) => a - b)[samples.length >> 1]!;
  const maxCalls = Math.max(...samples.map((x) => x.drawCalls));
  const maxParticles = Math.max(...samples.map((x) => x.particles));
  console.log(`[perf] worst case: median fps ${fps.toFixed(1)}, max draw calls ${maxCalls}, max particles ${maxParticles}, alive ${state.enemiesAlive}, kills ${state.stats.kills}`);
  test.info().annotations.push({ type: 'perf', description: `worst case: median fps ${fps.toFixed(1)}, draw calls ${maxCalls}, particles ${maxParticles}` });
  expect(state.turrets.filter((t) => t.type === 'mine' && t.branch === 'A').length).toBe(12);
  expect(state.wave).toBe(20); // the colossus wave (spawned at delay 0)
  expect(state.stats.kills).toBeGreaterThan(10);
  expect(maxCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
  expect(maxParticles).toBeLessThanOrEqual(PARTICLE_CAP);
  expect(errs).toEqual([]);
});

// MAPS2 worst cases on mobile-low: Drowned Wadi through a whole flood (surge foam, spray, swept tumbles) and Nightbloom
// with the gate toggled every cooldown while a swarm walks both branches. Same budgets as above.
for (const map of ['wadi', 'nightbloom'] as const) {
  test(`perf: ${map} mechanic worst case on mobile-low stays inside the budgets`, async ({ page }) => {
    test.setTimeout(150_000);
    const errs: string[] = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`/?q=low&map=${map}&wave=18&autoplay&speed=1&god&seed=1&mute&test&money=20000`);
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
    await page.evaluate(() => window.__game.start());
    const samples: { drawCalls: number; particles: number; phase: number }[] = [];
    for (let i = 0; i < SAMPLE_S; i++) {
      await page.evaluate((i) => {
        const g = window.__game;
        if (i % 5 === 0) g.spawn('scuttler', 14);
        g.mapAction(0); // the gate (refused on the Wadi: no map action)
        g.advance(1.5);
      }, i);
      await page.waitForTimeout(700);
      samples.push(await page.evaluate(() => {
        const p = window.__game.perf();
        const m = window.__game.getState().mech as { phase?: number } | null;
        return { drawCalls: p.drawCalls, particles: p.particles, phase: m?.phase ?? 0 };
      }));
    }
    const maxCalls = Math.max(...samples.map((x) => x.drawCalls));
    const maxParticles = Math.max(...samples.map((x) => x.particles));
    console.log(`[perf] ${map} mechanic: max draw calls ${maxCalls}, max particles ${maxParticles}`);
    test.info().annotations.push({ type: 'perf', description: `${map} mechanic: draw calls ${maxCalls}, particles ${maxParticles}` });
    if (map === 'wadi') expect(samples.some((x) => x.phase >= 2)).toBe(true); // a flood ran during the sample
    expect(maxCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    expect(maxParticles).toBeLessThanOrEqual(PARTICLE_CAP);
    expect(errs).toEqual([]);
  });
}

// MAPS2 §5: flora, water and the mechanic view cost at most 14 draw calls over The Scar's static scene.
test('perf: a new map\'s static scene costs at most Scar + 14 draw calls on mobile-low', async ({ page }) => {
  test.setTimeout(90_000);
  const calls = async (map: string) => {
    await page.goto(`/?q=low&map=${map}&seed=1&mute&test`);
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(1200);
    return page.evaluate(() => window.__game.perf().drawCalls);
  };
  const scar = await calls('scar');
  for (const map of ['mirage', 'wadi', 'nightbloom']) {
    const n = await calls(map);
    console.log(`[perf] static ${map}: ${n} draw calls (scar ${scar})`);
    expect(n).toBeLessThanOrEqual(scar + 14);
  }
});

// ── CAMPAIGN C ── Mirror Flats with the beam walked zone to zone over a packed lane, and Emerald Terraces with the vents
// erupting into scuttler swarms; then both static scenes against The Scar + 14. Same budgets as above.
for (const map of ['mirror', 'terraces'] as const) {
  test(`perf: ${map} mechanic worst case on mobile-low stays inside the budgets`, async ({ page }) => {
    test.setTimeout(150_000);
    const errs: string[] = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`/?q=low&map=${map}&wave=18&autoplay&speed=1&god&seed=1&mute&test&money=20000`);
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
    await page.evaluate(() => window.__game.start());
    const samples: { drawCalls: number; particles: number; busy: number }[] = [];
    for (let i = 0; i < SAMPLE_S; i++) {
      await page.evaluate((i) => {
        const g = window.__game;
        if (i % 4 === 0) g.spawn('scuttler', 30);
        g.mapAction(15); // the beam to its next zone (refused on the Terraces: no map action)
        g.advance(1.5);
      }, i);
      await page.waitForTimeout(700);
      samples.push(await page.evaluate(() => {
        const p = window.__game.perf();
        const m = window.__game.getState().mech as { moves?: number; eruptions?: number } | null;
        return { drawCalls: p.drawCalls, particles: p.particles, busy: m?.moves ?? m?.eruptions ?? 0 };
      }));
    }
    const maxCalls = Math.max(...samples.map((x) => x.drawCalls));
    const maxParticles = Math.max(...samples.map((x) => x.particles));
    console.log(`[perf] ${map} mechanic: max draw calls ${maxCalls}, max particles ${maxParticles}`);
    test.info().annotations.push({ type: 'perf', description: `${map} mechanic: draw calls ${maxCalls}, particles ${maxParticles}` });
    expect(samples[samples.length - 1]!.busy).toBeGreaterThan(2); // the beam moved / vents erupted during the sample
    expect(maxCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    expect(maxParticles).toBeLessThanOrEqual(PARTICLE_CAP);
    expect(errs).toEqual([]);
  });
}

test('perf: campaign C static scenes cost at most Scar + 14 draw calls on mobile-low', async ({ page }) => {
  test.setTimeout(90_000);
  const calls = async (map: string) => {
    await page.goto(`/?q=low&map=${map}&seed=1&mute&test`);
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(1200);
    return page.evaluate(() => window.__game.perf().drawCalls);
  };
  const scar = await calls('scar');
  for (const map of ['mirror', 'terraces']) {
    const n = await calls(map);
    console.log(`[perf] static ${map}: ${n} draw calls (scar ${scar})`);
    expect(n).toBeLessThanOrEqual(scar + 14);
  }
});
// ── end CAMPAIGN C ──

// ── CAMPAIGN D ──
// CAMPAIGN §8 worst case: Veinfall with all six vein pads armed and paying at once while swarms walk both lanes
// (spark arcs, rings, pips and strips all live), plus the static-scene delta over The Scar. Same budgets as above.
test('perf: veinfall with six veins paying at once on mobile-low stays inside the budgets', async ({ page }) => {
  test.setTimeout(150_000);
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('/?q=low&map=veinfall&wave=18&seed=1&god&mute&test&money=20000');
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => {
    const g = window.__game;
    g.start();
    for (const p of [0, 1, 4, 5, 9, 15]) g.placeTurret(p, 'pulse');
  });
  const samples: { drawCalls: number; particles: number; paid: number }[] = [];
  for (let i = 0; i < SAMPLE_S; i++) {
    await page.evaluate((i) => {
      const g = window.__game;
      if (i % 4 === 0) g.spawn('scuttler', 14);
      g.advance(1.5);
    }, i);
    await page.waitForTimeout(700);
    samples.push(await page.evaluate(() => {
      const p = window.__game.perf();
      const m = window.__game.getState().mech as unknown as { paid?: number } | null;
      return { drawCalls: p.drawCalls, particles: p.particles, paid: m?.paid ?? 0 };
    }));
  }
  const maxCalls = Math.max(...samples.map((x) => x.drawCalls));
  const maxParticles = Math.max(...samples.map((x) => x.particles));
  console.log(`[perf] veinfall veins: max draw calls ${maxCalls}, max particles ${maxParticles}, paid ${samples.at(-1)!.paid}`);
  test.info().annotations.push({ type: 'perf', description: `veinfall veins: draw calls ${maxCalls}, particles ${maxParticles}` });
  expect(samples.at(-1)!.paid).toBeGreaterThan(0);
  expect(maxCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
  expect(maxParticles).toBeLessThanOrEqual(PARTICLE_CAP);
  expect(errs).toEqual([]);
});

test('perf: veinfall\'s static scene costs at most Scar + 14 draw calls on mobile-low', async ({ page }) => {
  test.setTimeout(60_000);
  const calls = async (map: string) => {
    await page.goto(`/?q=low&map=${map}&seed=1&mute&test`);
    await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(1200);
    return page.evaluate(() => window.__game.perf().drawCalls);
  };
  const scar = await calls('scar');
  const n = await calls('veinfall');
  console.log(`[perf] static veinfall: ${n} draw calls (scar ${scar})`);
  expect(n).toBeLessThanOrEqual(scar + 14);
});
// ── /CAMPAIGN D ──
