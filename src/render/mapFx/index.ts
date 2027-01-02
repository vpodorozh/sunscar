// MAPS2 §1.4: one view per map mechanic, built from `map.mechanic.kind` and added to the world's map group (so a map
// change disposes it with the rest). Views read GameState only; they never write it.
import type * as THREE from 'three';
import type { GameState, MapDef } from '../../sim/types';
import type { WaterMesh } from '../water';
import { buildBeamView } from './beam';
import { buildFloodView } from './flood';
import { buildGatesView } from './gates';
import { buildGroveView } from './grove';
import { buildVeinsView } from './veins';
import { buildVentsView } from './vents';

export interface MapFxView {
  object: THREE.Object3D;
  sync(s: GameState, dt: number, time: number): void;
  /** MAPS2 gate: world position of the door pick point (touch taps), null for other mechanics. */
  pick?: { x: number; z: number; r: number };
}

export interface MapFxContext {
  water: WaterMesh | null;
  reducedMotion: boolean;
  lowQuality: boolean;
}

export function buildMapFx(map: MapDef, ctx: MapFxContext): MapFxView | null {
  switch (map.mechanic?.kind) {
    case 'grove': return buildGroveView(map, ctx);
    case 'flood': return buildFloodView(map, ctx);
    case 'gates': return buildGatesView(map, ctx);
    case 'beam': return buildBeamView(map, ctx); // CAMPAIGN (package C)
    case 'vents': return buildVentsView(map, ctx); // CAMPAIGN (package C)
    case 'veins': return buildVeinsView(map, ctx); // CAMPAIGN (package D)
    default: return null;
  }
}
