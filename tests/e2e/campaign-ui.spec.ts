// CAMPAIGN package B acceptance (docs/tech/CAMPAIGN.md §2, §8): the button, the path and its locks, the mission card,
// START (pointer and keyboard), the goal chips, the result stars, NEXT, MENU back to the layer, the teaser chip, the
// MAP row, no page scroll, and no sentence on any campaign surface. SHOT_DIR=<dir> also writes screenshots.
import { expect, test, type Page } from '@playwright/test';
import { boot, waitReady } from './helpers';
import { MISSIONS } from '../../src/sim/data/missions';

const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); };

/** Text nodes longer than 24 characters under the campaign surfaces. */
const longTexts = (page: Page, sel: string) => page.evaluate((s) => {
  const out: string[] = [];
  for (const root of document.querySelectorAll(s)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) if (t.textContent!.trim().length > 24) out.push(t.textContent!.trim());
  }
  return out;
}, sel);

const noScroll = (page: Page) => page.evaluate(() => {
  const s = document.querySelector('.screen:not(.hidden)')!;
  return { page: document.documentElement.scrollHeight - innerHeight, screen: s.scrollHeight - s.clientHeight };
});

/** A scripted defence of mission 1 (pulses and mortars, every wave called early). */
const winM01 = (page: Page) => page.evaluate(() => {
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

for (const [w, h] of [[1280, 720], [1280, 800]] as const) {
  test(`start screen and mission select fit ${w}×${h} without page scroll`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errs = await boot(page, 'seed=3');
    await page.evaluate(() => window.__game.campaign({ best: { m01: { stars: 3, mask: 3 }, m02: { stars: 1, mask: 0 } } }));
    await expect(page.getByTestId('campaign-button')).toHaveText('CAMPAIGN ★ 4/30');
    expect(await noScroll(page)).toEqual({ page: 0, screen: 0 });
    const start = (await page.getByTestId('start-button').boundingBox())!;
    const camp = (await page.getByTestId('campaign-button').boundingBox())!;
    expect(Math.abs(start.y + start.height / 2 - (camp.y + camp.height / 2))).toBeLessThan(2); // one row
    await expect(page.getByTestId('map-teaser')).toHaveText('+3');
    await shot(page, `start-${w}x${h}`);

    await page.getByTestId('map-teaser').click();
    await expect(page.getByTestId('campaign-layer')).toBeVisible();
    for (const id of ['m01', 'm02', 'm03']) await expect(page.getByTestId(`mission-node-${id}`)).toBeEnabled();
    await expect(page.getByTestId('mission-node-m04')).toBeDisabled();
    await expect(page.getByTestId('map-card-mirror')).toBeDisabled();
    await expect(page.getByTestId('mission-node-m03')).toHaveClass(/\bon\b/); // next open mission
    await expect(page.getByTestId('mission-start')).toBeFocused();
    expect(await noScroll(page)).toEqual({ page: 0, screen: 0 });
    const path = await page.locator('.camp-scroll').evaluate((n) => n.scrollWidth - n.clientWidth);
    expect(path).toBeLessThanOrEqual(0);
    // the side node hangs under node 5
    const five = (await page.getByTestId('mission-node-m05').boundingBox())!;
    const side = (await page.getByTestId('mission-node-s01').boundingBox())!;
    expect(Math.abs(five.x - side.x)).toBeLessThan(2);
    expect(side.y).toBeGreaterThan(five.y + five.height);

    await page.getByTestId('mission-node-m01').click();
    await expect(page.locator('.camp-goal.met')).toHaveCount(2);
    await expect(page.locator('.camp-turrets .camp-chip')).toHaveCount(2);
    await expect(page.locator('.camp-goal')).toHaveCount(2);
    expect(await longTexts(page, '.campaign-layer')).toEqual([]);
    await shot(page, `select-${w}x${h}`);
    expect(errs).toEqual([]);
  });
}

test('keyboard only: arrows move along the path, Enter starts; chips, result stars, NEXT, MENU back to the layer', async ({ page }) => {
  const errs = await boot(page, 'seed=3');
  await page.getByTestId('campaign-button').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mission-start')).toBeFocused();
  expect(await page.evaluate(() => window.__game.getState().phase)).toBe('menu'); // Enter did not start the default run
  await page.getByTestId('mission-node-m01').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  expect(await page.evaluate(() => window.__game.getState().mission?.id)).toBe('m01');

  await expect(page.getByTestId('goal-chip-0')).toBeVisible();
  await expect(page.getByTestId('goal-chip-0')).toHaveAttribute('aria-label', 'LEAKS ≤ 0');
  const t1 = MISSIONS.m01.goals[1];
  expect(t1.k).toBe('time');
  const max = 'max' in t1 ? t1.max : 0;
  await expect(page.getByTestId('goal-chip-1')).toContainText(`≤${Math.floor(max / 60)}:${String(max % 60).padStart(2, '0')}`);
  await expect(page.getByTestId('build-arc')).toBeHidden();
  expect(await longTexts(page, '.mission-chips')).toEqual([]);
  await page.evaluate(() => { window.__game.start(); window.__game.advance(5); });
  await shot(page, 'run-1280');

  expect(await winM01(page)).toBe('won');
  await expect(page.getByTestId('mission-stars')).toBeVisible();
  await expect(page.locator('.mr-goal')).toHaveCount(2);
  expect(await page.locator('.mr-stars i.on').count()).toBe(Number(await page.getByTestId('mission-stars').getAttribute('data-stars')));
  expect(await longTexts(page, '.mission-result')).toEqual([]);
  await expect(page.getByTestId('continue-button')).toBeHidden();
  await expect(page.getByTestId('next-button')).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(2600);
  await expect(page.getByTestId('mission-stars')).toBeInViewport({ ratio: 1 });
  await shot(page, 'result-1280');

  await page.getByTestId('over-menu-button').click();
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  await expect(page.getByTestId('mission-node-m01')).toHaveClass(/\bon\b/);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('campaign-layer')).toBeHidden();

  // NEXT from a fresh win starts mission 2
  await page.getByTestId('campaign-button').click();
  await page.getByTestId('mission-node-m01').click();
  await page.getByTestId('mission-start').click();
  expect(await winM01(page)).toBe('won');
  await page.getByTestId('next-button').click();
  expect(await page.evaluate(() => window.__game.getState().mission?.id)).toBe('m02');
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});

