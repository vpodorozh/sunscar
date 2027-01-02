// CAMPAIGN package C: Mirror Flats (sun beam) and Emerald Terraces (pressure vents) in the real app. Each map starts
// through ?map= (the campaign lock is bypassed by an explicit link), renders with no console error and survives three
// world rebuilds; the beam moves with the BEAM button, the G key, a tap on a zone marker and the pad chord; a vent erupts
// after kills; the turret panel rows show. With SHOTS=1 the @shots tests write docs/screenshots/campaign/.
import { devices, expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

type W = { __world: { rebuild(): void; geometries(): number; mapId(): string } };
const mech = (page: Page) => page.evaluate(() => window.__game.getState().mech as Record<string, unknown> | null);
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let left = k;
  const tick = () => (--left <= 0 ? res() : requestAnimationFrame(tick));
  requestAnimationFrame(tick);
}), n);

/** Mirror Flats zone centres (lane distance mid-points of mirror.ts mechanic.zones). */
const ZONE_CENTRE: [number, number][] = [[-28, -8], [-35, 10], [10, -21], [0, 23]];

test.describe('maps3-c', () => {
  test.skip(!!process.env.SHOTS, 'functional tests are skipped in the screenshot run');

  for (const map of ['mirror', 'terraces'] as const) {
    test(`${map}: starts from a link, renders, survives three rebuilds`, async ({ page }) => {
      const errs = await boot(page, `map=${map}&seed=4`);
      await frames(page, 10);
      expect(await page.evaluate(() => (window as unknown as W).__world.mapId())).toBe(map);
      const baseline = await page.evaluate(() => (window as unknown as W).__world.geometries());
      for (let i = 0; i < 3; i++) {
        await page.evaluate(() => (window as unknown as W).__world.rebuild());
        await frames(page, 5);
      }
      const after = await page.evaluate(() => (window as unknown as W).__world.geometries());
      expect(Math.abs(after - baseline)).toBeLessThanOrEqual(2);
      await page.evaluate(() => window.__game.start());
      expect((await mech(page))?.kind).toBe(map === 'mirror' ? 'beam' : 'vents');
      await page.evaluate(() => window.__game.advance(20));
      await frames(page, 10);
      expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
      expect(errs).toEqual([]);
    });
  }

  test('Mirror Flats: BEAM button, G key, a zone tap and LT + A move the beam; the dazzled pad shows GLARE', async ({ page }) => {
    const errs = await boot(page, 'map=mirror&seed=3&god&money=3000');
    await page.evaluate(() => window.__game.start());
    const btn = page.getByTestId('ability-beam');
    await expect(btn).toBeVisible();
    expect(await mech(page)).toMatchObject({ zone: 0, t: 0 });
    await btn.click();
    expect(await mech(page)).toMatchObject({ zone: 1, moves: 1 });
    expect((await mech(page))!.t as number).toBeGreaterThan(0);
    await expect(btn).toHaveAttribute('data-zone', '1');
    await page.keyboard.press('KeyG'); // the mirrors are turning: refused
    expect((await mech(page))!.zone).toBe(1);
    await page.evaluate(() => window.__game.advance(2.6));
    await page.keyboard.press('KeyG');
    expect(await mech(page)).toMatchObject({ zone: 2, moves: 2 });
    await page.evaluate(() => window.__game.advance(2.6));
    // a turret on a pad of the lit zone is dazzled (zone 2 dazzles pads 7 and 8)
    expect((await page.evaluate(() => window.__game.placeTurret(7, 'pulse'))).ok).toBe(true);
    const pp = await page.evaluate(() => window.__game.padScreenPos(7));
    await page.mouse.move(pp.x, pp.y);
    await page.waitForTimeout(150);
    await page.mouse.click(pp.x, pp.y);
    await expect(page.getByTestId('turret-panel')).toBeVisible();
    await expect(page.getByTestId('mech-row')).toHaveText(/^GLARE −25% DMG$/);
    await page.keyboard.press('Escape');
    // click the zone-0 marker on the ground
    const zp = await page.evaluate(([x, z]) => window.__game.worldToScreen(x!, z!), ZONE_CENTRE[0]!);
    await page.mouse.move(zp.x, zp.y);
    await page.waitForTimeout(100);
    await page.mouse.click(zp.x, zp.y);
    expect(await mech(page)).toMatchObject({ zone: 0, moves: 3 });
    await page.evaluate(() => window.__game.advance(2.6));
    // pad chord: hold LT, press A → next zone
    await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: { lt: 1 }, axes: {} }));
    await frames(page, 3);
    await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: { lt: 1, a: 1 }, axes: {} }));
    await frames(page, 3);
    await page.evaluate(() => window.__game.pad({ id: 'virtual', buttons: {}, axes: {} }));
    await frames(page, 2);
    expect(await mech(page)).toMatchObject({ zone: 1, moves: 4 });
    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
    expect(errs).toEqual([]);
  });

  test('Emerald Terraces: kills feed a vent, it erupts; the vent row shows in the turret panel', async ({ page }) => {
    const errs = await boot(page, 'map=terraces&seed=2&god&money=20000');
    await page.evaluate(() => window.__game.start());
    // a kill zone on the south-east vent (10, 20): pads 14 and 16 flank it
    await page.evaluate(() => {
      const g = window.__game;
      for (const p of [14, 16, 13]) g.placeTurret(p, 'mortar');
      for (const t of g.getState().turrets) { g.upgradeTurret(t.id); g.upgradeTurret(t.id); }
    });
    const pp = await page.evaluate(() => window.__game.padScreenPos(14));
    await page.mouse.move(pp.x, pp.y);
    await page.waitForTimeout(150);
    await page.mouse.click(pp.x, pp.y);
    await expect(page.getByTestId('turret-panel')).toBeVisible();
    await expect(page.getByTestId('mech-row')).toHaveText(/^VENT \d+\/10$/);
    await page.keyboard.press('Escape');
    const erupted = await page.evaluate(() => {
      const g = window.__game;
      for (let i = 0; i < 80; i++) {
        if (i % 8 === 0) g.spawn('scuttler', 30, 'B');
        const s = g.advance(0.5);
        if (((s.mech as { eruptions: number }).eruptions ?? 0) > 0) return true;
      }
      return false;
    });
    expect(erupted).toBe(true);
    await frames(page, 20);
    expect(await page.evaluate(() => window.__game.errors)).toEqual([]);
    expect(errs).toEqual([]);
  });
});

