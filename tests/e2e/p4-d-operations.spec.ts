// P4-D: weekly Operation card. The date is forced with a fixed clock (timers keep running).
import { expect, test } from '@playwright/test';
import { weeklyOperation } from '../../src/app/rotation';
import { buildMods } from '../../src/sim/mods';
import { boot } from './helpers';

test('weekly card starts the pinned operation; past weeks and Scorched are selectable', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-06T12:00:00Z'));
  const errs = await boot(page);
  const card = page.getByTestId('op-start');
  await expect(card).toHaveAttribute('data-week', '2027-W01');
  await expect(page.getByTestId('op-next')).toBeDisabled();
  await page.getByTestId('op-prev').click();
  await expect(card).toHaveAttribute('data-week', '2026-W53');
  await expect(page.getByTestId('op-prev')).toBeDisabled();
  await page.getByTestId('op-next').click();
  await page.getByTestId('op-difficulty').click();
  await expect(page.getByTestId('op-difficulty')).toHaveText('SCORCHED');
  await expect(page.getByTestId('op-badge')).toHaveText('SCORCHED JAN 0/4');

  await card.click();
  const s = await page.evaluate(() => {
    const g = window.__game.getState();
    return { seed: g.seed, mods: g.mods, phase: g.phase };
  });
  const expected = weeklyOperation('2027-W01');
  expect(s.phase).not.toBe('menu');
  expect(s.seed).toBe(expected.seed);
  expect(s.mods).toEqual(buildMods({ ...expected, difficulty: 'scorched' }));
  expect(errs).toEqual([]);
});
