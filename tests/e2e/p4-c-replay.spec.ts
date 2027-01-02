// P4-C verified replays and Rivals. Runs in `chromium` and (at integration) `webkit`: the committed fixture was
// recorded on V8, so the webkit run is the cross-engine spot check (OVERVIEW §5 #14).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bootUrl, waitReady } from './helpers';
import { encodeReplay } from '../../src/app/replayCode';
import { dailyConfig, weeklyOperation } from '../../src/app/rotation';
import { OP_RULE_IDS } from '../../src/sim/data/operations';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf } from '../../src/sim/replay';
import { botTick, createBot } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import { missionConfig, missionStars } from '../../src/sim/mission';
import { step } from '../../src/sim/step';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/replay-scar.json', import.meta.url), 'utf8')) as {
  code: string; hash: string; score: number; tick: number; phase: string; wave: number;
};

/** `n` varies the query so consecutive goto() calls are real loads, not same-document hash changes. */
const replayUrl = (hash: string, n = 0) => `${bootUrl(`c=${fixture.code}&n=${n}`)}#r=${hash}`;

async function open(page: Page, url: string): Promise<string[]> {
  const errs: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(url);
  await waitReady(page);
  return errs;
}

const profile = (page: Page) => page.evaluate(() => JSON.stringify(window.__game.profile()));

test('fixture link verifies, lands in Rivals, WATCH plays to game over without touching the profile', async ({ page }) => {
  const errs = await open(page, replayUrl(fixture.hash));
  await expect(page.getByTestId('replay-panel')).toBeVisible();
  await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
  await expect(page.getByTestId('replay-note')).toHaveText('ADDED TO RIVALS');

  // Rivals board: one entry under The Scar; keyboard dismissible
  await page.getByTestId('rivals-open').click();
  await expect(page.getByTestId('rivals-panel')).toBeVisible();
  await expect(page.getByTestId('rivals-entry')).toHaveCount(1);
  await expect(page.getByTestId('rivals-group-map-scar')).toContainText('THE SCAR');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('rivals-panel')).toBeHidden();

  await page.waitForTimeout(700); // let the debounced profile save settle
  const before = await profile(page);
  await page.getByTestId('replay-watch').click();
  await expect(page.getByTestId('watch-bar')).toBeVisible();
  await expect(page.getByTestId('watch-bar')).toContainText('×4');
  const speed = await page.evaluate(() => window.__game.getState().speed);
  expect(speed).toBe(4);
  // player commands are refused while replaying
  expect(await page.evaluate(() => window.__game.placeTurret(0, 'pulse'))).toEqual({ ok: false, reason: 'phase' });
  await page.evaluate((t) => window.__game.advance(t / 60 + 30), fixture.tick);
  await expect(page.getByTestId('gameover')).toBeVisible();
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.phase).toBe(fixture.phase);
  expect(s.score).toBe(fixture.score);
  expect(s.tick).toBe(fixture.tick);
  // over screen during playback: RETRY only
  await expect(page.getByTestId('retry-button')).toBeVisible();
  await expect(page.getByTestId('continue-button')).toBeHidden();
  await expect(page.getByTestId('share-button')).toBeHidden();
  await page.waitForTimeout(700);
  expect(await profile(page)).toBe(before);
  const tele = await page.evaluate(() => window.__game.telemetry().map((e) => e.e));
  expect(tele).not.toContain('run_end');

  // EXIT leaves playback to the start screen, speed restored
  await page.getByTestId('watch-exit').click();
  await expect(page.getByTestId('watch-bar')).toBeHidden();
  await expect(page.getByTestId('start-button')).toBeVisible();
  expect(await page.evaluate(() => window.__game.getState().speed)).toBe(1);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('BEAT IT starts the replay seed as a challenge run', async ({ page }) => {
  await open(page, replayUrl(fixture.hash));
  await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
  await page.getByTestId('replay-beat').click();
  await expect.poll(() => page.evaluate(() => window.__game.getState().phase)).toBe('countdown');
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.seed).toBe(4242);
  expect(s.mods.finalWave).toBe(10); // skirmish
});

test('cross-engine: a V8-recorded Uncharted operation replay (generated map + rule) verifies here', async ({ page }) => {
  // recorded in Node (V8) by the greedy bot; in the webkit project this is the generated-map cross-engine check
  const cfg = weeklyOperation('2027-W05');
  expect(cfg.map).toBe('gen');
  const s = createGame(cfg);
  const bot = createBot();
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  const hash = await encodeReplay({ simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) });
  await page.clock.setFixedTime(new Date('2027-02-03T12:00:00Z')); // in 2027-W05
  const errs = await open(page, replayUrl(hash!, 5));
  await expect(page.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 60_000 });
  await expect(page.getByTestId('replay-panel')).toContainText('OPERATION 2027-W05 · UNCHARTED');
  expect(errs).toEqual([]);
});

