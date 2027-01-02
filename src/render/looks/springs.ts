// Emerald Terraces (CAMPAIGN §3.4): late-afternoon hot-spring terraces. Moss and grass cover the ochre rock almost
// everywhere, white travertine crust rings the pools (the shore tint), warm low sun from the west-southwest, a soft
// green haze. Palms and reeds at the water, acacias on the slopes. The vents' steam is drawn by the mechanic view.
import type { Look } from './index';

export const SPRINGS_LOOK: Look = {
  id: 'springs',
  terrain: {
    sandLit: 0xc79a5e, sandShadow: 0x8a6840, lane: 0x8c6a46, laneDark: 0x6c5034, edge: 0x4a3a28, plaza: 0x9c845e,
    duneAmp: 0.7, edgeRamp: 11, ripple: 0.14, roughness: 0.9,
    strata: { a: 0xe8dcc0, b: 0xc7a878, period: 1.4, from: 1.6 },
    // terrace shelves between the lanes (flattened near lanes / pads)
    ridges: [[-30, -44, 16, 6, 4], [16, -42, 14, 5, 3.5], [-44, 44, 14, 6, 4], [8, 44, 16, 5, 3.5], [-58, -4, 6, 8, 3]],
    water: {
      pools: [[-30, -2, 8, 5, 1.3], [12, -4, 5, 4, 1.1]],
      channels: [],
      shallow: 0x5cc8b8, deep: 0x1a7a80, foam: 0xf6fff4, level: 0.14,
    },
    green: {
      grass: 0x4f8a3c, grass2: 0x76b052, wet: 0xe8dcc0, reach: 18,
      patches: [
        [-30, -2, 24], [12, -4, 18], [-52, 0, 14], [-30, 32, 14], [22, 34, 12], [-6, -40, 14], [40, -30, 12], [40, 30, 12],
        [-56, -36, 12], [-56, 38, 12], [0, 12, 10], [24, -14, 10],
      ],
    },
  },
  sky: { zenith: 0x5a9cc0, horizon: 0xffd9a8, ground: 0x9aa070, sunCol: 0xffd8a0, storm: [0.6, 0.62, 0.5], moons: 0.3 },
  fog: 0xd8e0c4,
  fogStorm: 0xaeb692,
  sun: { color: 0xffc890, elevation: 28, azimuth: 250, intensity: 3.0 },
  hemi: { sky: 0xa8d0e8, ground: 0x5f7a3a, intensity: 0.66 },
  weather: { color: 0xe8e6c8, storm: 0xc6c49c },
  props: {
    rocks: 90, rockColor: 0xd8c8a4, rockBig: 0.9, ruins: false,
    flora: [
      { kind: 'grass', count: 1600, where: 'patches', scale: [0.8, 1.4], colors: [0x4f8a3c, 0x76b052, 0x5f9a44, 0x8cbf5a] },
      { kind: 'moss', count: 120, where: 'patches', scale: [1.0, 1.8], colors: [0x4f8a3c, 0x5f9a44, 0x3f7a30] },
      { kind: 'reed', count: 200, where: 'water', scale: [0.8, 1.3], colors: [0x76a04a, 0x8ab458, 0x679444] },
      { kind: 'palm', count: 22, where: 'water', scale: [0.9, 1.3], colors: [0x4f8f3a, 0x5fa044, 0x3f7a30] },
      { kind: 'palm', count: 8, where: 'patches', scale: [1.0, 1.4], colors: [0x4f8f3a, 0x5a9440] },
      { kind: 'acacia', count: 18, where: 'patches', scale: [0.9, 1.3], colors: [0x5f8a34, 0x6e9a3e, 0x567a2e] },
      { kind: 'scrub', count: 60, where: 'any', scale: [0.7, 1.2], colors: [0x5f8a3c, 0x6e9a46, 0x7a9a4e] },
    ],
  },
};
