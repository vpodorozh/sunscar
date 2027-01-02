// Veinfall vein view (CAMPAIGN §3.3): crystal seams, amber pad gauges, payout sparks. OWNER: package D.
// P0 stub: an empty group so the registry compiles; the package builds the real view (budgets of CAMPAIGN §3.4).
import * as THREE from 'three';
import type { MapDef } from '../../sim/types';
import type { MapFxContext, MapFxView } from './index';

export function buildVeinsView(_map: MapDef, _ctx: MapFxContext): MapFxView {
  const object = new THREE.Group();
  object.name = 'mapfx-veins';
  return { object, sync() { /* package D */ } };
}
