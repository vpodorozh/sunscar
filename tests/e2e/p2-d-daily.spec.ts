// P2-D: Daily Strike and Share. The day is forced with ?daily; the pinned seed comes from tests/unit/rotation.test.ts.
import { expect, test, type Page } from '@playwright/test';
import { dailyConfig } from '../../src/app/rotation';
import { boot, waitReady } from './helpers';

const DAY = '2027-01-01';
const state = (page: Page) => page.evaluate(() => {
  const s = window.__game.getState();
  return { seed: s.seed, mods: s.mods, phase: s.phase };
});
const slice = (page: Page, key: string) => page.evaluate((k) => {
  return (window.__game.profile() as { slices: Record<string, { d: any }> }).slices[k]?.d;
}, key);
const finish = (page: Page) => page.evaluate(() => window.__game.advance(900).phase);

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('daily run, practice retry, share and challenge link', async ({ page, browser }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  const errs = await boot(page, `?daily=${DAY}`);
  await expect(page.getByTestId('daily-streak')).toHaveText('STREAK 0');
  await expect(page.getByTestId('daily-calendar').locator('i')).toHaveCount(14);
  await page.getByTestId('daily-start').click();

  const first = await state(page);
  expect(first.seed).toBe(dailyConfig(DAY).seed);
  expect(await finish(page)).toBe('lost');
  await expect(page.getByTestId('retry-button')).toBeVisible();
  const daily = await slice(page, 'daily');
  expect(daily.streak).toBe(1);
  expect(daily.history[DAY].scored).toBe(true);
  expect((await slice(page, 'arsenal')).cores).toBeGreaterThanOrEqual(22);

  await page.getByTestId('share-button').click();
  await expect(page.getByTestId('share-button')).toHaveText('COPIED');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('SUNSCAR · DAILY #1\n');
  expect(text.replace(/\u202F/g, '')).toContain(`${daily.history[DAY].score} · `);
  expect(text).toContain('streak 1');
  const url = new URL(text.split('\n').pop()!);
  expect(url.searchParams.get('c')).toBeTruthy();

  // the second attempt of the day is practice: same run, nothing recorded or paid
  const cores = (await slice(page, 'arsenal')).cores;
  await page.getByTestId('retry-button').click();
  expect((await state(page)).seed).toBe(first.seed);
  await finish(page);
  expect((await slice(page, 'daily')).history[DAY]).toEqual(daily.history[DAY]);
  expect((await slice(page, 'arsenal')).cores).toBe(cores);
  await page.getByTestId('share-button').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('PRACTICE');
  expect(errs).toEqual([]);

  // a fresh browser opening the link gets the same run in one click
  const origin = new URL(page.url()).origin;
  await page.close(); // one SwiftShader renderer at a time
  const ctx = await browser.newContext({ baseURL: origin });
  const friend = await ctx.newPage();
  await friend.goto(`/${url.search}&mute&nofx&test`);
  await waitReady(friend);
  await expect(friend.getByTestId('challenge-chip')).toContainText('BEAT');
  await friend.getByTestId('start-button').click();
  const theirs = await state(friend);
  expect(theirs.seed).toBe(first.seed);
  expect(theirs.mods).toEqual(first.mods);
  await ctx.close();
});

test('without Web Share or clipboard the text is shown; a bad code is ignored', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  const errs = await boot(page, '?c=garbage&seed=1');
  await expect(page.getByTestId('challenge-chip')).toHaveCount(0);
  await page.getByTestId('start-button').click();
  await finish(page);
  await page.getByTestId('share-button').click();
  await expect(page.getByTestId('share-text')).toHaveValue(/SUNSCAR · SKIRMISH · VETERAN[\s\S]*\?c=/);
  expect(errs).toEqual([]);
});
