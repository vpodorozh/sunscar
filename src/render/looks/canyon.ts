// Veinfall (CAMPAIGN §3.4): a red canyon at golden hour. Banded red rock walls, dark lanes, a low sun from the west
// throwing long shadows; a spring pool beside the merge with a stream down to the south edge (a ford on lane A),
// juniper green and grass around the water, agave-like cacti on the slopes and amber Solite crystals in the rock.
// OWNER: package D.
import { VEINFALL_SPRING } from '../../sim/data/maps/veinfall';
import type { Look } from './index';

const S = VEINFALL_SPRING;

export const CANYON_LOOK: Look = {
  id: 'canyon',
  terrain: {
    sandLit: 0xc8744e, sandShadow: 0x7a3424, lane: 0x4e2619, laneDark: 0x361a12, edge: 0xe7a070, plaza: 0x8c5a44,
    duneAmp: 0.9, edgeRamp: 16, ripple: 0.3, roughness: 0.94,
    strata: { a: 0xb5533a, b: 0xe09a6a, period: 2.3, from: 2.0 },
    // mesa shoulders between the lanes and along the rim (flattened near lanes and pads)
    ridges: [[-52, -38, 10, 5, 7], [-8, -40, 12, 4, 8], [40, -38, 14, 6, 9], [40, 36, 14, 6, 9], [-30, 40, 12, 4, 7], [-60, 0, 4, 10, 6]],
    water: {
      pools: [[S.x, S.z, S.rx, S.rz, 1.2]],
      channels: [{ pts: [[S.x, S.z + 4], [15, 14], [15.5, 24], [14, 34], [13, 46]], half: 1.6, depth: 0.7, mud: false }],
      shallow: 0x3fa09a, deep: 0x17525a, foam: 0xf6efe0, level: 0.12,
    },
    green: {
      grass: 0x5e9a3a, grass2: 0x7cb04a, wet: 0x4a4228, reach: 9,
      patches: [[S.x, S.z, 11], [15, 30, 8], [-6, 36, 8], [-48, 36, 9], [-46, -28, 8], [22, -40, 8], [-12, -32, 7]],
    },
  },
  sky: { zenith: 0x3b5f9a, horizon: 0xff9e6a, ground: 0xb8623e, sunCol: 0xffb07a, storm: [0.55, 0.28, 0.16], moons: 0.5 },
  fog: 0xc9765a,
  fogStorm: 0xb0603f,
  sun: { color: 0xff9a5a, elevation: 14, azimuth: -70, intensity: 3.3 },
  hemi: { sky: 0x8fa8e0, ground: 0xa8542f, intensity: 0.66 },
  weather: { color: 0xf0b088, storm: 0xe09060 },
  bossTint: [1.1, 1.2, 1.45],
  // golden hour over red rock: keep the amber seams and the sun-lit walls below the bloom threshold; red storm dust
  // washes the low sun out, so storms keep less fog and a sun floor (as the Wadi)
  post: { bloomThreshold: 1.9, bloomStrength: 0.75, bloomCap: 2.6, knee: 1.2, headroom: 2.2, stormFog: 0.45, stormSun: 1.8 },
  props: {
    rocks: 170, rockColor: 0x8a4430, rockBig: 1.25, ruins: false,
    mesas: { count: 9, color: 0x9a4a30, band: 0xd8905e },
    flora: [
      { kind: 'grass', count: 300, where: 'patches', scale: [0.9, 1.4], colors: [0x5e9a3a, 0x7cb04a, 0x6aa444] },
      { kind: 'acacia', count: 16, where: 'patches', scale: [0.9, 1.3], colors: [0x4e6b3a, 0x5a7a42, 0x466234] }, // juniper
      { kind: 'scrub', count: 140, where: 'any', scale: [0.7, 1.3], colors: [0x4e6b3a, 0x6a7a44, 0x8a7a4e, 0x5a6a3a] },
      { kind: 'cactus', count: 30, where: 'lanes', scale: [0.8, 1.2], colors: [0x5a7a58, 0x4f6e52, 0x6a845e] }, // agave
      { kind: 'crystal', count: 90, where: 'edge', scale: [0.7, 1.5], colors: [0xffb43c, 0xffc860, 0xff9a2a], glow: 1.0 },
    ],
  },
};
