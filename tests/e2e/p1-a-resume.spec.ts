// P1-A: autosave + CONTINUE after a reload, score card on the over screen, NEW BEST, retry clears the save.
import { devices, expect, test, type Page } from '@playwright/test';
import { boot, waitReady } from './helpers';

type Doc = { slices: Record<string, { v: number; d: unknown }> };
const slice = async (page: Page, key: string) => ((await page.evaluate(() => window.__game.profile())) as Doc).slices[key]?.d;

/** Pause the live loop, then step the sim one tick at a time until `wavesCleared >= n` (the autosave moment). */
async function playUntilCleared(page: Page, n: number) {
  return page.evaluate((target) => {
    const g = window.__game;
    g.pause(true);
    let snap = g.getState();
    for (let i = 0; i < 60 * 600 && snap.stats.wavesCleared < target && (snap.phase === 'playing' || snap.phase === 'countdown'); i++) snap = g.advance(1 / 60);
    return snap;
  }, n);
}

async function buildDefence(page: Page) {
  await page.getByTestId('start-button').click();
  await page.evaluate(() => {
    window.__game.placeTurret(17, 'pulse');
    window.__game.placeTurret(15, 'pulse');
  });
}

async function closeAndContinue(page: Page) {
  const errs = await boot(page, 'seed=5&resume=1');
  await expect(page.getByTestId('continue-run')).toBeHidden();
  await buildDefence(page);
  const pre = await playUntilCleared(page, 2);
  expect(pre.stats.wavesCleared).toBeGreaterThanOrEqual(2);
  expect(pre.phase).toBe('playing');
  const save = (await slice(page, 'run')) as { wave: number; state: string } | null;
  expect(save?.wave).toBe(pre.wave);

  await page.reload(); // pagehide flushes the debounced profile save
  await waitReady(page);
  const cont = page.getByTestId('continue-run');
  await expect(cont).toBeVisible();
  await expect(cont).toHaveText(`CONTINUE · WAVE ${pre.wave}`);
  await expect(page.getByTestId('start-button')).toBeVisible(); // START stays
  await cont.click();
  const post = await page.evaluate(() => window.__game.getState());
  expect(post.wave).toBe(pre.wave);
  expect(post.money).toBe(pre.money);
  expect(post.coreHp).toBe(pre.coreHp);
  expect(post.turrets.map((t) => t.padId).sort()).toEqual(pre.turrets.map((t) => t.padId).sort());
  expect(post.phase).toBe('playing');
  await expect(page.getByTestId('start-button')).toBeHidden();
  // the resumed run keeps going
  const later = await page.evaluate(() => { window.__game.pause(false); return window.__game.advance(30); });
  expect(later.time).toBeGreaterThan(post.time);
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
}

test('close the tab mid-run and continue (desktop)', async ({ page }) => {
  await closeAndContinue(page);
});

test.describe('phone', () => {
  const { defaultBrowserType: _d, ...pixel } = devices['Pixel 7'];
  test.use(pixel);
  test('close the tab mid-run and continue (Pixel 7)', async ({ page }) => {
    await closeAndContinue(page);
  });
});

test('no autosave under ?test without resume=1', async ({ page }) => {
  await boot(page, 'seed=5');
  await buildDefence(page);
  await playUntilCleared(page, 1);
  expect(await slice(page, 'run')).toBeNull();
});

test('defeat shows score + grade, NEW BEST on the first loss; retry clears the save', async ({ page }) => {
  const errs = await boot(page, 'seed=3&resume=1');
  await page.getByTestId('start-button').click();
  // undefended: waves leak through and clear → autosaves, then the fortress falls (run_end clears the save)
  const saved = await playUntilCleared(page, 1);
  expect(saved.phase).toBe('playing');
  expect(await slice(page, 'run')).not.toBeNull();
  const end = await page.evaluate(() => { window.__game.pause(false); return window.__game.advance(900); });
  expect(end.phase).toBe('lost');
  expect(await slice(page, 'run')).toBeNull();

  const over = page.getByTestId('gameover');
  await expect(over).toBeVisible();
  const card = page.getByTestId('score-card');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-score', String(end.score));
  await expect(page.getByTestId('score-value')).toHaveText(end.score.toLocaleString('en-US').replace(/,/g, '\u202F'));
  await expect(page.getByTestId('score-grade')).toContainText(/[SABCD]/);
  await expect(page.getByTestId('score-newbest')).toBeVisible();
  const bests = (await slice(page, 'bests')) as Record<string, { score: number }>;
  expect(bests['scar:skirmish:veteran']!.score).toBe(end.score); // app default run: Skirmish Veteran (P2-B)

  // RETRY stays the first focusable control on the over screen
  const firstFocusable = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="gameover"]')!;
    const btn = [...root.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')]
      .find((b) => b.offsetParent !== null);
    return btn?.dataset.testid;
  });
  expect(firstFocusable).toBe('retry-button');

  // the over screen fits the viewport
  const box = (await card.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);

  // retry → a fresh run; a save written in it is cleared by the next retry (pause-screen RESTART)
  await page.getByTestId('retry-button').click();
  await expect(card).toBeHidden();
  await playUntilCleared(page, 1);
  expect(await slice(page, 'run')).not.toBeNull();
  await page.getByTestId('restart-button').click();
  expect(await slice(page, 'run')).toBeNull();

  // the same run again (same seed) does not beat the best: the standing best shows instead of NEW BEST
  await page.evaluate(() => window.__game.advance(900));
  await expect(card).toBeVisible();
  await expect(page.getByTestId('score-newbest')).toHaveCount(0);
  await expect(page.getByTestId('score-best')).toContainText('BEST');
  expect(errs).toEqual([]);
  expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
});

test('over screen fits 640×360 with the score card', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await boot(page, 'seed=3');
  await page.getByTestId('start-button').click();
  await page.evaluate(() => { window.__game.advance(900); });
  await expect(page.getByTestId('score-card')).toBeVisible();
  const boxes = await page.evaluate(() => ['score-card', 'retry-button'].map((id) => {
    const r = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom };
  }));
  for (const b of boxes) {
    expect(b.top).toBeGreaterThanOrEqual(0);
    expect(b.bottom).toBeLessThanOrEqual(360);
  }
});
