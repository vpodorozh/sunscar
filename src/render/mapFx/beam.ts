// Mirror Flats sun beam view (CAMPAIGN §3.1): mirror field, tower, beam quad, scorched strip, zone markers (pick). OWNER: package C.
// P0 stub: an empty group so the registry compiles; the package builds the real view (budgets of CAMPAIGN §3.4).
import * as THREE from 'three';
import type { MapDef } from '../../sim/types';
import type { MapFxContext, MapFxView } from './index';

export function buildBeamView(_map: MapDef, _ctx: MapFxContext): MapFxView {
  const object = new THREE.Group();
  object.name = 'mapfx-beam';
  return { object, sync() { /* package C */ } };
}
