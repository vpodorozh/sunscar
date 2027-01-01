// P3-B: Rail Driver + Mine Layer. Locked on the bar until bought in the Arsenal; once bought, build both from the
// 8-card bar (card click + pad click, and hotkeys 7 / 8 on a hovered pad), upgrade into both branches, and let them
// fight a few waves (rail shots, mine seeding + detonations) without console errors.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const grant = (page: Page, n: number) => page.evaluate((k) => (window.__game as unknown as { grantCores(n: number): boolean }).grantCores(k), n);
const padPos = (page: Page, id: number) => page.evaluate((i) => window.__game.padScreenPos(i), id);

async function unlockBoth(page: Page): Promise<void> {
  expect(await grant(page, 500)).toBe(true);
  await page.getByTestId('arsenal-open').click();
  await expect(page.getByTestId('arsenal-panel')).toBeVisible();
  await page.getByTestId('unlock-rail').click();
  await page.getByTestId('unlock-mine').click();
  await page.getByTestId('arsenal-close').click();
  await expect(page.getByTestId('arsenal-panel')).toBeHidden();
}

test('locked until bought; then built from the bar by card and by hotkeys 7 / 8', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const errs = await boot(page, 'seed=1&money=2000');
  await expect(page.getByTestId('build-rail')).toBeHidden();
  await expect(page.getByTestId('build-mine')).toBeHidden();
  await expect(page.getByTestId('build-bar')).not.toHaveClass(/many/);
  await unlockBoth(page);
  await expect(page.getByTestId('build-rail')).toBeVisible();
  await expect(page.getByTestId('build-mine')).toBeVisible();
  await expect(page.getByTestId('build-bar')).toHaveClass(/many/);
  await page.getByTestId('start-button').click();

  // card + pad click
  await page.getByTestId('build-rail').click();
  let p = await padPos(page, 17);
  await page.mouse.click(p.x, p.y);
  // hotkeys on a hovered pad
  p = await padPos(page, 14);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('8');
  p = await padPos(page, 7);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('7');

  const s = await page.evaluate(() => window.__game.getState());
  const byPad = Object.fromEntries(s.turrets.map((t) => [t.padId, t.type]));
  expect(byPad).toEqual({ 17: 'rail', 14: 'mine', 7: 'rail' });
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('both branches fight through waves: mines alone kill, then rails join; no errors', async ({ page }) => {
  const errs = await boot(page, 'seed=2&money=20000&god&allturrets');
  await page.evaluate(() => window.__game.start());
  // mine layers only: every kill in this phase is a mine detonation (no manual cannon / orbital)
  for (const pad of [14, 21, 20]) expect(await page.evaluate((pd) => window.__game.placeTurret(pd, 'mine'), pad)).toEqual({ ok: true });
  let s = await page.evaluate(() => window.__game.advance(40));
  expect(s.stats.kills).toBeGreaterThan(0);
  for (const pad of [17, 7, 13]) expect(await page.evaluate((pd) => window.__game.placeTurret(pd, 'rail'), pad)).toEqual({ ok: true });
  // upgrade everything to level 3, then split the branches
  await page.evaluate(() => {
    const g = window.__game;
    for (const t of g.getState().turrets) { g.upgradeTurret(t.id); g.upgradeTurret(t.id); }
    g.getState().turrets.forEach((t, i) => g.chooseBranch(t.id, i % 2 ? 'A' : 'B'));
  });
  s = await page.evaluate(() => window.__game.getState());
  expect(s.turrets).toHaveLength(6);
  expect(s.turrets.every((t) => t.level === 4)).toBe(true);
  const before = s.stats.kills;
  await page.evaluate(() => window.__game.callNextWave());
  s = await page.evaluate(() => window.__game.advance(45));
  expect(s.stats.kills).toBeGreaterThan(before);
  // render real frames with the fx on screen
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('p3-b-turrets.png') });
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});
