// Rail Driver sounds — RESERVED STUB (P3-0, placeholder = Sun Lance shot). P3-B owns this file.
import * as S from '../synth';
import type { ProjectileSfx, TurretSfx } from './types';

export const RAIL_SFX: TurretSfx = { fire: (e, p) => S.lanceShot(e, p, false) };
export const RAIL_STRIP_SFX: ProjectileSfx = {};
