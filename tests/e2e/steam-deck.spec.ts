// ST-C (STEAM.md §5, §8): at the Deck's 1280×800 and at 1280×720 the HUD does not clip or overlap and every visible
// text is at least 14 screen px (computed font size × CSS zoom). `@shots` writes docs/screenshots/steam/.
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const SIZES = [[1280, 800], [1280, 720]] as const;

/** Visible text nodes under 14 screen px, and screen rects of the HUD blocks. */
async function audit(page: Page) {
  return page.evaluate(() => {
    const zoomOf = (n: Element) => {
      let z = 1;
      for (let e: Element | null = n; e; e = e.parentElement) z *= Number(getComputedStyle(e).zoom) || 1;
      return z;
    };
    const shown = (n: Element) => n.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const small: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const n = t.parentElement!;
      if (!t.textContent!.trim() || !n.closest('#hud, #overlay') || !shown(n)) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const px = parseFloat(getComputedStyle(n).fontSize) * zoomOf(n);
      if (px < 14) small.push(`${n.tagName}.${n.className} "${t.textContent!.trim()}" ${px.toFixed(1)}`);
    }
    const rects: Record<string, [number, number, number, number]> = {};
    for (const sel of ['.tl', '.tc', '.tr', '.build', '.abil', '.tpanel']) {
      const n = document.querySelector(`#hud > ${sel}`);
      if (!n || !shown(n)) continue;
      const r = n.getBoundingClientRect();
      rects[sel] = [r.left, r.top, r.right, r.bottom];
    }
    return { small, rects };
  });
}

function overlaps(rects: Record<string, [number, number, number, number]>, w: number, h: number): string[] {
  const bad: string[] = [];
  const e = Object.entries(rects);
  for (const [i, [a, [l, t, r, b]]] of e.entries()) {
    if (l < -1 || t < -1 || r > w + 1 || b > h + 1) bad.push(`${a} off screen ${[l, t, r, b].map(Math.round)}`);
    for (const [c, [l2, t2, r2, b2]] of e.slice(i + 1)) {
      if (l < r2 - 1 && l2 < r - 1 && t < b2 - 1 && t2 < b - 1) bad.push(`${a} overlaps ${c}`);
    }
  }
  return bad;
}

async function check(page: Page, w: number, h: number, name: string): Promise<void> {
  await page.waitForTimeout(900); // HUD fade and panel pop-in (slow under SwiftShader)
  if (process.env.SHOTS) await page.screenshot({ path: `docs/screenshots/steam/${name}-${w}x${h}.png` });
  const a = await audit(page);
  expect.soft(a.small, `${name} ${w}×${h} small text`).toEqual([]);
  expect.soft(overlaps(a.rects, w, h), `${name} ${w}×${h} layout`).toEqual([]);
}

/** Every button of a screen can be scrolled fully into the viewport. */
async function reachable(page: Page, sel: string): Promise<void> {
  const b = page.locator(sel);
  await b.scrollIntoViewIfNeeded();
  await expect(b).toBeInViewport({ ratio: 1 });
}

for (const [w, h] of SIZES) {
  test(`@shots deck layout and legibility ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errs = await boot(page, 'deck');
    const root = await page.evaluate(() => ({
      zoom: document.getElementById('hud')!.style.zoom,
      tier: window.__game.device.tier,
      canvas: document.querySelector<HTMLCanvasElement>('#game')!.width,
    }));
    expect(root).toEqual({ zoom: '1.5', tier: 'desktop', canvas: w });
    await check(page, w, h, 'start');
    // the whole start screen fits without scrolling
    await expect(page.getByTestId('settings-open-start')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('start-button')).toBeInViewport({ ratio: 1 });

    await page.getByTestId('settings-open-start').click();
    await check(page, w, h, 'settings');
    await reachable(page, '[data-testid="set-language"]');
    await reachable(page, '[data-testid="settings-close"]');
    await page.getByTestId('settings-close').click();

    await page.getByTestId('arsenal-open').click();
    await check(page, w, h, 'arsenal');
    await page.keyboard.press('Escape');

    await page.getByTestId('rivals-open').click();
    await check(page, w, h, 'rivals');
    await page.keyboard.press('Escape');

    await page.getByTestId('start-button').click();
    await page.evaluate(() => {
      window.__game.callNextWave();
      window.__game.advance(6);
    });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#hud > .tl')!).opacity === '1');
    await check(page, w, h, 'hud');

    // turret panel: on screen, clear of the HUD blocks and of its own pad
    const pad = await page.evaluate(() => {
      window.__game.placeTurret(0, 'pulse');
      return window.__game.padScreenPos(0);
    });
    await page.mouse.click(pad.x, pad.y);
    await expect(page.locator('#hud > .tpanel')).toBeVisible();
    await check(page, w, h, 'turret-panel');
    const box = (await page.locator('#hud > .tpanel').boundingBox())!;
    expect(pad.x > box.x && pad.x < box.x + box.width && pad.y > box.y && pad.y < box.y + box.height).toBe(false);

    await page.keyboard.press('Escape'); // deselect
    await page.keyboard.press('KeyP');
    await expect(page.getByTestId('resume-button')).toBeVisible();
    await check(page, w, h, 'pause');
    await reachable(page, '[data-testid="restart-button"]');

    // lose the run: RETRY is on screen without scrolling
    await page.getByTestId('resume-button').click();
    await page.evaluate(() => {
      window.__game.sellTurret(window.__game.getState().turrets[0]!.id);
      for (let i = 0; i < 100 && window.__game.getState().phase !== 'lost'; i++) window.__game.advance(30);
    });
    await expect(page.getByTestId('gameover')).toBeVisible();
    await page.waitForTimeout(1500);
    await check(page, w, h, 'over');
    await expect(page.getByTestId('retry-button')).toBeInViewport({ ratio: 1 });

    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
    expect(errs).toEqual([]);
  });
}

test('UI scale and render scale rows apply live', async ({ page }) => {
  await boot(page, 'deck');
  await page.getByTestId('settings-open-start').click();
  await page.getByTestId('set-uiscale').getByText('125%').click();
  await expect.poll(() => page.evaluate(() => document.getElementById('overlay')!.style.zoom)).toBe('1.25');
  await page.getByTestId('set-renderscale').fill('50');
  await expect.poll(() => page.evaluate(() => document.querySelector<HTMLCanvasElement>('#game')!.width)).toBe(640);
});
