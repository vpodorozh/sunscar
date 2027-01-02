// P2-C: Arsenal (buy + equip a perk → the next run's mods), palettes, keyboard / touch dismissal, a feat toast and the
// over-screen Cores line after a scripted run.
import { devices, expect, test, type Page } from '@playwright/test';
import { START_CORE } from '../../src/sim/constants';
import { PERKS } from '../../src/sim/data/perks';
import { boot, waitReady } from './helpers';

type Doc = { slices: Record<string, { v: number; d: unknown }> };
type Ledger = { cores: number; perks: string[]; equipped: string[]; slots: number; unlocked: string[]; palette: string };
const ledger = async (page: Page) => ((await page.evaluate(() => window.__game.profile())) as Doc).slices.arsenal?.d as Ledger;
const grant = (page: Page, n: number) => page.evaluate((k) => (window.__game as unknown as { grantCores(n: number): boolean }).grantCores(k), n);

test('buy + equip a perk, START → the run carries it; reload keeps it', async ({ page }) => {
  const errs = await boot(page, 'seed=4');
  expect(await grant(page, 500)).toBe(true);
  await expect(page.getByTestId('arsenal-open-cores')).toHaveText('500');
  await page.getByTestId('arsenal-open').click();
  await expect(page.getByTestId('arsenal-panel')).toBeVisible();
  await expect(page.getByTestId('arsenal-cores')).toHaveText('500');

  await page.getByTestId('perk-veins').click();
  await expect(page.getByTestId('arsenal-cores')).toHaveText(String(500 - PERKS.veins.price));
  await expect(page.getByTestId('perk-veins')).toHaveClass(/\bon\b/);
  await expect(page.getByTestId('slot-1')).toContainText(PERKS.veins.name);
  // a second perk with one slot: bought, not equipped
  await page.getByTestId('perk-walls').click();
  expect((await ledger(page)).equipped).toEqual(['veins']);
  // buy slot 2 and equip walls
  await page.getByTestId('arsenal-slot-buy').click();
  await page.getByTestId('perk-walls').click();
  expect((await ledger(page)).equipped).toEqual(['veins', 'walls']);

  await page.getByTestId('arsenal-close').click();
  await expect(page.getByTestId('arsenal-panel')).toBeHidden();
  await page.getByTestId('start-button').click();
  const s = await page.evaluate(() => window.__game.getState());
  expect(s.mods.startMoneyMult).toBeCloseTo(PERKS.veins.value, 10);
  expect(s.mods.startCore).toBe(START_CORE + PERKS.walls.value);
  expect(s.coreHp).toBe(s.mods.startCore);

  await page.reload();
  await waitReady(page);
  await page.getByTestId('start-button').click();
  const s2 = await page.evaluate(() => window.__game.getState());
  expect(s2.mods.startMoneyMult).toBeCloseTo(PERKS.veins.value, 10);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('keyboard: Esc closes, Space does not start the run while open, tabs switch with arrows', async ({ page }) => {
  await boot(page, 'seed=4');
  await page.getByTestId('arsenal-open').click();
  await expect(page.getByTestId('arsenal-tab-perks')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('arsenal-tab-feats')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('feat-firstrun')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('arsenal-medal-scar-siege-veteran')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('palette-default')).toHaveClass(/\bon\b/);
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('menu');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('arsenal-panel')).toBeHidden();
  await expect(page.getByTestId('arsenal-open')).toBeFocused();
});

test('palettes: locked until bought, bought = worn', async ({ page }) => {
  await boot(page, 'seed=4');
  await page.getByTestId('arsenal-open').click();
  await page.getByTestId('arsenal-tab-style').click();
  await page.getByTestId('palette-cobalt').click(); // no Cores: refused
  expect((await ledger(page)).palette).toBe('default');
  await grant(page, 100);
  await page.getByTestId('palette-cobalt').click();
  expect((await ledger(page)).palette).toBe('cobalt');
  await expect(page.getByTestId('palette-cobalt')).toHaveClass(/\bon\b/);
  await page.getByTestId('palette-default').click();
  expect((await ledger(page)).palette).toBe('default');
});

test('a scripted run ends with a feat toast and the Cores line; RETRY stays first', async ({ page }) => {
  const errs = await boot(page, 'seed=3');
  await page.getByTestId('start-button').click();
  const end = await page.evaluate(() => window.__game.advance(900));
  expect(end.phase).toBe('lost');
  await expect(page.getByTestId('toast')).toHaveCount(0); // held while the result screen is up
  await expect(page.getByTestId('rewards-cores')).toBeVisible();
  const d = (await page.evaluate(() => window.__game.profile())) as Doc;
  expect(Object.keys((d.slices.feats!.d as { unlocked: Record<string, number> }).unlocked)).toContain('firstrun');
  const l = d.slices.arsenal!.d as Ledger;
  expect(l.cores).toBeGreaterThan(0);
  await expect(page.getByTestId('rewards-cores-total')).toHaveText(String(l.cores));
  expect(await page.evaluate(() => window.__game.telemetry().some((e) => e.e === 'feat_unlocked'))).toBe(true);
  const firstFocusable = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="gameover"]')!;
    return [...root.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')].find((b) => b.offsetParent !== null)?.dataset.testid;
  });
  expect(firstFocusable).toBe('retry-button');
  // the Arsenal is not reachable from the over screen
  await expect(page.getByTestId('arsenal-open')).toBeHidden();
  // RETRY in one input clears the rewards line
  await page.getByTestId('retry-button').click();
  await expect(page.getByTestId('rewards-cores')).toBeHidden();
  await expect(page.getByTestId('toast')).toContainText('FIRST STAND');
  expect(errs).toEqual([]);
});

test.describe('phone', () => {
  const { defaultBrowserType: _d, ...pixel } = devices['Pixel 7'];
  test.use(pixel);
  test('arsenal fits the screen and dismisses by touch', async ({ page }) => {
    await boot(page, 'seed=4');
    await grant(page, 60);
    await page.getByTestId('arsenal-open').tap();
    const panel = page.getByTestId('arsenal-panel');
    await expect(panel).toBeVisible();
    const vw = page.viewportSize()!;
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw.width + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const tab = (await page.getByTestId('arsenal-tab-perks').boundingBox())!;
    expect(tab.height).toBeGreaterThanOrEqual(44);
    await page.getByTestId('perk-veins').tap();
    expect((await ledger(page)).equipped).toEqual(['veins']);
    await page.getByTestId('arsenal-close').tap();
    await expect(panel).toBeHidden();
  });
});
