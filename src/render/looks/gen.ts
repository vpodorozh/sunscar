// Uncharted (P4-F, generated maps): pale ash-and-ochre dunes under a cold violet dusk, low sun from the south-west so
// every switchback throws a shadow; scattered mesas and a few ruins mark ground nobody has mapped. No ridges: the
// layout changes per seed, so the look adds nothing that could sit on a lane.
import type { Look } from './index';

export const GEN_LOOK: Look = {
  id: 'gen',
  terrain: {
    sandLit: 0xd9bf94, sandShadow: 0x7d6656, lane: 0x6f5443, laneDark: 0x553e33, edge: 0x4a3a34, plaza: 0x9a8472,
    duneAmp: 0.8, edgeRamp: 11, ripple: 0.38, roughness: 0.94,
    strata: { a: 0x8d6f5c, b: 0xc9a883, period: 2.2, from: 3 },
  },
  sky: { zenith: 0x27284f, horizon: 0xe3a98a, ground: 0xb89478, sunCol: 0xffd0a8, storm: [0.6, 0.5, 0.52], moons: 1.5 },
  fog: 0xbfa08e,
  fogStorm: 0xa98c80,
  sun: { color: 0xffd6b4, elevation: 30, azimuth: -55 },
  hemi: { sky: 0x9ea6ff, ground: 0xb08a6c, intensity: 0.56 },
  weather: { color: 0xe8d2bc, storm: 0xd2b8a6 },
  props: {
    rocks: 130, rockColor: 0x6e5a52, rockBig: 1.1, ruins: true,
    mesas: { count: 8, color: 0x85685a, band: 0xc3a285 },
  },
};
