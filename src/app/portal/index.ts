// The active portal adapter (P4-0). Only 'none' (own hosting) exists here: every capability on, every call a no-op.
// P4-A selects the adapter by build mode in this file. No DOM access at module evaluation.
import type { PortalAdapter } from './types';

export type { PortalAdapter } from './types';

export const portal: PortalAdapter = {
  name: 'none',
  init: () => Promise.resolve(),
  gameplayStart() {},
  gameplayStop() {},
  happyMoment() {},
  muteChanged() {},
  openLink() {},
  capabilities: { share: true, installHint: true, externalLinks: true },
  onHostMute() {},
  onHostPause() {},
};