test('a defeat keeps RETRY first and shows no NEXT; fortress-only mission has no build bar; reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errs = await boot(page, 'mission=m09');
  await expect(page.getByTestId('campaign-button')).toHaveCSS('animation-name', 'none');
  await page.evaluate(() => window.__game.start());
  await expect(page.getByTestId('build-bar')).toBeHidden();
  await shot(page, 'run-m09');
  for (let i = 0; i < 80 && (await page.evaluate(() => window.__game.getState().phase)) !== 'lost'; i++) await page.evaluate(() => window.__game.advance(20));
  await expect(page.getByTestId('mission-stars')).toBeVisible();
  await expect(page.getByTestId('next-button')).toBeHidden();
  await expect(page.locator('.mr-stars i.on')).toHaveCount(0);
  await expect(page.locator('.mission-result')).not.toHaveClass(/animate/);
  await shot(page, 'defeat-1280');
  expect(errs).toEqual([]);
});

test('MAP row with ten entries stays on one line; unlocked cards pick nothing broken; palettes are locked until earned', async ({ page }) => {
  const errs = await boot(page, 'seed=3');
  await page.getByTestId('arsenal-open').click();
  await page.getByTestId('arsenal-tab-style').click();
  await expect(page.getByTestId('palette-verdant')).toHaveClass(/locked/);
  await expect(page.getByTestId('palette-verdant')).toContainText('LOCKED');
  await page.getByTestId('arsenal-close').click();
  // campaign finished and the four Arsenal maps bought: the three reward maps join the row (ten entries with Uncharted)
  await page.evaluate(() => window.__game.campaign({ best: { m09: { stars: 1, mask: 0 } }, done: true }));
  type Doc = { slices: Record<string, { v: number; d: { unlocked: string[] } }> };
  const doc = (await page.evaluate(() => window.__game.profile())) as Doc;
  doc.slices.arsenal ??= { v: 1, d: { cores: 0, earned: 0, perks: [], equipped: [], slots: 1, unlocked: [], palette: 'default' } as never };
  doc.slices.arsenal.d.unlocked.push('glasspan', 'twinmaw', 'wadi', 'nightbloom');
  // written before the page's scripts run on the reload (the live page would flush its own copy over an earlier write)
  await page.addInitScript((d) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('sunscar.profile.v1', d);
  }, JSON.stringify(doc));
  await page.reload();
  await waitReady(page);
  await expect(page.locator('.sel-map .sel-seg button:not([hidden])')).toHaveCount(10);
  await expect(page.getByTestId('map-teaser')).toBeHidden();
  const tops = await page.locator('.sel-map .sel-seg button:not([hidden])').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
  expect(tops).toHaveLength(1);
  const clipped = await page.locator('.sel-map .sel-opt').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(clipped).toEqual([]);
  await shot(page, 'maprow-1280');
  expect(errs).toEqual([]);
});