test.describe('hostile links', () => {
  test('a replay labelled as a daily it is not: UNVERIFIED, no daily label, nothing stored', async ({ page }) => {
    const real = replayConfigOf(dailyConfig('2027-01-01'));
    const hash = await encodeReplay({ simVersion: SIM_VERSION, config: { ...real, difficulty: 'recruit', perks: ['veins'] }, log: [], claim: { tick: 0, score: 999_999, rngState: real.seed } });
    await open(page, replayUrl(hash!, 3));
    await expect(page.getByTestId('replay-status')).toHaveText('UNVERIFIED · NOT THAT DAY\u2019S DAILY');
    await expect(page.getByTestId('replay-panel')).not.toContainText('DAILY #');
    await expect(page.getByTestId('replay-panel')).toContainText('PERKS VEINS');
    const entries = await page.evaluate(() => ((window.__game.profile() as { slices: Record<string, { d: { entries: unknown[] } }> }).slices.rivals?.d.entries ?? []));
    expect(entries).toEqual([]);
  });

  test('a replay labelled as an operation it is not (other rule): UNVERIFIED, no operation label, nothing stored', async ({ page }) => {
    const real = replayConfigOf(weeklyOperation('2026-W53'));
    const rule = OP_RULE_IDS.find((r) => r !== real.rule)!;
    const hash = await encodeReplay({ simVersion: SIM_VERSION, config: { ...real, rule }, log: [], claim: { tick: 0, score: 999_999, rngState: real.seed } });
    await open(page, replayUrl(hash!, 4));
    await expect(page.getByTestId('replay-status')).toHaveText('UNVERIFIED · NOT THAT WEEK\u2019S OPERATION');
    await expect(page.getByTestId('replay-panel')).not.toContainText('OPERATION 2026');
    const entries = await page.evaluate(() => ((window.__game.profile() as { slices: Record<string, { d: { entries: unknown[] } }> }).slices.rivals?.d.entries ?? []));
    expect(entries).toEqual([]);
  });

  test('tampered claim → UNVERIFIED (never "fake"), nothing stored; garbage → unreadable; no errors', async ({ page }) => {
    // flip one character inside the compressed body: either unreadable or a mismatch, never verified
    const i = Math.floor(fixture.hash.length / 2);
    const flipped = fixture.hash.slice(0, i) + (fixture.hash[i] === 'A' ? 'B' : 'A') + fixture.hash.slice(i + 1);
    const errs = await open(page, replayUrl(flipped));
    await expect(page.getByTestId('replay-status')).toHaveText(/^UNVERIFIED/, { timeout: 30_000 });
    await expect(page.getByTestId('replay-panel')).not.toContainText(/fake/i);
    const rivals = () => page.evaluate(() => ((window.__game.profile() as { slices: Record<string, { d: { entries: unknown[] } }> }).slices.rivals?.d.entries ?? []));
    expect(await rivals()).toEqual([]);

    await page.goto(replayUrl(`D${'_'.repeat(300)}<img src=x onerror=alert(1)>`, 1));
    await waitReady(page);
    await expect(page.getByTestId('replay-panel')).toHaveCount(0); // not the #r= shape: ignored
    await page.goto(replayUrl('Dnotacompressedstream', 2));
    await waitReady(page);
    await expect(page.getByTestId('replay-status')).toHaveText('UNVERIFIED · UNREADABLE LINK');
    await expect(page.getByTestId('replay-watch')).toBeDisabled();
    expect(await rivals()).toEqual([]);
    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
    expect(errs).toEqual([]);
  });
});

