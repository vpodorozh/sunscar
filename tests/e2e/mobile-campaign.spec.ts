// CAMPAIGN package B on the phone projects (portrait and landscape): touch only, CAMPAIGN → node → START → chips,
// nothing off screen, the portrait path runs top to bottom with the card as a bottom sheet. SHOT_DIR writes shots.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const shot = async (page: Page, name: string) => {
  const v = page.viewportSize()!;
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}-${v.width}x${v.height}.png` });
};

test('touch: campaign screen fits, a tap selects, START plays, goal chips stay on screen', async ({ page }) => {
  const errs = await boot(page, 'seed=1');
  await page.evaluate(() => window.__game.campaign({ best: { m01: { stars: 2, mask: 1 }, m02: { stars: 1, mask: 0 } } }));
  await expect(page.getByTestId('campaign-button')).toBeInViewport({ ratio: 1 });
  await shot(page, 'start');
  await page.getByTestId('campaign-button').tap();
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  const view = page.viewportSize()!;
  for (const id of ['campaign-back', 'mission-start']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
  await shot(page, 'select');
  const one = (await page.getByTestId('mission-node-m01').boundingBox())!;
  const two = (await page.getByTestId('mission-node-m02').boundingBox())!;
  if (view.height > view.width) {
    expect(two.y).toBeGreaterThan(one.y + one.height);
    const card = (await page.locator('.camp-card').boundingBox())!;
    expect(card.y + card.height).toBeGreaterThan(view.height - 60);
  } else expect(two.x).toBeGreaterThan(one.x + one.width);
  const overflow = await page.evaluate(() => {
    const s = document.querySelector('.campaign-layer')!;
    const info = document.querySelector('.camp-info')!;
    return [s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight, info.scrollHeight - info.clientHeight];
  });
  expect(overflow).toEqual([0, 0, 0]);

  await page.getByTestId('mission-node-m01').tap();
  await expect(page.getByTestId('campaign-layer')).toBeVisible(); // a tap only selects
  await page.getByTestId('mission-node-m01').tap();
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  await page.getByTestId('mission-start').tap();
  await expect(page.getByTestId('campaign-layer')).toBeHidden();
  await page.evaluate(() => { window.__game.start(); window.__game.advance(6); });
  for (const i of [0, 1]) await expect(page.getByTestId(`goal-chip-${i}`)).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(700);
  await shot(page, 'run');
  for (let i = 0; i < 80 && !['lost', 'won'].includes(await page.evaluate(() => window.__game.getState().phase)); i++) await page.evaluate(() => window.__game.advance(20));
  await expect(page.getByTestId('mission-stars')).toBeVisible();
  await page.waitForTimeout(2400);
  await shot(page, 'result');
  await page.getByTestId('over-menu-button').tap();
  await expect(page.getByTestId('campaign-layer')).toBeVisible();
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
  expect(errs).toEqual([]);
});
