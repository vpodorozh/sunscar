// P4-E: localisation. Detection from the browser language, the settings override, and layout checks for the two
// longest catalogues (German, Ukrainian) on phone portrait and short landscape.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { boot, chooseAutoLanguage } from './helpers';

const SHOTS = process.env.I18N_SHOTS;

async function phone(browser: Browser, locale: string, width: number, height: number) {
  const context = await browser.newContext({ locale, viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  return { context, page: await context.newPage() };
}

/** Text that leaves the viewport sideways, or is wider than its own box without clipping on purpose. */
const overflows = (page: Page) => page.evaluate(() => {
  const bad: string[] = [];
  for (const node of document.querySelectorAll<HTMLElement>('#hud *, #overlay *')) {
    const own = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
    if (!own || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = node.getBoundingClientRect();
    // screen-reader-only labels, animations off screen, and deliberately scrolling strips
    if (r.width <= 1 || node.closest('.callout, .fly-layer, .build, .holo-layer, .sel-name, .ars-reward')) continue;
    const cs = getComputedStyle(node);
    const clipped = cs.overflowX !== 'visible';
    if (r.left < -1 || r.right > innerWidth + 1 || (!clipped && node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1)) {
      bad.push(`${node.tagName}.${node.className} "${node.textContent!.trim().slice(0, 40)}" ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
  }
  return bad;
});

async function check(page: Page, name: string) {
  await page.waitForTimeout(350); // screen fades and panel slide-ins
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  expect.soft(await overflows(page), name).toEqual([]);
}

for (const [lang, tag, start] of [['de', 'de-DE', 'START'], ['uk', 'uk-UA', 'СТАРТ']] as const) {
  for (const [w, h] of [[360, 740], [640, 360]] as const) {
    test(`${lang} fits ${w}×${h}`, async ({ browser }) => {
      const { context, page } = await phone(browser, tag, w, h);
      await chooseAutoLanguage(page);
      const errs = await boot(page);
      const id = `${lang}-${w}x${h}`;
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.getByTestId('start-button')).toContainText(start);
      await check(page, `${id}-start`);

      await page.getByTestId('settings-open-start').tap();
      await check(page, `${id}-settings`);
      await page.getByTestId('settings-close').tap();

      await page.getByTestId('arsenal-open').tap();
      for (const tab of ['perks', 'feats', 'medals', 'style']) {
        await page.getByTestId(`arsenal-tab-${tab}`).tap();
        await check(page, `${id}-arsenal-${tab}`);
      }
      await page.getByTestId('arsenal-close').tap();

      await page.getByTestId('start-button').tap();
      await page.evaluate(() => window.__game.placeTurret(0, 'pulse'));
      await check(page, `${id}-hud`);
      const pad = await page.evaluate(() => window.__game.padScreenPos(0));
      await page.touchscreen.tap(pad.x, pad.y);
      await expect(page.getByTestId('turret-panel')).toBeVisible();
      await check(page, `${id}-panel`);

      await page.getByTestId('pause-button').tap();
      await check(page, `${id}-pause`);
      await page.getByTestId('resume-button').tap();
      await page.evaluate(() => window.__game.advance(900));
      await expect(page.getByTestId('gameover')).toBeVisible();
      await page.waitForTimeout(900); // score count-up
      await check(page, `${id}-over`);
      expect(errs).toEqual([]);
      await context.close();
    });
  }
}

test('Japanese over screen, and the settings override wins over the browser language', async ({ browser }) => {
  const { context, page } = await phone(browser, 'ja-JP', 360, 740);
  await chooseAutoLanguage(page);
  const errs = await boot(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await check(page, 'ja-360x740-start');
  await page.getByTestId('settings-open-start').tap();
  await page.getByTestId('set-language').selectOption('pl');
  await page.getByTestId('settings-close').tap(); // on the start screen the choice applies at once
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  await expect(page.getByTestId('start-button')).toContainText('GRAJ');
  expect(errs).toEqual([]);
  await context.close();
});
