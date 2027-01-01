// P2-B select strip: pick a mode, START plays it, the choice is remembered across reloads and kept by RETRY,
// URL options override without being remembered, keyboard works, mutators reach the run, one click still starts.
import { expect, test, type Page } from '@playwright/test';
import { DIFFICULTIES, LENGTHS } from '../../src/sim/data/modes';
import { boot } from './helpers';

const state = (page: Page) => page.evaluate(() => window.__game.getState());
const checked = (page: Page, id: string) => expect(page.getByTestId(id)).toHaveAttribute('aria-checked', 'true');

test('Scorched + Siege: START plays it, reload remembers it, RETRY keeps it', async ({ page }) => {
  const errs = await boot(page, '?seed=4');
  // app default: Skirmish Veteran
  await checked(page, 'select-length-skirmish');
  await checked(page, 'select-difficulty-veteran');
  await checked(page, 'select-map-scar');
  expect((await state(page)).mods.finalWave).toBe(LENGTHS.skirmish.finalWave);

  await page.getByTestId('select-difficulty-scorched').click();
  await page.getByTestId('select-length-siege').click();
  await checked(page, 'select-difficulty-scorched');
  await page.getByTestId('start-button').click();
  let s = await state(page);
  expect(s.phase).toBe('countdown');
  expect(s.mods.finalWave).toBe(LENGTHS.siege.finalWave);
  expect(s.mods.startCore).toBe(DIFFICULTIES.scorched.startCore);
  expect(s.coreHp).toBe(DIFFICULTIES.scorched.startCore);
  expect(s.mods.enemyHpMult).toBe(DIFFICULTIES.scorched.enemyHpMult);

  // lose (no turrets), RETRY keeps the mode
  await page.evaluate(() => window.__game.advance(600));
  expect((await state(page)).phase).toBe('lost');
  await expect(page.getByTestId('retry-button')).toBeVisible();
  await page.getByTestId('retry-button').click();
  s = await state(page);
  expect(s.phase).toBe('countdown');
  expect(s.mods.startCore).toBe(DIFFICULTIES.scorched.startCore);
  expect(s.mods.finalWave).toBe(LENGTHS.siege.finalWave);

  // reload: remembered, and one click starts it
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true)).toBe(true);
  await checked(page, 'select-difficulty-scorched');
  await checked(page, 'select-length-siege');
  await page.getByTestId('start-button').click();
  s = await state(page);
  expect(s.phase).toBe('countdown');
  expect(s.coreHp).toBe(DIFFICULTIES.scorched.startCore);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('URL options override the remembered strip without being remembered', async ({ page }) => {
  await boot(page, '?seed=2');
  await page.getByTestId('select-difficulty-scorched').click();
  await page.goto('/?seed=2&diff=recruit&len=siege&mute&nofx&test');
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true)).toBe(true);
  await checked(page, 'select-difficulty-recruit');
  await checked(page, 'select-length-siege');
  expect((await state(page)).coreHp).toBe(DIFFICULTIES.recruit.startCore);
  await page.goto('/?seed=2&mute&nofx&test');
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true)).toBe(true);
  await checked(page, 'select-difficulty-scorched');
  await checked(page, 'select-length-skirmish');
});

test('keyboard: arrows move within a row, Enter starts', async ({ page }) => {
  await boot(page, '?seed=3');
  await page.getByTestId('select-difficulty-veteran').focus();
  await page.keyboard.press('ArrowRight');
  await checked(page, 'select-difficulty-scorched');
  await expect(page.getByTestId('select-difficulty-scorched')).toBeFocused();
  await page.keyboard.press('ArrowRight'); // wraps
  await checked(page, 'select-difficulty-recruit');
  await page.keyboard.press('Enter');
  const s = await state(page);
  expect(s.phase).toBe('countdown');
  expect(s.coreHp).toBe(DIFFICULTIES.recruit.startCore);
});

test('mutators: disclosure, toggle, summary, medal marks', async ({ page }) => {
  // swarm is a free mutator; budget etc. must be bought in the Arsenal (P2-C) and stay hidden until then
  const errs = await boot(page, '?seed=5');
  await expect(page.getByTestId('mutator-budget')).toBeHidden();
  await expect(page.getByTestId('mutator-swarm')).toBeHidden();
  await page.getByTestId('select-mutators').click();
  await expect(page.getByTestId('select-mutators')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('mutator-budget')).toBeHidden(); // locked until bought
  await page.getByTestId('mutator-swarm').click();
  await expect(page.getByTestId('mutator-swarm')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mutator-swarm')).toBeHidden();
  await expect(page.getByTestId('select-mutators')).toContainText('1');
  expect((await state(page)).mods.enemyCountMult).toBe(2);
  // a medal badge exists for every difficulty of the chosen map + length (none earned yet)
  for (const d of ['recruit', 'veteran', 'scorched']) {
    await expect(page.getByTestId(`medal-scar-skirmish-${d}`)).toHaveAttribute('data-medal', 'none');
  }
  await page.getByTestId('start-button').click();
  expect((await state(page)).mods.enemyCountMult).toBe(2);
  expect(errs).toEqual([]);
});
