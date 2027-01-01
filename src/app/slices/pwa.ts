// `pwa` slice (OVERVIEW C-3) — OWNER P4-B. Session count for the install hint (shown from the second session) and
// whether the player dismissed it.
import { sharedSlice } from './define';

export interface PwaData {
  /** Page loads counted by features/pwa.ts (capped). */
  sessions: number;
  /** Install hint dismissed (or the app was installed). */
  installDismissed: boolean;
}

export const PWA_VERSION = 1;
export const MAX_SESSIONS = 1_000_000;

export function sanitizePwa(v: unknown): PwaData {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const n = typeof o.sessions === 'number' && Number.isFinite(o.sessions) ? Math.floor(o.sessions) : 0;
  return { sessions: Math.min(MAX_SESSIONS, Math.max(0, n)), installDismissed: o.installDismissed === true };
}

export const pwaSlice = sharedSlice<PwaData>({
  key: 'pwa',
  version: PWA_VERSION,
  defaults: () => ({ sessions: 0, installDismissed: false }),
  sanitize: sanitizePwa,
});
