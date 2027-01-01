// Uncharted single-lane table (P4-F): generated one-lane maps reuse Glasspan's waves (same lanes A / N / S, same
// bosses and storms) at a lower map-wide HP scale. Glasspan's ×1.5 is tuned for its very long lane and gap pads that
// cover three legs; a generated switchback is shorter and its pads cover fewer legs, so the bot fell in nearly every
// candidate. The bot validation (tests/balance/genseeds.test.ts) keeps only seeds inside the bands.
import type { WaveDef } from '../../types';
import { GLASSPAN_HP, GLASSPAN_WAVES } from './glasspan';

/** Map-wide HP scale of generated one-lane maps (Glasspan: GLASSPAN_HP). */
export const UNCHARTED_HP = 1.17;

export const UNCHARTED_WAVES: WaveDef[] = GLASSPAN_WAVES.map((d) => ({
  ...d,
  groups: d.groups.map((g) => ({ ...g, hpScale: (g.hpScale ?? 1) * (UNCHARTED_HP / GLASSPAN_HP) })),
}));
