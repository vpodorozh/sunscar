// Mirage Hollow (MAPS2 §5.1): a dawn oasis valley. Green first, desert second: grass from the spring pool to the dune
// line, date palms and reeds at the water, umbrella acacias and scrub on the slopes; a warm low sun from the east.
import type { Look } from './index';

export const OASIS: Look = {
  id: 'oasis',
  terrain: {
    sandLit: 0xe0bb84, sandShadow: 0xa57a4f, lane: 0x7a5a3c, laneDark: 0x5e4430, edge: 0x4a3626, plaza: 0x9a7e5c,
    duneAmp: 0.55, edgeRamp: 10, ripple: 0.18, roughness: 0.92,
    water: {
      pools: [[-12, 0, 13, 8, 1.6]],
      channels: [
        { pts: [[-12, -46], [-11, -30], [-13, -18], [-12, -8]], half: 2.5, depth: 1.0, mud: false },
        { pts: [[-12, 8], [-13, 20], [-11, 32], [-12, 46]], half: 2.5, depth: 1.0, mud: false },
      ],
      shallow: 0x4fb4a8, deep: 0x17606a, foam: 0xeafff6, level: 0.12,
    },
    green: {
      grass: 0x6fa04a, grass2: 0x8cbf5a, wet: 0x4d6e3a, reach: 16,
      patches: [[-12, 0, 30], [-44, -4, 16], [-40, 36, 14], [-46, -38, 14], [16, -4, 14], [14, 30, 12], [36, 24, 10], [40, -26, 10], [-24, -40, 12]],
    },
  },
  sky: { zenith: 0x5fa7c4, horizon: 0xffc9a0, ground: 0xc9b27a, sunCol: 0xffe0b0, storm: [0.62, 0.6, 0.5], moons: 0.35 },
  fog: 0xf3cfae,
  fogStorm: 0xc9a27a,
  sun: { color: 0xffd2a0, elevation: 18, azimuth: 110, intensity: 3.1 },
  hemi: { sky: 0x9fd0ff, ground: 0x6f8a4a, intensity: 0.62 },
  weather: { color: 0xf6dcb4, storm: 0xe0c090 },
  props: {
    rocks: 70, rockColor: 0x9c8466, rockBig: 0.9, ruins: false,
    flora: [
      { kind: 'grass', count: 1400, where: 'patches', scale: [0.8, 1.4], colors: [0x6fa04a, 0x8cbf5a, 0x5c8f3c, 0xa4c86a] },
      { kind: 'reed', count: 180, where: 'water', scale: [0.8, 1.3], colors: [0x7fae4a, 0x94b85a, 0x6b9440] },
      { kind: 'palm', count: 40, where: 'water', scale: [0.85, 1.25], colors: [0x4f8f3a, 0x5fa044, 0x3f7a30] },
      { kind: 'palm', count: 14, where: 'edge', scale: [1.0, 1.5], colors: [0x4f8f3a, 0x5a9440] },
      { kind: 'acacia', count: 16, where: 'patches', scale: [0.9, 1.3], colors: [0x6f8a3a, 0x7e9a42, 0x5f7a30] },
      { kind: 'scrub', count: 90, where: 'any', scale: [0.7, 1.3], colors: [0x6a8a3e, 0x7a9a48, 0x8a9a52, 0x5a7a36] },
    ],
  },
};
