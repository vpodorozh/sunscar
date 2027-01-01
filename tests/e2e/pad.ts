// Simulated Gamepad API for e2e (ST-0, docs/tech/STEAM.md §8). `FAKE_GAMEPAD_SCRIPT` replaces
// `navigator.getGamepads()` with one standard-mapping pad whose state the test sets through `setFakeGamepad`, and
// fires `gamepadconnected` on the first set. Works for Playwright pages and Electron windows alike
// (`page.addInitScript` / `electronApp.context().addInitScript`). The in-game virtual source is `__game.pad()`.
import type { Page } from '@playwright/test';
import { PAD_AXES, PAD_BUTTONS, type PadSnapshot } from '../../src/app/pad/types';

export const FAKE_GAMEPAD_SCRIPT = `(() => {
  const BUTTONS = ${JSON.stringify(PAD_BUTTONS)};
  const AXES = ${JSON.stringify(PAD_AXES)};
  let pad = null;
  const make = (s) => ({
    id: s.id || 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    index: 0, connected: true, mapping: 'standard', timestamp: performance.now(),
    buttons: BUTTONS.map((b) => { const v = +((s.buttons || {})[b] || 0); return { value: v, pressed: v > 0.5, touched: v > 0 }; }),
    axes: AXES.map((a) => +((s.axes || {})[a] || 0)),
    vibrationActuator: null,
  });
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] });
  window.__setFakeGamepad = (s) => {
    const first = !pad && s;
    pad = s ? make(s) : null;
    if (first) window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
  };
})();`;

/** Set the fake pad's state (null = disconnected). Requires FAKE_GAMEPAD_SCRIPT as an init script. */
export async function setFakeGamepad(page: Page, s: Partial<PadSnapshot> | null): Promise<void> {
  await page.evaluate((v) => (window as unknown as { __setFakeGamepad(x: unknown): void }).__setFakeGamepad(v), s);
}
