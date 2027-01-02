// CAMPAIGN P0 acceptance (docs/tech/CAMPAIGN.md §9.2): `?mission=m01&test` plays, ends and stores a star through the
// skeleton UI; the frozen data-testids exist; a mission replay link verifies. Packages A and B replace this smoke with
// campaign-flow.spec.ts / campaign-ui.spec.ts.
import { expect, test } from '@playwright/test';
import { boot, bootUrl, waitReady } from './helpers';
import { encodeReplay } from '../../src/app/replayCode';
import { botTick, createBot } from '../../src/sim/bot';
import { missionConfig } from '../../src/sim/mission';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf } from '../../src/sim/replay';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';

test('?mission=m01 plays to a win and stores stars; the skeleton UI shows chips, result and NEXT', async ({ page }) => {
  const errs = await boot(page, 'mission=m01');
  await expect(page.getByTestId('campaign-button')).toBeVisible();
  expect(await page.evaluate(() => window.__game.getState().mission?.id)).toBe('m01'); // the menu state is built from the layer
  expect(await page.evaluate(() => window.__game.start().ok)).toBe(true);
  const s0 = await page.evaluate(() => window.__game.getState());
  expect(s0.mission?.id).toBe('m01');
  expect(s0.mods.finalWave).toBe(5);
  await expect(page.getByTestId('goal-chip-0')).toBeVisible();
  await expect(page.getByTestId('goal-chip-1')).toBeVisible();
  expect(await page.evaluate(() => window.__game.placeTurret(0, 'arc'))).toEqual({ ok: false, reason: 'disabled' });

  // a scripted defence: pulses / mortars on the first pads as Solite allows, every wave called early
  const won = await page.evaluate(() => {
    const g = window.__game;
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
  expect(won).toBe('won');
  await expect(page.getByTestId('gameover')).toBeVisible();
  await expect(page.getByTestId('continue-button')).toBeHidden();
  await expect(page.getByTestId('mission-stars')).toBeVisible();
  await expect(page.getByTestId('next-button')).toBeVisible();
  const snap = await page.evaluate(() => window.__game.getState().mission);
  expect(snap!.stars).toBeGreaterThanOrEqual(1);
  const data = await page.evaluate(() => window.__game.campaign());
  expect(data.best.m01?.stars).toBe(snap!.stars);
  expect(data.paid.m01).toBe(snap!.stars);
  const tele = await page.evaluate(() => window.__game.telemetry().map((e) => e.e));
  expect(tele).toContain('mission_end');

  // NEXT starts mission 2 (open now)
  await page.getByTestId('next-button').click();
  expect(await page.evaluate(() => window.__game.getState().mission?.id)).toBe('m02');
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('campaign screen skeleton: frozen test ids, locks, START, BACK and Escape', async ({ page }) => {
  const errs = await boot(page, 'seed=3');
  await page.evaluate(() => window.__game.campaign({ best: { m01: { stars: 1, mask: 0 } } }));
  await page.getByTestId('campaign-button').click();
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  for (const id of ['m01', 'm02', 'm03', 'm04', 'm05', 's01', 'm06', 'm07', 'm08', 'm09']) await expect(page.getByTestId(`mission-node-${id}`)).toHaveCount(1);
  for (const id of ['mirror', 'terraces', 'veinfall']) await expect(page.getByTestId(`map-card-${id}`)).toHaveCount(1);
  await expect(page.getByTestId('mission-node-m03')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  await page.getByTestId('campaign-button').click();
  await page.getByTestId('campaign-back').click();
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  await page.getByTestId('campaign-button').click();
  await page.getByTestId('mission-node-m02').click();
  await page.getByTestId('mission-start').click();
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.mission?.id).toBe('m02');
  expect(s.phase).not.toBe('menu');
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('a mission replay link verifies', async ({ page }) => {
  const s = createGame(missionConfig('m01'));
  const bot = createBot();
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  const hash = await encodeReplay({ simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) });
  expect(hash).not.toBeNull();
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${bootUrl('n=1')}#r=${hash}`);
  await waitReady(page);
  await expect(page.getByTestId('replay-panel')).toBeVisible();
  await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
  expect(errs).toEqual([]);
});
