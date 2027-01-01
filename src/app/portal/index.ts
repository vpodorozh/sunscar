// The active portal adapter, chosen at build time: `vite build --mode crazygames|poki|steam` defines VITE_PORTAL
// (scripts/vite-portal.ts); every other build gets 'none' and the other adapters are tree-shaken away.
// No DOM access at module evaluation.
import { createCrazyGames } from './crazygames';
import { nonePortal } from './none';
import { createPoki } from './poki';
import { createSteam } from './steam';
import type { PortalAdapter } from './types';

export type { PortalAdapter } from './types';

export const portal: PortalAdapter =
  import.meta.env.VITE_PORTAL === 'crazygames' ? /* @__PURE__ */ createCrazyGames()
  : import.meta.env.VITE_PORTAL === 'poki' ? /* @__PURE__ */ createPoki()
  : import.meta.env.VITE_PORTAL === 'steam' ? /* @__PURE__ */ createSteam()
  : nonePortal;
