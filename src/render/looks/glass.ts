// Glasspan: a bleached pan of sand fused into glass plates by old heat. Flat and bright, high sun, pale haze; smoky
// teal and amber glass that catches the light, shard clusters and lightning-fused spires instead of ruins.
import type { Look } from './index';

export const GLASS: Look = {
  id: 'glass',
  terrain: {
    sandLit: 0xedcd9e, sandShadow: 0xb3875f, lane: 0xa37650, laneDark: 0x87603f, edge: 0x6a4a32, plaza: 0xb39878,
    duneAmp: 0.28, edgeRamp: 7, ripple: 0.22, roughness: 0.9,
    glass: { color: 0x7fb4b0, color2: 0xd09a5c, crack: 0xfff4de, scale: 0.055, threshold: 0.6, roughness: 0.22 },
  },
  sky: { zenith: 0x35527c, horizon: 0xf9dfb2, ground: 0xe6c79a, sunCol: 0xfff2d6, storm: [0.82, 0.68, 0.5], moons: 0.6 },
  fog: 0xe5c89e,
  fogStorm: 0xcfae86,
  sun: { color: 0xfff1dc, elevation: 54, azimuth: -18 },
  hemi: { sky: 0xa9c8ff, ground: 0xdab27c, intensity: 0.62 },
  weather: { color: 0xfce6c4, storm: 0xf4d8ae },
  // S2: bright sand and glossy glass plates sit near the bloom threshold: raise it, soften bloom and exposure
  post: { bloomThreshold: 2.1, bloomStrength: 0.7, bloomCap: 2.6, exposure: 0.96, knee: 1.2, headroom: 2.2 },
  props: {
    rocks: 60, rockColor: 0x9a7a62, rockBig: 0.7, ruins: false,
    shards: { count: 120, colors: [0x4f8d94, 0x2f5c63, 0xb27a3e, 0x6fa7a8], glow: 0x9ff3ff },
    spires: { count: 9, color: 0x5d7f80, tip: 0x7df3ff },
  },
};
