// Nightbloom (MAPS2 §5.1): a gorge at blue hour. Moonlit slate rock, a deep-blue sky with stars and a thin magenta
// band at the horizon; night-blooming cacti with glowing flowers, glowing moss and green crystals. Enemy colours get
// a lift (unitLift) so bodies and health bars read at least as well as on Twin Maw.
import type { Look } from './index';

export const BLOOM: Look = {
  id: 'bloom',
  terrain: {
    sandLit: 0x505a74, sandShadow: 0x1a1e2e, lane: 0x282c3e, laneDark: 0x15182a, edge: 0x5a7ab0, plaza: 0x3a4060,
    duneAmp: 0.9, edgeRamp: 18, ripple: 0.26, roughness: 0.88,
    strata: { a: 0x343a52, b: 0x4c5470, period: 2.4, from: 2.0 },
    // gorge walls between the branches and along the rim
    ridges: [[-28, -2, 8, 5, 5], [14, 0, 10, 4, 4], [-2, -36, 14, 6, 8], [-10, 38, 14, 6, 8], [40, -34, 10, 6, 7], [40, 30, 10, 6, 7]],
    green: {
      grass: 0x24503f, grass2: 0x2f6650, wet: 0x24304e, reach: 0,
      patches: [[-24, -2, 10], [12, 2, 8], [-52, -28, 10], [-52, 26, 10], [20, 36, 10], [24, -40, 10], [-2, 30, 8], [-10, -36, 8]],
    },
  },
  sky: {
    zenith: 0x0b1030, horizon: 0x3a5a8a, ground: 0x1e2a44, sunCol: 0x9db8ff, storm: [0.18, 0.2, 0.32], moons: 2, stars: 1,
    band: 0xc04a9a, bandK: 0.35,
  },
  fog: 0x1c2444,
  fogStorm: 0x262e50,
  sun: { color: 0xc4ccee, elevation: 34, azimuth: -55, intensity: 2.0 },
  hemi: { sky: 0x747aa8, ground: 0x1e3030, intensity: 0.72 },
  weather: { color: 0x8aa0d0, storm: 0x7a8ac0 },
  unitLift: [1.25, 1.2, 1.15],
  bossTint: [1.2, 1.25, 1.4],
  // S2: a dark scene full of emissives blooms easily: gentler bloom, a lower per-pixel cap and an earlier shoulder
  post: { bloomStrength: 0.7, bloomCap: 2.4, knee: 1.15, headroom: 2.2 },
  props: {
    rocks: 160, rockColor: 0x3a4666, rockBig: 1.3, ruins: false,
    flora: [
      { kind: 'grass', count: 500, where: 'patches', scale: [0.7, 1.2], colors: [0x24503f, 0x2f6650, 0x2a4a5a] },
      { kind: 'moss', count: 50, where: 'patches', scale: [0.6, 1.0], colors: [0x1f8a5a, 0x2fbf7a, 0x27a06a], glow: 0.5 },
      { kind: 'crystal', count: 55, where: 'edge', scale: [0.8, 1.7], colors: [0x3dffa0, 0x5affc0, 0x9a8aff], glow: 1.0 },
      { kind: 'bloomCactus', count: 40, where: 'lanes', scale: [0.9, 1.3], colors: [0x2f5a4a, 0x3a6a52], glow: 1.0 },
      { kind: 'scrub', count: 60, where: 'any', scale: [0.7, 1.2], colors: [0x2a4a44, 0x34584a, 0x3a4a5a] },
    ],
  },
};
