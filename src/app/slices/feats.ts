// `feats` slice (OVERVIEW C-3) — OWNER P2-C (evaluator, migrations). Readers: P2-D share text may show a feat count.
import { sharedSlice } from './define';
import { sanitizeFeats } from './sanitize';

export interface FeatsData {
  /** Unlocked feat id → lifetime run number at unlock (profile counters `runs`, 0 if unknown). */
  unlocked: Record<string, number>;
  /** Lifetime accumulators feats need beyond profile counters (e.g. turret types ever branched). */
  progress: Record<string, number>;
}

export const FEATS_VERSION = 1;

export const featsSlice = sharedSlice<FeatsData>({
  key: 'feats',
  version: FEATS_VERSION,
  defaults: () => ({ unlocked: {}, progress: {} }),
  sanitize: (v) => sanitizeFeats(v),
});
