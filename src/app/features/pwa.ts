// Offline PWA (roadmap 4.2 / P4-B): service-worker registration and safe updates, the install hint, and the manifest's
// Daily shortcut (`./?go=daily`). Chips live in the start screen `footer` slot only, so nothing shows during a run.
import { PwaChips } from '../../ui/pwa';
import type { AppContext, Feature } from '../features';
import { portal } from '../portal';
import { fetchKill, installHint, isIos, PwaController, shouldRegister, updateChipVisible } from '../pwa';
import { pwaSlice } from '../slices/pwa';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const runningBuild = (): string => (typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev');

/** Installed-app check, read live from one MediaQueryList (no per-frame matchMedia). */
function standaloneProbe(): () => boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  const mq = typeof matchMedia === 'function' ? matchMedia('(display-mode: standalone)') : null;
  return () => nav.standalone === true || mq?.matches === true;
}

/** `?go=daily` (manifest shortcut): start today's Daily Strike once the start screen is up, then drop the param. */
function dailyShortcut(ctx: AppContext): void {
  const q = new URLSearchParams(location.search);
  if (q.get('go') !== 'daily') return;
  q.delete('go');
  const rest = q.toString();
  history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  let done = false;
  ctx.onFrame(() => {
    if (done) return;
    done = true;
    if (ctx.game.state.phase !== 'menu') return;
    ctx.screens.start.slot('daily').querySelector<HTMLButtonElement>('[data-testid=daily-start]')?.click();
  });
}

function init(ctx: AppContext): void {
  dailyShortcut(ctx);

  const slice = pwaSlice(ctx.profile);
  slice.update((d) => { d.sessions = Math.min(d.sessions + 1, 1_000_000); });

  let updateReady = false;
  let deferred: BeforeInstallPromptEvent | null = null;
  // scripted e2e sessions keep the footer clean unless they ask for the hint (`?hint=1`)
  const q = new URLSearchParams(location.search);
  const hintAllowed = !ctx.params.test || q.get('hint') === '1';
  const ios = isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints ?? 0);

  let controller: PwaController | null = null;
  const chips = new PwaChips({
    onUpdate: () => { controller?.apply(); },
    onInstall: () => {
      const e = deferred;
      if (!e) return;
      deferred = null;
      void e.prompt().then(() => e.userChoice).then((c) => {
        if (c.outcome === 'accepted') slice.update((d) => { d.installDismissed = true; });
      }).catch(() => {});
    },
    onDismiss: () => slice.update((d) => { d.installDismissed = true; }),
  });
  ctx.screens.start.slot('footer').append(chips.root);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    slice.update((d) => { d.installDismissed = true; });
  });

  const standalone = standaloneProbe();
  let wasMenu = false;
  ctx.onFrame(() => {
    const phase = ctx.game.state.phase;
    // the chips live on the start screen: outside it, hide once and skip the per-frame work
    if (phase !== 'menu') {
      if (wasMenu) chips.render({ update: false, install: null });
      wasMenu = false;
      return;
    }
    wasMenu = true;
    const s = slice.get();
    chips.render({
      update: updateChipVisible(updateReady, phase),
      install: hintAllowed ? installHint({
        sessions: s.sessions, dismissed: s.installDismissed, capability: portal.capabilities.installHint,
        standalone: standalone(), canPrompt: deferred !== null, ios, phase,
      }) : null,
    });
  });

  const env = {
    portal: portal.name, protocol: location.protocol, hostname: location.hostname, search: location.search,
    hasServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  };
  if (!shouldRegister(env)) return;
  controller = new PwaController({
    container: navigator.serviceWorker,
    runningBuild: runningBuild(),
    onUpdateReady: (ready) => { updateReady = ready; },
    reload: () => location.reload(),
    killed: () => fetchKill('./sw-kill.json'),
    caches: typeof caches === 'undefined' ? undefined : caches,
  });
  const c = controller;
  void c.register('./sw.js').catch((err: unknown) => console.warn('[pwa] service worker registration failed', err));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void c.check(); });
}

export default { id: 'pwa', order: 210, init } satisfies Feature;
