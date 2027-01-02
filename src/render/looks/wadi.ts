// Drowned Wadi (MAPS2 §5.1): storm light over a dry riverbed. Slate-teal overcast, wet ochre banks, cracked pale mud
// in the bed; acacias and tamarisk scrub along the banks, reeds at the bed's edge. The water mesh appears only when a
// flash flood runs (render/mapFx/flood.ts reveals it); lightning flickers in the sky.
import { WADI, WADI_BED } from '../../sim/data/maps/wadi';
import { buildPath, pointAt } from '../../sim/path';
import type { Look } from './index';

/** The bed channel: lane A between WADI_BED.from and the flood's bedTo, sampled every 4 units. */
function bedPoints(): [number, number][] {
  const mech = WADI.mechanic!;
  const to = mech.kind === 'flood' ? mech.bedTo : 112;
  const path = buildPath(WADI.lanes.A!);
  const out: [number, number][] = [];
  for (let d = WADI_BED.from - 6; d <= to + 6; d += 4) {
    const q = pointAt(path, d);
    out.push([q.x, q.z]);
  }
  return out;
}

export const WADI_LOOK: Look = {
  id: 'wadi',
  terrain: {
    sandLit: 0xc49a62, sandShadow: 0x765a3c, lane: 0x7a6248, laneDark: 0x5c4a36, edge: 0x3a3024, plaza: 0x8a7a64,
    duneAmp: 0.8, edgeRamp: 12, ripple: 0.2, roughness: 0.9,
    strata: { a: 0x7a6a52, b: 0xa89070, period: 2.2, from: 2.4 },
    // the north bluff and the south bank rises (flattened near lanes / pads)
    ridges: [[-30, -26, 14, 6, 5], [-2, -30, 16, 6, 6], [24, -24, 10, 6, 4], [-50, -30, 10, 6, 4]],
    water: {
      pools: [],
      channels: [{ pts: bedPoints(), half: WADI_BED.half, depth: 0, mud: true, arc0: WADI_BED.from - 6 }],
      shallow: 0x7a7a52, deep: 0x3e5046, foam: 0xf0ece0, level: 0.62, visible: false,
    },
    green: {
      grass: 0x5c7a4a, grass2: 0x6f8a52, wet: 0x6a5a44, reach: 7,
      patches: [[-40, 32, 12], [0, 40, 12], [22, 40, 10], [-54, 40, 10], [-20, 44, 10], [-44, -24, 10], [10, -26, 9]],
    },
  },
  sky: { zenith: 0x2c3a40, horizon: 0x8a9a92, ground: 0x6e6a5a, sunCol: 0xcfd8d4, storm: [0.32, 0.38, 0.4], moons: 0, lightning: true },
  fog: 0x7f8c8a,
  fogStorm: 0x66726f,
  sun: { color: 0xf0e2c8, elevation: 40, azimuth: -40, intensity: 2.3 },
  hemi: { sky: 0xa8bcc0, ground: 0x7a6448, intensity: 0.8 },
  weather: { color: 0xbfcac6, storm: 0xa8b6b2 },
  // S2: storm + flood kept readable: less storm fog and a sun floor (the flood storms are the darkest scenes)
  post: { stormFog: 0.45, stormSun: 1.7 },
  props: {
    rocks: 140, rockColor: 0x6e5e4c, rockBig: 1.2, ruins: false,
    flora: [
      { kind: 'grass', count: 800, where: 'patches', scale: [0.8, 1.3], colors: [0x5c7a4a, 0x6f8a52, 0x7a8a4a] },
      { kind: 'reed', count: 220, where: 'water', scale: [0.9, 1.4], colors: [0x7a8a4a, 0x8a9a56, 0x6a7a40] },
      { kind: 'tamarisk', count: 160, where: 'water', scale: [0.8, 1.4], colors: [0x6a7a52, 0x8a8a62, 0xa08a7a, 0x5a6a48] },
      { kind: 'acacia', count: 34, where: 'lanes', scale: [0.9, 1.35], colors: [0x5e7438, 0x6e8440, 0x55692f] },
      { kind: 'cactus', count: 12, where: 'any', scale: [0.8, 1.2], colors: [0x5a7a48, 0x4f6e40] },
    ],
  },
};
