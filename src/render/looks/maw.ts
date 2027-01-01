// Twin Maw: a rust-red canyon split by a rock spine; low evening sun throws long shadows; striated walls, mesas on the
// horizon and fang spires flanking both lane mouths.
import type { Look } from './index';

export const MAW: Look = {
  id: 'maw',
  terrain: {
    sandLit: 0xcc7f50, sandShadow: 0x6e3726, lane: 0x5c2e20, laneDark: 0x42201a, edge: 0xf2b27c, plaza: 0x8f624a,
    duneAmp: 1.15, edgeRamp: 15, ripple: 0.36, roughness: 0.95,
    strata: { a: 0xa9552f, b: 0xe3a06a, period: 2.6, from: 2.2 },
    // the spine between the flanks (north and south of the fortress)
    ridges: [[0, -34, 8, 14, 8], [0, 34, 8, 14, 8], [-2, -46, 16, 8, 10], [2, 46, 16, 8, 10]],
  },
  sky: { zenith: 0x1e1534, horizon: 0xf27b3e, ground: 0xb86c46, sunCol: 0xffb272, storm: [0.5, 0.22, 0.12], moons: 1.3 },
  fog: 0xbb6e48,
  fogStorm: 0xc27650,
  sun: { color: 0xffb884, elevation: 31, azimuth: -62 },
  hemi: { sky: 0x9a8cff, ground: 0xa8542f, intensity: 0.5 },
  weather: { color: 0xeeaa78, storm: 0xe08a58 },
  bossTint: [1.1, 1.2, 1.45],
  props: {
    rocks: 200, rockColor: 0x7a3e2c, rockBig: 1.3, ruins: false,
    fangs: { count: 38, color: 0x8c4a34, tip: 0xff5a2a },
    mesas: { count: 10, color: 0x9a5034, band: 0xd18a5a },
  },
};
