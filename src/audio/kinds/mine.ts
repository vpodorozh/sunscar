// Mine Layer sounds — RESERVED STUB (P3-0, placeholder = bomblet). P3-B owns this file.
import * as S from '../synth';
import type { ProjectileSfx, TurretSfx } from './types';

export const MINE_SFX: TurretSfx = {};
export const MINE_CHARGE_SFX: ProjectileSfx = { explode: (e, p) => S.bomblet(e, p) };
