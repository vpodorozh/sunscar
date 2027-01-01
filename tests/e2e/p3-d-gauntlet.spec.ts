// P3-D Gauntlet: the endless boon draft overlay. States are prepared in Node with the sim + greedy bot (Skirmish
// Recruit to victory, then endless until a draft opens), handed to the app as an autosave, and resumed with CONTINUE.
import { expect, test, type Page } from '@playwright/test';
import { botTick, createBot } from '../../src/sim/bot';
import { continueEndless } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { serialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState } from '../../src/sim/types';
/** features/gauntlet.ts DRAFT_SLOWMO (not imported: that module pulls in CSS). */
const DRAFT_SLOWMO = 0.2;
import { boot } from './helpers';

const RUN_KEY = 'scar:skirmish:recruit';

/** Endless states with the Gauntlet draft open, in wave order (the bot picks every draft before the last one). */
function draftStates(count: number): GameState[] {
  const s = createGame({ seed: 4, length: 'skirmish', difficulty: 'recruit' });
  const bot = createBot();
  const out: GameState[] = [];
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won'; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
  if (s.phase !== 'won' || !continueEndless(s).ok) throw new Error('bot did not win Skirmish Recruit');
  for (let i = 0; i < 60 * 3600 && out.length < count && (s.phase as string) === 'playing'; i++) {
    if (s.draft && !out.some((x) => x.draft!.wave === s.draft!.wave)) out.push(JSON.parse(serialize(s)).state as GameState);
    botTick(bot, s);
    step(s, FIXED_DT);
    s.events.length = 0;
  }
  if (out.length < count) throw new Error('not enough drafts');
  return out;
}

const STATES = draftStates(2);

async function resumeInto(page: Page, st: GameState): Promise<string[]> {
  const save = { v: 1, savedAt: 1, wave: st.wave, runKey: RUN_KEY, state: serialize(st) };
  await page.addInitScript((doc) => {
    if (localStorage.getItem('sunscar.profile.v1')) return; // seed the first load only
    localStorage.setItem('sunscar.profile.v1', doc);
  }, JSON.stringify({ v: 1, slices: { run: { v: 1, d: save } } }));
  const errs = await boot(page, 'resume=1');
  await page.getByTestId('continue-run').click();
  await page.evaluate(() => window.__game.pause(false));
  return errs;
}

const draftOf = (page: Page) => page.evaluate(() => window.__game.getState().draft);

test('draft opens on resume, runs in slow-mo without a pause screen, key 2 picks (not a build hotkey)', async ({ page }) => {
  const st = STATES[0]!;
  const errs = await resumeInto(page, st);
  const draft = page.getByTestId('draft');
  await expect(draft).toBeVisible();
  expect(await draftOf(page)).toEqual({ options: st.draft!.options, wave: st.draft!.wave });
  await expect(page.getByTestId('draft-card-1')).toBeVisible();
  await expect(page.getByTestId('draft-card-3')).toBeVisible();
  await expect(draft).toContainText(`WAVE ${st.draft!.wave}`);
  await expect(page.locator('.screen.pause')).toBeHidden();

  // slow-mo: the loop runs (not paused) at the draft scale, and the sim keeps advancing. Asserted on the loop state,
  // not on wall-clock progress: software rendering in CI can drop to a few frames per second.
  const loop = await page.evaluate(() => window.__game.loopInfo());
  expect(loop.paused).toBe(false);
  expect(loop.timeScale).toBeGreaterThan(0);
  expect(loop.timeScale).toBeLessThanOrEqual(DRAFT_SLOWMO + 1e-9);
  const t0 = await page.evaluate(() => window.__game.getState().time);
  await expect.poll(() => page.evaluate(() => window.__game.getState().time), { timeout: 20_000 }).toBeGreaterThan(t0);
  const s1 = await page.evaluate(() => window.__game.getState());
  expect(s1.paused).toBe(false);
  expect(s1.draft).not.toBeNull();
  await expect(page.locator('.screen.pause')).toBeHidden();

  const id = await page.getByTestId('draft-card-2').getAttribute('data-boon');
  const turrets = s1.turrets.length;
  await page.mouse.move(5, 5);
  await page.keyboard.press('2');
  await expect.poll(() => draftOf(page)).toBeNull();
  const after = await page.evaluate(() => window.__game.getState());
  expect(after.mods.boons[id!]).toBe(1);
  expect(after.turrets.length).toBe(turrets);
  await expect(draft).toBeHidden();
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('tap a card picks it; the fallen endless run saves the Gauntlet best', async ({ page }) => {
  const st = STATES[1]!;
  const errs = await resumeInto(page, st);
  const card = page.getByTestId('draft-card-1');
  await expect(card).toBeVisible();
  const id = await card.getAttribute('data-boon');
  const prior = st.mods.boons[id!] ?? 0;
  await card.click();
  await expect.poll(() => draftOf(page)).toBeNull();
  expect((await page.evaluate(() => window.__game.getState())).mods.boons[id!]).toBe(prior + 1);
  await expect(page.getByTestId('draft')).toBeHidden();

  // let the fortress fall: sell everything and run the sim
  const end = await page.evaluate(() => {
    const g = window.__game;
    g.pause(true);
    for (const t of g.getState().turrets) g.sellTurret(t.id);
    let snap = g.getState();
    for (let i = 0; i < 60 && snap.phase === 'playing'; i++) snap = g.advance(10);
    g.pause(false);
    return snap;
  });
  expect(end.phase).toBe('lost');
  await expect.poll(async () => {
    const doc = (await page.evaluate(() => window.__game.profile())) as { slices: Record<string, { v: number; d: Record<string, { wave: number; score: number }> }> };
    return doc.slices.bests?.d['gauntlet:scar'] ?? null;
  }).not.toBeNull();
  const doc = (await page.evaluate(() => window.__game.profile())) as { slices: Record<string, { v: number; d: Record<string, { wave: number; score: number }> }> };
  expect(doc.slices.bests!.v).toBe(2);
  expect(doc.slices.bests!.d['gauntlet:scar']!.wave).toBe(end.wave);
  expect(doc.slices.bests!.d['gauntlet:scar']!.score).toBe(end.score);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});