// ---- screenshot review (SHOTS=1 npx playwright test maps3-c.spec.ts --project=chromium) ----

const OUT = 'docs/screenshots/campaign';
const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => { const { defaultBrowserType: _, ...rest } = d; return rest; };
const SHOT_DEVICES = {
  desktop: { viewport: { width: 1920, height: 1080 } },
  iphone: strip(devices['iPhone 15']),
  'iphone-land': strip(devices['iPhone 15 landscape']),
} as const;

async function openShot(page: Page, query: string): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`/?${query}&mute&test`);
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
  return errs;
}

for (const [dev, use] of Object.entries(SHOT_DEVICES) as [keyof typeof SHOT_DEVICES, (typeof SHOT_DEVICES)[keyof typeof SHOT_DEVICES]][]) {
  test.describe(`shots ${dev}`, () => {
    test.skip(!process.env.SHOTS, 'screenshots run only with SHOTS=1');
    test.use(use);
    test.setTimeout(120_000);

    test(`mirror mid-fight @shots`, async ({ page }) => {
      const errs = await openShot(page, 'map=mirror&wave=9&seed=2&god&autoplay&money=6000&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(22); });
      await page.waitForTimeout(4500);
      await page.screenshot({ path: `${OUT}/${dev}-mirror-fight.png` });
      expect(errs).toEqual([]);
    });

    test(`mirror beam swing @shots`, async ({ page }) => {
      const errs = await openShot(page, 'map=mirror&wave=12&seed=3&god&autoplay&money=8000&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(18); });
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${OUT}/${dev}-mirror-beam.png` });
      expect(errs).toEqual([]);
    });

    test(`terraces mid-fight @shots`, async ({ page }) => {
      const errs = await openShot(page, 'map=terraces&wave=9&seed=2&god&autoplay&money=6000&len=siege');
      await page.evaluate(() => { window.__game.start(); window.__game.advance(24); });
      await page.waitForTimeout(4500);
      await page.screenshot({ path: `${OUT}/${dev}-terraces-fight.png` });
      expect(errs).toEqual([]);
    });

    test(`terraces eruption @shots`, async ({ page }) => {
      const errs = await openShot(page, 'map=terraces&wave=7&seed=2&god&autoplay&money=8000&len=siege');
      // advance until a vent erupts, then let the column rise in real time
      const ok = await page.evaluate(() => {
        const g = window.__game;
        g.start();
        let n0 = -1;
        for (let i = 0; i < 600; i++) {
          const s = g.advance(0.1);
          const e = (s.mech as { eruptions: number }).eruptions;
          if (n0 < 0) n0 = e;
          if (e > n0) return true;
        }
        return false;
      });
      expect(ok).toBe(true);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/${dev}-terraces-erupt.png` });
      expect(errs).toEqual([]);
    });

    for (const map of ['mirror', 'terraces'] as const) {
      test(`${map} low quality @shots`, async ({ page }) => {
        const errs = await openShot(page, `q=low&map=${map}&wave=9&seed=2&god&autoplay&money=6000&len=siege`);
        await page.evaluate(() => { window.__game.start(); window.__game.advance(24); });
        await page.waitForTimeout(3500);
        await page.screenshot({ path: `${OUT}/${dev}-${map}-low.png` });
        expect(errs).toEqual([]);
      });
    }
  });
}
