// Emerald Terraces vent view (CAMPAIGN §3.2): stone rings, pressure gauges, bubbles, steam, eruption columns. OWNER: package C.
// P0 stub: an empty group so the registry compiles; the package builds the real view (budgets of CAMPAIGN §3.4).
import * as THREE from 'three';
import type { MapDef } from '../../sim/types';
import type { MapFxContext, MapFxView } from './index';

export function buildVentsView(_map: MapDef, _ctx: MapFxContext): MapFxView {
  const object = new THREE.Group();
  object.name = 'mapfx-vents';
  return { object, sync() { /* package C */ } };
}