test.describe('live recording', () => {
  // clipboard permissions exist only in Chromium (WebKit rejects the names at context creation, before test.skip)
  test.use({ permissions: async ({ browserName }, use) => use(browserName === 'chromium' ? ['clipboard-read', 'clipboard-write'] : []) });

  test('a played run shares a #r= link that verifies in a fresh context', async ({ page, browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions: chromium only');
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await open(page, bootUrl('seed=77'));
    await page.evaluate(() => {
      const g = window.__game;
      g.start();
      g.placeTurret(0, 'pulse');
      g.placeTurret(3, 'mortar');
      for (let i = 0; i < 40; i++) {
        g.advance(2.1);
        g.fireCannon(20.37 - i * 0.61, -3.11 + i * 0.29);
        if (i === 12) g.castOrbital(12.4, 1.7);
      }
      g.advance(900);
    });
    await expect(page.getByTestId('gameover')).toBeVisible();
    const live = await page.evaluate(() => window.__game.getState());
    await expect.poll(async () => {
      await page.getByTestId('share-button').click();
      return page.evaluate(() => navigator.clipboard.readText());
    }).toContain('#r=');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    const link = new URL(text.split('\n').at(-1)!);
    expect(link.toString().length).toBeLessThanOrEqual(2000);

    const origin = new URL(page.url()).origin;
    await page.close(); // one SwiftShader renderer at a time
    const ctx = await browser.newContext({ baseURL: origin });
    const fresh = await ctx.newPage();
    const errs = await open(fresh, `${bootUrl(link.search)}${link.hash}`);
    await expect(fresh.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
    await fresh.getByTestId('replay-watch').click();
    await fresh.evaluate((t) => window.__game.advance(t / 60 + 30), live.tick);
    const s = await fresh.evaluate(() => window.__game.getState());
    expect(s.score).toBe(live.score);
    expect(s.tick).toBe(live.tick);
    // RETRY after a watch leaves playback and plays the challenge (the link's seed)
    await fresh.getByTestId('retry-button').click();
    await expect(fresh.getByTestId('watch-bar')).toBeHidden();
    await expect.poll(() => fresh.evaluate(() => window.__game.getState().phase)).toBe('countdown');
    expect((await fresh.evaluate(() => window.__game.getState())).seed).toBe(77);
    expect(errs).toEqual([]);
    await ctx.close();
  });

  test('an operation run shares a bare page link with #r= that verifies as that week\'s operation', async ({ page, browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions: chromium only');
    await page.clock.setFixedTime(new Date('2027-01-06T12:00:00Z')); // 2027-W01
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await open(page, bootUrl('n=op'));
    await expect(page.getByTestId('op-start')).toHaveAttribute('data-week', '2027-W01');
    await page.getByTestId('op-start').click();
    await page.evaluate(() => {
      const g = window.__game;
      g.placeTurret(0, 'pulse');
      g.placeTurret(3, 'mortar');
      for (let i = 0; i < 30; i++) { g.advance(2.1); g.fireCannon(18.3 - i * 0.5, -2.2 + i * 0.3); }
      g.advance(900);
    });
    await expect(page.getByTestId('gameover')).toBeVisible();
    const live = await page.evaluate(() => window.__game.getState());
    await expect.poll(async () => {
      await page.getByTestId('share-button').click();
      return page.evaluate(() => navigator.clipboard.readText());
    }).toContain('#r=');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('OPERATION 2027-W01');
    const link = new URL(text.split('\n').at(-1)!);
    expect(link.search).toBe(''); // never a ?c= code: run code v1 drops the rule

    const origin = new URL(page.url()).origin;
    await page.close();
    const ctx = await browser.newContext({ baseURL: origin });
    const fresh = await ctx.newPage();
    await fresh.clock.setFixedTime(new Date('2027-01-06T12:00:00Z'));
    const errs = await open(fresh, `${bootUrl('n=op2')}${link.hash}`);
    await expect(fresh.getByTestId('replay-status')).toHaveText(/^VERIFIED/, { timeout: 30_000 });
    await expect(fresh.getByTestId('replay-panel')).toContainText('OPERATION 2027-W01');
    await fresh.getByTestId('rivals-open').click();
    await expect(fresh.getByTestId('rivals-group-op-1')).toContainText('OPERATION 2027-W01');
    await fresh.keyboard.press('Escape');
    await fresh.getByTestId('replay-watch').click();
    await fresh.evaluate((t) => window.__game.advance(t / 60 + 30), live.tick);
    const s = await fresh.evaluate(() => window.__game.getState());
    expect(s.score).toBe(live.score);
    expect(s.tick).toBe(live.tick);
    expect(errs).toEqual([]);
    await ctx.close();
  });
});

// CAMPAIGN §9.8: a mission replay recorded on V8 (this Node process) verifies in the page's engine, so the webkit
// project checks it on JavaScriptCore. Mission 9: Fortress Works, a seeded fortress and the fortress-only rule.
test('a mission replay (m09, recorded on V8) verifies with its stars', async ({ page }) => {
  const s = createGame(missionConfig('m09'));
  const bot = createBot();
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  expect(s.phase).toBe('won');
  const stars = missionStars(s);
  const hash = await encodeReplay({ simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) });
  expect(hash).not.toBeNull();
  const errs = await open(page, `${bootUrl('n=9')}#r=${hash}`);
  await expect(page.getByTestId('replay-panel')).toBeVisible();
  await expect(page.getByTestId('replay-status')).toHaveText(`VERIFIED · ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`, { timeout: 60_000 });
  expect(errs).toEqual([]);
});
