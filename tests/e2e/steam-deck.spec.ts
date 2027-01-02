// ST-C (STEAM.md §5, §8): at the Deck's 1280×800 and at 1280×720 the HUD does not clip or overlap and every visible
// text is at least 14 screen px (computed font size × CSS zoom; pad glyph labels ≥ 12 px measured on screen). In pad
// mode (?deck locks glyphs to the pad) the focus ring is drawn unclipped. `@shots` writes docs/screenshots/steam/.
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
      // pad glyph labels live in a scaled SVG (viewBox units): measure them on screen, floor 12 px (Valve's
      // recommended size; they are icon legends). Everything else: 14 screen px.
      const svg = n instanceof SVGElement ? n.ownerSVGElement : null;
      if (svg) {
        const vb = svg.viewBox.baseVal;
        const px = parseFloat(getComputedStyle(n).fontSize) * (svg.getBoundingClientRect().width / (vb?.width || 1));
        if (px < 12) small.push(`svg ${n.tagName} "${t.textContent!.trim()}" ${px.toFixed(1)}`);
        continue;
      }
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

for (const [w, h] of SIZES) {
  // 1.1.0: Fortress Works on the Deck: FORT chip (LT + Y legend), flash button (LT + X), Oasite counter, plating pips,
  // and the open panel, all legible (pad glyph labels >= 12 px) and clear of the other HUD blocks
  test(`@shots deck fortress legibility ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errs = await boot(page, 'deck&seed=1&money=40000');
    await page.getByTestId('start-button').click();
    await page.evaluate(() => {
      const g = window.__game;
      g.callNextWave();
      g.advance(4);
      for (let i = 0; i < 8; i++) g.forge();
      g.fortify('battery'); g.fortify('array'); g.fortify('plating');
    });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#hud > .tl')!).opacity === '1');
    await expect(page.getByTestId('hud-oasite')).toBeVisible();
    await check(page, w, h, 'fortress-hud');
    await page.evaluate(() => window.__game.openFortress(true));
    await expect(page.getByTestId('fort-panel')).toBeVisible();
    await check(page, w, h, 'fortress-panel');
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

/* ST-I audit after ST-B: on the Deck layout (150 % zoom, pad glyph lock) every focus target of the main scopes shows
   the focus ring, and the ring (outline 2 px + offset 2 px) is not clipped by an ancestor that hides overflow. */
interface FocusApi { focusInfo(): { scope: string | null; focused: string | null; index: number }; focusTargets(): (string | null)[]; focusIndex(i: number): boolean }
async function ringAudit(page: Page, scope: string): Promise<string[]> {
  await expect.poll(() => page.evaluate(() => (window.__game as unknown as FocusApi).focusInfo().scope)).toBe(scope);
  return page.evaluate(async () => {
    const g = window.__game as unknown as FocusApi;
    const bad: string[] = [];
    const n = g.focusTargets().length;
    for (let i = 0; i < n; i++) {
      g.focusIndex(i);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) { bad.push(`#${i} nothing focused`); continue; }
      const name = el.dataset.testid ?? `${el.tagName}.${el.className}`;
      const ringEl = el.matches('input[type="checkbox"], input[type="radio"]') ? el.nextElementSibling as HTMLElement : el;
      const cs = getComputedStyle(ringEl);
      if (cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) < 2) { bad.push(`${name}: no ring`); continue; }
      const r = ringEl.getBoundingClientRect();
      const pad = 3; // outline + offset, screen px at zoom ≥ 1 (checks the inner 3 of the 4–6 px ring)
      const ring = { l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad };
      if (ring.l < 0 || ring.t < 0 || ring.r > innerWidth || ring.b > innerHeight) bad.push(`${name}: ring off screen`);
      for (let a = ringEl.parentElement; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const c = a.getBoundingClientRect();
        if (ring.l < c.left - 0.5 || ring.t < c.top - 0.5 || ring.r > c.right + 0.5 || ring.b > c.bottom + 0.5) {
          bad.push(`${name}: ring clipped by ${a.tagName}.${a.className}`);
          break;
        }
      }
    }
    return bad;
  });
}

test('deck: focus ring visible and unclipped on start, settings, arsenal and pause', async ({ page }) => {
  const errs = await boot(page, 'deck');
  expect(await page.evaluate(() => document.documentElement.dataset.input)).toBe('pad');
  expect.soft(await ringAudit(page, 'start'), 'start').toEqual([]);
  await page.getByTestId('settings-open-start').click();
  expect.soft(await ringAudit(page, 'settings'), 'settings').toEqual([]);
  await page.getByTestId('settings-close').click();
  await page.getByTestId('arsenal-open').click();
  expect.soft(await ringAudit(page, 'arsenal'), 'arsenal').toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByTestId('start-button').click();
  await page.evaluate(() => window.__game.pause(true));
  await expect(page.getByTestId('resume-button')).toBeVisible();
  expect.soft(await ringAudit(page, 'pause'), 'pause').toEqual([]);
  expect(errs).toEqual([]);
});
