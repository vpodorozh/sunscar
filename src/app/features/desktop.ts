// Desktop shell wiring (ST-A, docs/tech/STEAM.md §2.1 / §4). Order 60. Steam build only: every other build gets an
// empty init and none of this module's code (the branch is decided at build time through VITE_PORTAL).
//  - QUIT TO DESKTOP in the start and pause `footer` slots (when the portal can quit); during a run one inline confirm.
//  - Display rows in the settings panel's `display` slot (not on Deck: one fixed fullscreen panel there).
//  - Audio suspends while the host holds the pause (Steam overlay, focus loss); `portal.ts` pauses and resumes the game.
//  - Main asks for the debounced profile before the app closes (`sunscar:flush` from the preload).
import { desktopBridge } from '../desktop/bridge';
import type { AppContext, Feature } from '../features';
import { portal } from '../portal';

const SLOT_SELECTOR = '[data-settings-slot="display"]';

function initDesktop(ctx: AppContext): void {
  const { profile } = ctx;

  window.addEventListener('sunscar:flush', () => { try { profile.flush(); } catch { /* storage blocked: nothing to write */ } });

  portal.onHostPause((held) => {
    if (held) ctx.audio.suspend();
    else if (!document.hidden) ctx.audio.wake();
  });

  // the UI module (and its stylesheet) is a separate chunk of the steam build only
  import('../../ui/desktop').then((ui) => mountUi(ctx, ui), (err: unknown) => {
    ctx.errors.push(`feature desktop: ${err instanceof Error ? err.message : String(err)}`);
  });
}

function mountUi(ctx: AppContext, ui: typeof import('../../ui/desktop')): void {
  const { createDisplayRows, createQuitControl } = ui;
  const { game, profile, screens } = ctx;
  const bridge = desktopBridge();

  if (portal.capabilities.quit) {
    const inRun = () => game.state.phase === 'countdown' || game.state.phase === 'playing';
    const quit = () => {
      try { profile.flush(); } catch { /* best effort; main flushes its file on quit */ }
      portal.quit();
    };
    const controls = [
      { screen: screens.start, c: createQuitControl('start', inRun, quit) },
      { screen: screens.pause, c: createQuitControl('pause', inRun, quit) },
    ];
    for (const { screen, c } of controls) screen.slot('footer').append(c.root);
    // a screen that went away takes an open question with it
    ctx.onFrame(() => { for (const { screen, c } of controls) if (screen.root.classList.contains('hidden')) c.reset(); });
  }

  if (portal.capabilities.display && bridge && !bridge.boot.isDeck) {
    const rows = createDisplayRows({
      get: () => bridge.display.get(),
      set: (c) => bridge.display.set(c),
      list: () => bridge.display.list(),
    });
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshSoon = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { refreshTimer = null; void rows.refresh(); }, 150);
    };
    // settings (order 100) built the panel after this feature's init; look it up now, or on later frames
    let tries = 0;
    const mount = (): boolean => {
      const slot = ctx.overlay.querySelector<HTMLElement>(SLOT_SELECTOR);
      if (!slot) return ++tries > 600; // give up after ~10 s of frames
      slot.append(rows.root);
      void rows.refresh();
      window.addEventListener('sunscar:display', refreshSoon);
      window.addEventListener('resize', refreshSoon);
      return true;
    };
    if (!mount()) {
      let done = false;
      ctx.onFrame(() => { if (!done) done = mount(); });
    }
  }
}

export default {
  id: 'desktop',
  order: 60,
  init: import.meta.env.VITE_PORTAL === 'steam' ? initDesktop : () => {},
} satisfies Feature;
