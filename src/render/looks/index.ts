// Per-map visual variants (PHASE3 §P3-A), keyed by MapDef.look: terrain colours and shape, sky, fog, light, weather
// tint and prop set. Render-only data; the sim never reads it. `scar` holds The Scar's phase-1/2 values verbatim.
import type { MapDef } from '../../sim/types';
import type { PostLook } from '../post/readability';
import { GEN_LOOK } from './gen';
import { BLOOM } from './bloom';
import { CANYON_LOOK } from './canyon';
import { GLASS } from './glass';
import { MAW } from './maw';
import { OASIS } from './oasis';
import { SALT_LOOK } from './salt';
import { SCAR_LOOK } from './scar';
import { SPRINGS_LOOK } from './springs';
import { WADI_LOOK } from './wadi';

/** MAPS2 vegetation species (render/flora.ts). */
export type FloraKind = 'palm' | 'acacia' | 'cactus' | 'bloomCactus' | 'scrub' | 'tamarisk' | 'reed' | 'grass' | 'crystal' | 'moss';

/** MAPS2 water: pools [x, z, rx, rz, depth] and channels (polylines with a half width). */
export interface WaterDef {
  pools: [x: number, z: number, rx: number, rz: number, depth: number][];
  /** `arc0`: arc-length value at the first point (the flood view drives its reveal front in bed-lane distance). */
  channels: { pts: [number, number][]; half: number; depth: number; mud: boolean; arc0?: number }[];
  shallow: number; deep: number; foam: number;
  /** Water surface height (world y). */
  level: number;
  /** false: the water mesh starts hidden and a mechanic view reveals it (Drowned Wadi floods). */
  visible?: boolean;
}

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
    /** MAPS2: pools and channels carved into the terrain (render/water.ts draws the surface). */
    water?: WaterDef;
    /** MAPS2: grass tint near water (within `reach`) and inside patches; `wet` is the shore ring colour. */
    green?: { grass: number; grass2: number; wet: number; reach: number; patches: [x: number, z: number, r: number][] };
  };
  sky: {
    zenith: number; horizon: number; ground: number; sunCol: number;
    /** Storm tint mixed into the sky, linear RGB (The Scar: the phase-1 shader literal). */ storm: [number, number, number]; moons: number;
    /** MAPS2: star layer strength 0..1 (absent = none). */
    stars?: number;
    /** MAPS2: render-side lightning flashes (Drowned Wadi). */
    lightning?: boolean;
    /** MAPS2: thin colour band just above the horizon (Nightbloom's magenta), mixed by `bandK`. */
    band?: number; bandK?: number;
  };
  fog: number;
  fogStorm: number;
  sun: { color: number; elevation: number; azimuth: number; /** MAPS2: calm sun intensity (absent = 3.0). */ intensity?: number };
  hemi: { sky: number; ground: number; intensity: number };
  weather: { color: number; storm: number };
  /**
   * Linear RGB multiplier on boss instance colours (absent = none). P3-F: under Twin Maw's red sun and fog the Sand
   * Colossus' sandstone melted into the canyon; a cool lift restores its silhouette and brass trim.
   */
  bossTint?: [number, number, number];
  /** MAPS2: linear RGB multiplier on every enemy instance colour (night readability, Nightbloom). */
  unitLift?: [number, number, number];
  /** Release review #1 S2: bloom, exposure, highlight shoulder and storm-fog readability (render/post/readability.ts). */
  post?: PostLook;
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
    /** MAPS2: instanced vegetation (render/flora.ts); counts at density 1 (QualityPreset.flora scales them). */
    flora?: { kind: FloraKind; count: number; where: 'water' | 'patches' | 'lanes' | 'edge' | 'any'; scale: [number, number]; colors: number[]; glow?: number }[];
  };
}

export const LOOKS: Record<LookId, Look> = {
  scar: SCAR_LOOK, glass: GLASS, maw: MAW, gen: GEN_LOOK, oasis: OASIS, wadi: WADI_LOOK, bloom: BLOOM,
  salt: SALT_LOOK, springs: SPRINGS_LOOK, canyon: CANYON_LOOK, // CAMPAIGN (C: salt, springs · D: canyon)
};

export function lookOf(map: Pick<MapDef, 'look'>): Look {
  return LOOKS[map.look] ?? SCAR_LOOK;
}
