// The Scar's look: phase-1/2 values, verbatim (render/palette.ts C, terrain.ts, world.ts, sky.ts, weather.ts, props.ts).
import { C } from '../palette';
import type { Look } from './index';

export const SCAR_LOOK: Look = {
  id: 'scar',
  terrain: {
    sandLit: C.sandLit, sandShadow: C.sandShadow, lane: C.lane, laneDark: 0x7c5034, edge: 0x5a3a24, plaza: 0x9a7a58,
    duneAmp: 1, edgeRamp: 9, ripple: 0.32, roughness: 0.93,
  },
  sky: { zenith: C.skyZenith, horizon: C.skyHorizon, ground: 0xd8a06a, sunCol: 0xffd9a0, storm: [0.78, 0.55, 0.36], moons: 1 },
  fog: C.fog,
  fogStorm: 0xc48a52,
  sun: { color: C.sun, elevation: 38, azimuth: -35 },
  hemi: { sky: 0x8fb4ff, ground: 0xc98a55, intensity: 0.55 },
  weather: { color: 0xf2c48a, storm: 0xf2c48a },
  props: { rocks: 150, rockColor: C.rock, rockBig: 1, ruins: true },
};
