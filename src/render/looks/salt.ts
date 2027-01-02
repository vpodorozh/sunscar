// Mirror Flats (CAMPAIGN §3.4): high noon on a white salt pan. The crust breaks into pale polygons with bright raised
// rims (the glass-plate pass, tuned matte), lanes are trodden tan, a teal brine pool sits at the centre with salt grass
// and reeds at its rim. Near-vertical sun, thin pale haze, deep blue zenith. Exposure and bloom are pulled back so the
// white ground and the beam never clip (release 1.2.0 bloom cap).
import type { Look } from './index';

export const SALT_LOOK: Look = {
  id: 'salt',
  terrain: {
    sandLit: 0xe6dfcf, sandShadow: 0xbfb49c, lane: 0xa08c6c, laneDark: 0x806c50, edge: 0x7e705a, plaza: 0xb8ac94,
    duneAmp: 0.16, edgeRamp: 6, ripple: 0.1, roughness: 0.86,
    glass: { color: 0xc6bba2, color2: 0xa8c4be, crack: 0xfffefa, scale: 0.085, threshold: 0.42, roughness: 0.38 },
    water: {
      pools: [[8, 0, 7, 4, 1.1]],
      channels: [],
      shallow: 0x7fd8c8, deep: 0x1f8f88, foam: 0xf4fffb, level: 0.1,
    },
    green: {
      grass: 0x8fae5a, grass2: 0xa6bf6c, wet: 0xd6d0bc, reach: 5,
      patches: [[8, 0, 11], [-55, -38, 9], [42, -32, 8], [-34, 38, 8], [30, 36, 7], [-60, 4, 7], [-4, 42, 6]],
    },
  },
  sky: { zenith: 0x4f9fd0, horizon: 0xf2ead8, ground: 0xe6dcc6, sunCol: 0xfff8ea, storm: [0.86, 0.8, 0.7], moons: 0.15 },
  fog: 0xdfe4e6,
  fogStorm: 0xd3c8ae,
  sun: { color: 0xfff4e0, elevation: 72, azimuth: -20, intensity: 3.4 },
  hemi: { sky: 0xbcd6ff, ground: 0xdcd2bc, intensity: 0.5 },
  weather: { color: 0xf6f0e2, storm: 0xe2d6bc },
  post: { bloomThreshold: 2.2, bloomStrength: 0.6, bloomCap: 2.6, exposure: 0.84, knee: 1.1, headroom: 2.0, stormFog: 0.5 },
  props: {
    rocks: 44, rockColor: 0xd2c8b2, rockBig: 0.6, ruins: false,
    mesas: { count: 6, color: 0xd9cfb8, band: 0xbdb096 },
    flora: [
      { kind: 'grass', count: 700, where: 'patches', scale: [0.7, 1.2], colors: [0x8fae5a, 0xa6bf6c, 0x7f9e4e, 0xb8c47a] },
      { kind: 'reed', count: 160, where: 'water', scale: [0.8, 1.25], colors: [0x8fae5a, 0x9fb85e, 0x7a9a48] },
      { kind: 'scrub', count: 80, where: 'any', scale: [0.6, 1.1], colors: [0x9aa46a, 0xa8ae78, 0x8c9a5e, 0xb4b088] },
      { kind: 'palm', count: 6, where: 'water', scale: [0.9, 1.2], colors: [0x5f9a44, 0x6fa84c] },
    ],
  },
};
