// Settings wiring (roadmap 1.3): SETTINGS buttons in the pause and start screens, the overlay panel, and live
// application of the stored settings to shake, hit-stop, flashes, damage numbers, volumes and start speed.
import { getLocale, resolveLocale, t } from '../../ui/i18n';
import { localeSlice } from '../slices/locale';
import { el } from '../../ui/dom';
import { createSettingsPanel } from '../../ui/settings';
import { defineKeys } from '../keys';
import type { AppContext, Feature } from '../features';
import type { Settings } from '../settings';

/** Post-flash and point-light intensity with flashes reduced. */
export const REDUCED_FLASH_SCALE = 0.35;

export interface ApplyTargets {
  trauma: { scale: number };
  /** Camera kick / FOV punch follow the shake setting too. */
  rig: { motionScale: number };
  hitstop: { enabled: boolean };
  juice: { numbers: { enabled: boolean }; setFlashScale(k: number): void };
  audio: { setVolumes(v: { master: number; music: number; sfx: number }): void };
}

/** Push every live setting into its consumer. `?nofx` keeps shake and hit-stop off whatever is stored. */
export function applySettings(t: ApplyTargets, s: Readonly<Settings>, nofx: boolean): void {
  t.trauma.scale = nofx ? 0 : s.shake;
  t.rig.motionScale = nofx ? 0 : s.shake;
  t.hitstop.enabled = s.hitstop && !nofx;
  t.juice.numbers.enabled = s.damageNumbers;
  t.juice.setFlashScale(s.flash === 'reduced' ? REDUCED_FLASH_SCALE : 1);
  t.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
}

function init(ctx: AppContext): void {
  const { settings, params, game, screens } = ctx;
  const apply = (s: Readonly<Settings>) => {
    applySettings(ctx, s, params.nofx);
    document.documentElement.dataset.flash = s.flash; // dims the DOM flashes (css/settings.css)
  };
  apply(settings.get());
  settings.subscribe((s, key) => {
    apply(s);
    if (key !== null) ctx.bus.emit({ e: 'setting_changed', key });
  });

  const speedGiven = new URLSearchParams(window.location.search).has('speed');
  ctx.bus.on('run_start', () => { if (!speedGiven) game.setSpeed(settings.get().speed); });

  // ---- panel ----
  const locale = localeSlice(ctx.profile);
  /** The language the page was built with; a different choice applies by reloading. */
  const shownLocale = getLocale();
  const panel = createSettingsPanel(settings, () => close(), {
    value: locale.get().pref,
    onChange: (pref) => locale.update((d) => { d.pref = pref; }),
  }, defineKeys(ctx.profile));
  ctx.overlay.append(panel.root);
  let open: { host: HTMLElement; trigger: HTMLElement; inerted: HTMLElement[] } | null = null;

  // While open, keys stay in the panel (native Tab / Enter / Space / arrows still work) and never reach the game.
  const back = () => { if (!panel.back()) close(); };
  const onKey = (e: KeyboardEvent) => {
    if (panel.capture(e)) return;
    if (e.code === 'Escape' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); return; }
    // keys aimed at the panel reach their control (and stop at the panel); anything else stops here
    if (!panel.root.contains(e.target as Node)) e.stopPropagation();
  };
  panel.root.addEventListener('keydown', (e) => e.stopPropagation());
  panel.root.addEventListener('settings-back', back);

  function close(): void {
    if (!open) return;
    const { trigger, inerted } = open;
    open = null;
    window.removeEventListener('keydown', onKey, true);
    for (const n of inerted) n.inert = false;
    panel.reset();
    panel.root.classList.add('hidden');
    trigger.focus();
    // on the start screen nothing is lost by reloading at once; mid-run the choice waits for the next load
    const { pref, portal: host } = locale.get();
    if (game.state.phase === 'menu' && !game.loop.paused && resolveLocale(pref, host, navigator.languages) !== shownLocale) {
      ctx.profile.flush();
      location.reload();
    }
  }

  const button = (host: HTMLElement, testId: string): HTMLButtonElement => {
    const b = el('button', { class: 'ghost', 'data-testid': testId, 'aria-haspopup': 'dialog' }, t('settings.title'));
    b.addEventListener('click', () => {
      const inerted = [ctx.hudRoot, ...(Array.from(ctx.overlay.children) as HTMLElement[]).filter((n) => n !== panel.root)];
      for (const n of inerted) n.inert = true;
      open = { host, trigger: b, inerted };
      window.addEventListener('keydown', onKey, true);
      panel.root.classList.remove('hidden');
      panel.focus();
    });
    return b;
  };

  // one button per screen, each with its own test id (ids stay unique in the document)
  screens.pause.slot('settings').append(button(screens.pause.root, 'settings-open'));
  screens.start.slot('meta').append(button(screens.start.root, 'settings-open-start'));

  // the screen underneath went away (resume, run start): close with it
  ctx.onFrame(() => { if (open?.host.classList.contains('hidden')) close(); });
}

export default { id: 'settings', init } satisfies Feature;
