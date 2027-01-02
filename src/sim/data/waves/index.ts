// Wave-table registry and endless-generator parameters (DESIGN §6, PHASE3 §P3-0). One table per map in this folder
// (MapDef.waves names it). P3-0 pre-filled 'glasspan' / 'twinmaw' with empty stubs: an empty table resolves to The
// Scar's, so an unfinished map still plays. P3-A fills its two files; nobody else edits this index.
// Endless weights live in each enemy's def (`endlessWeight`), aggregated by sim/data/enemies endlessWeights().
import type { MapDef, WaveDef } from '../../types';
import { GLASSPAN_WAVES } from './glasspan';
import { MIRAGE_WAVES } from './mirage';
import { MIRROR_WAVES } from './mirror';
import { NIGHTBLOOM_WAVES } from './nightbloom';
import { SCAR_WAVES } from './scar';
import { TERRACES_WAVES } from './terraces';
import { TWINMAW_WAVES } from './twinmaw';
import { UNCHARTED_WAVES } from './uncharted';
import { VEINFALL_WAVES } from './veinfall';
import { WADI_WAVES } from './wadi';

export { ELDER_HP_SCALE, YOUNG_HP_SCALE, VETERAN_HP_SCALE } from './scar';
export { g, w, type LaneSpec } from './dsl';

export type WaveTableId = MapDef['waves'];

export const WAVE_TABLES: Record<WaveTableId, WaveDef[]> = {
  scar: SCAR_WAVES,
  glasspan: GLASSPAN_WAVES,
  twinmaw: TWINMAW_WAVES,
  uncharted: UNCHARTED_WAVES, // P4-F generated one-lane maps
  mirage: MIRAGE_WAVES, // MAPS2
  wadi: WADI_WAVES,
  nightbloom: NIGHTBLOOM_WAVES,
  mirror: MIRROR_WAVES, // CAMPAIGN (package C)
  terraces: TERRACES_WAVES, // CAMPAIGN (package C)
  veinfall: VEINFALL_WAVES, // CAMPAIGN (package D)
};

/** The Scar's table (phase-1 name). WAVES[i] is wave i+1. */
export const WAVES: WaveDef[] = SCAR_WAVES;

/** Table for an id; empty / unknown tables resolve to The Scar's. */
export function waveTable(id: WaveTableId | undefined): WaveDef[] {
  const t = id !== undefined ? WAVE_TABLES[id] : undefined;
  return t && t.length > 0 ? t : SCAR_WAVES;
}

export const ENDLESS = {
  baseBudget: 1340,
  growth: 1.15,
  shareMin: 0.2,
  shareMax: 0.35,
  stopFraction: 0.05,
  maxCount: 120,
  intervalBase: 12,
  intervalMin: 0.1,
  intervalMax: 3,
  bossEvery: 5,
  stormEvery: 6,
  groupDelayMin: 2,
  groupDelayMax: 6,
};

/** Clear bonus for wave w (DESIGN §7). */
export function clearBonus(wave: number): number {
  return 40 + 6 * wave;
}
