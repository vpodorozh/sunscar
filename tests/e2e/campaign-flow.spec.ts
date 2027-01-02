// CAMPAIGN package A (docs/tech/CAMPAIGN.md §8 "campaign-flow.spec.ts"): a scripted `?mission=m01` win stores stars
// and pays Cores once per star (a reload and a replayed win pay nothing new), mission 2 opens; finishing m09 (earlier
// missions set by the hook, then one real win) grants the three maps and VERDANT exactly once and survives a reload;
// a resumed mission stays a mission through RETRY; a mission replay link verifies and shows its stars.
import { expect, test, type Page } from '@playwright/test';
import { boot, bootUrl, waitReady } from './helpers';
import { encodeReplay } from '../../src/app/replayCode';
import { botTick, createBot } from '../../src/sim/bot';
import { missionConfig, missionStars } from '../../src/sim/mission';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf } from '../../src/sim/replay';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';

type Doc = { slices: Record<string, { v: number; d: unknown }> };
type Ledger = { cores: number; unlocked: string[] };
const ledger = async (page: Page) => ((await page.evaluate(() => window.__game.profile())) as Doc).slices.arsenal?.d as Ledger;
const campaignCores = (page: Page) => page.evaluate(() => window.__game.telemetry()
  .filter((e) => e.e === 'cores_changed' && e.reason === 'campaign')
  .reduce((n, e) => n + (e as { delta: number }).delta, 0));

/** m01: pulses / mortars as Solite allows, every wave called early; the live loop is paused so the run is deterministic. */
async function winM01(page: Page): Promise<string> {
  return page.evaluate(() => {
    const g = window.__game;
    g.pause(true);
    if (g.getState().phase === 'menu') g.start();
    for (let i = 0; i < 900; i++) {
      const s = g.getState();
      if (s.phase === 'won' || s.phase === 'lost') return s.phase;
      for (const p of s.pads) if (p.turretId === null && g.placeTurret(p.id, p.id % 3 === 2 ? 'mortar' : 'pulse').ok) break;
      for (const t of s.turrets) g.upgradeTurret(t.id);
      if (s.countdown > 0) g.callNextWave();
      g.advance(1);
    }
    return g.getState().phase;
  });
}

