// Per-map visual variants (PHASE3 §P3-A), keyed by MapDef.look: terrain colours and shape, sky, fog, light, weather
// tint and prop set. Render-only data; the sim never reads it. `scar` holds The Scar's phase-1/2 values verbatim.
import type { MapDef } from '../../sim/types';
import { GEN_LOOK } from './gen';
import { GLASS } from './glass';
import { MAW } from './maw';
import { SCAR_LOOK } from './scar';

export type LookId = MapDef['look'];

export interface Look {
  id: LookId;
  terrain: {
    sandLit: number; sandShadow: number; lane: number; laneDark: number; edge: number; plaza: number;
    /** Dune height multiplier inside the play area (1 = The Scar). */
    duneAmp: number;
    /** Height of the outer dune ramp beyond the bounds (The Scar: 9). */
    edgeRamp: number;
    /** Ripple normal-map strength (The Scar: 0.32). */
    ripple: number;
    roughness: number;
    /** Fused-glass plates: cells of value noise above `threshold` become glossy glass. */
    glass?: { color: number; color2: number; crack: number; scale: number; threshold: number; roughness: number };
    /** Rock strata: colour bands by height on raised ground (canyon walls, ridges). */
    strata?: { a: number; b: number; period: number; from: number };
    /** Ridges rising from the flat between the lanes: [x, z, radiusX, radiusZ, height] ellipses (flattened near lanes/pads). */
    ridges?: [number, number, number, number, number][];
  };
  sky: { zenith: number; horizon: number; ground: number; sunCol: number; /** Storm tint mixed into the sky, linear RGB (The Scar: the phase-1 shader literal). */ storm: [number, number, number]; moons: number };
  fog: number;
  fogStorm: number;
  sun: { color: number; elevation: number; azimuth: number };
  hemi: { sky: number; ground: number; intensity: number };
  weather: { color: number; storm: number };
  /**
   * Linear RGB multiplier on boss instance colours (absent = none). P3-F: under Twin Maw's red sun and fog the Sand
   * Colossus' sandstone melted into the canyon; a cool lift restores its silhouette and brass trim.
   */
  bossTint?: [number, number, number];
  props: {
    rocks: number; rockColor: number; rockBig: number;
    /** Brutalist ruin slabs (The Scar's set). */
    ruins: boolean;
    /** Glass shard clusters. */
    shards?: { count: number; colors: number[]; glow: number };
    /** Fulgurite spires (lightning-fused glass columns). */
    spires?: { count: number; color: number; tip: number };
    /** Fang spires (tall curved rock teeth) ringing lane entrances and the map edge. */
    fangs?: { count: number; color: number; tip: number };
    /** Flat-topped mesas beyond the bounds. */
    mesas?: { count: number; color: number; band: number };
  };
}

export const LOOKS: Record<LookId, Look> = { scar: SCAR_LOOK, glass: GLASS, maw: MAW, gen: GEN_LOOK };

export function lookOf(map: Pick<MapDef, 'look'>): Look {
  return LOOKS[map.look] ?? SCAR_LOOK;
}
