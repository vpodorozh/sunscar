// The 'none' adapter (own hosting: every capability on, every call a no-op) and the SDK call guard shared by the
// portal adapters. No DOM access at module evaluation.
import type { PortalAdapter } from './types';

export const nonePortal: PortalAdapter = {
  name: 'none',
  init: () => Promise.resolve(),
  gameplayStart() {},
  gameplayStop() {},
  happyMoment() {},
  muteChanged() {},
  openLink() {},
  capabilities: { share: true, installHint: true, externalLinks: true, achievements: false, quit: false, display: false },
  onHostMute() {},
  onHostPause() {},
  unlockAchievement() {},
  quit() {},
};

/** Portals forbid sharing, install prompts and outbound links, with or without a working SDK. */
export const portalCapabilities = (): PortalAdapter['capabilities'] => ({
  share: false, installHint: false, externalLinks: false, achievements: false, quit: false, display: false,
});

/**
 * SDKs are unusable until init resolves, but the game does not wait for it: calls made before then are queued and
 * run in order, after the ones `open` passes (loading finished). A missing SDK (`open` never called) or a throwing method behaves like the 'none' adapter.
 */
export function sdkQueue(): { call(fn: () => unknown): void; open(...first: (() => unknown)[]): void } {
  let queue: (() => unknown)[] | null = [];
  const run = (fn: () => unknown) => {
    try {
      const r = fn();
      if (r instanceof Promise) r.catch(() => undefined);
    } catch { /* a broken SDK must not break the game */ }
  };
  return {
    call(fn) {
      if (!queue) run(fn);
      else if (queue.length < 32) queue.push(fn);
    },
    open(...first) {
      const pending = [...first, ...(queue ?? [])];
      queue = null;
      pending.forEach(run);
    },
  };
}