test('m01: stars and Cores once per star, across a reload and a replayed win; mission 2 opens', async ({ page }) => {
  const errs = await boot(page, 'mission=m01');
  const before = (await ledger(page))?.cores ?? 0;
  expect(await winM01(page)).toBe('won');
  await expect(page.getByTestId('mission-stars')).toBeVisible();
  const stars = (await page.evaluate(() => window.__game.getState().mission))!.stars;
  expect(stars).toBeGreaterThanOrEqual(1);
  const data = await page.evaluate(() => window.__game.campaign());
  expect(data.best.m01?.stars).toBe(stars);
  expect(data.paid.m01).toBe(stars);
  expect(await campaignCores(page)).toBe(stars * 10);
  expect((await ledger(page)).cores).toBeGreaterThanOrEqual(before + stars * 10);
  const ends = await page.evaluate(() => window.__game.telemetry().filter((e) => e.e === 'mission_end'));
  expect(ends).toEqual([{ e: 'mission_end', id: 'm01', stars, first: true }]);

  // reload: the result is kept; the same mission again pays no campaign Cores for stars already paid
  await page.reload();
  await waitReady(page);
  expect((await page.evaluate(() => window.__game.campaign())).best.m01?.stars).toBe(stars);
  expect(await winM01(page)).toBe('won');
  const again = (await page.evaluate(() => window.__game.getState().mission))!.stars;
  expect(await campaignCores(page)).toBe(Math.max(0, again - stars) * 10);
  expect((await page.evaluate(() => window.__game.campaign())).paid.m01).toBe(Math.max(stars, again));

  // MENU from the result opens the campaign screen on that mission; mission 2 is open, mission 3 is not
  await page.getByTestId('over-menu-button').click();
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  await expect(page.getByTestId('mission-node-m02')).toBeEnabled();
  await expect(page.getByTestId('mission-node-m03')).toBeDisabled();
  // no medal and no map best from a mission
  const doc = (await page.evaluate(() => window.__game.profile())) as Doc;
  expect(Object.keys((doc.slices.medals?.d as { cells: object } | undefined)?.cells ?? {})).toEqual([]);
  expect(Object.keys((doc.slices.bests?.d as object | undefined) ?? {}).filter((k) => !k.startsWith('mission:'))).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('m09 finished: three maps and VERDANT granted exactly once, 50 Cores, kept after a reload', async ({ page }) => {
  const errs = await boot(page, 'mission=m09');
  const one = { stars: 1 as const, mask: 0 };
  await page.evaluate((b) => window.__game.campaign({ best: { m01: b, m02: b, m03: b, m04: b, m05: b, m06: b, m07: b, m08: b }, paid: { m01: 1, m02: 1, m03: 1, m04: 1, m05: 1, m06: 1, m07: 1, m08: 1 } }), one);
  expect((await ledger(page))?.unlocked ?? []).not.toContain('mirror');

  // the fortress alone: forge and fortify, cannon and Orbital at the gate. A few firing cadences, RETRY between them,
  // so a later retune of mission 9 (package D) does not make this a one-seed coin toss.
  let won = false;
  for (const every of [15, 30, 60, 10, 20]) {
    const phase = await page.evaluate((dt) => {
      const g = window.__game;
      g.pause(true);
      if (g.getState().phase === 'menu') g.start();
      for (let i = 0; i < 40_000; i++) {
        const s = g.getState();
        if (s.phase === 'won' || s.phase === 'lost') return s.phase;
        g.forge(); g.fortify('battery'); g.fortify('plating'); g.upgradeCannon();
        g.fireCannon(40, 0); g.castOrbital(36, 0); g.castOvercharge(); g.fireFlash();
        g.advance(dt / 60);
      }
      return g.getState().phase;
    }, every);
    if (phase === 'won') { won = true; break; }
    await page.getByTestId('retry-button').click();
  }
  expect(won).toBe(true);
  const stars = (await page.evaluate(() => window.__game.getState().mission))!.stars;
  const l = await ledger(page);
  for (const id of ['mirror', 'terraces', 'veinfall', 'verdant']) expect(l.unlocked.filter((x) => x === id)).toEqual([id]);
  expect(l.unlocked).not.toContain('solstice');
  expect(await campaignCores(page)).toBe(stars * 10 + 50);
  const tele = await page.evaluate(() => window.__game.telemetry().map((e) => e.e));
  expect(tele.filter((e) => e === 'campaign_complete')).toHaveLength(1);
  expect((await page.evaluate(() => window.__game.campaign())).done).toBe(true);
  await expect(page.getByTestId('next-button')).toBeVisible();

  await page.reload();
  await waitReady(page);
  const l2 = await ledger(page);
  for (const id of ['mirror', 'terraces', 'veinfall', 'verdant']) expect(l2.unlocked.filter((x) => x === id)).toEqual([id]);
  expect((await page.evaluate(() => window.__game.campaign())).done).toBe(true);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('a resumed mission stays a mission: CONTINUE names it, RETRY replays it', async ({ page }) => {
  const errs = await boot(page, 'mission=m02&resume=1');
  const snap = await page.evaluate(() => {
    const g = window.__game;
    g.pause(true);
    g.start();
    g.placeTurret(3, 'pulse');
    g.placeTurret(5, 'pulse');
    let s = g.getState();
    for (let i = 0; i < 60 * 600 && s.stats.wavesCleared < 1 && (s.phase === 'playing' || s.phase === 'countdown'); i++) s = g.advance(1 / 60);
    return s;
  });
  expect(snap.stats.wavesCleared).toBeGreaterThanOrEqual(1);
  await page.goto(bootUrl('resume=1')); // a plain boot: no mission layer
  await waitReady(page);
  await expect(page.getByTestId('continue-detail')).toContainText('CHAIN REACTION');
  await page.getByTestId('continue-run').click();
  expect((await page.evaluate(() => window.__game.getState().mission))?.id).toBe('m02');
  await page.evaluate(() => window.__game.pause(true)); // the pause screen carries RESTART
  await page.getByTestId('restart-button').click();
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.mission?.id).toBe('m02');
  expect(s.wave).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('a mission replay link verifies and shows its stars; BEAT IT plays the mission', async ({ page }) => {
  const s = createGame(missionConfig('m01'));
  const bot = createBot();
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  const stars = missionStars(s);
  expect(stars).toBeGreaterThanOrEqual(1);
  const hash = await encodeReplay({ simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) });
  expect(hash).not.toBeNull();
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${bootUrl('n=1')}#r=${hash}`);
  await waitReady(page);
  await expect(page.getByTestId('replay-panel')).toBeVisible();
  const strip = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  await expect(page.getByTestId('replay-status')).toHaveText(`VERIFIED · ${strip}`, { timeout: 30_000 });
  await page.getByTestId('replay-beat').click();
  const st = await page.evaluate(() => window.__game.getState());
  expect(st.mission?.id).toBe('m01');
  expect(st.phase).not.toBe('menu');
  expect(errs).toEqual([]);
});
