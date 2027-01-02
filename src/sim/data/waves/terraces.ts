// Emerald Terraces wave table 1–20 (docs/tech/CAMPAIGN.md). OWNER: package C. Derived from SCAR_WAVES, TERRACES_HP = 1.2, swarm counts × 1.25 on 3, 7, 13, 16, 19, storms 6, 12, 18 (§3.2).
// P0 stub: an empty table resolves to The Scar's (waveTable), so the map plays before the package fills it.
import type { WaveDef } from '../../types';

/** TERRACES_WAVES[i] is wave i+1. */
export const TERRACES_WAVES: WaveDef[] = [];
