// Mine Layer definition (PHASE3 §P3-B). After `mines.idleDelay` s with no ground target in range it lobs mines onto
// lane points in range, one per `seedInterval`, at most `cap` live per turret. A mine detonates when a ground enemy
// comes within `trigger`; every armed mine within `chainRadius` of a blast goes off a beat later with
// damage × (1 + chainBonus × depth). Cluster Field: more, smaller mines. Tremor Charge: detonations force a burrowed
// boss within `tremorRadius` to surface (BossBehavior.forceSurface), and Tremor mines feel a burrowed boss pass.
// Behaviour: sim/kinds/turrets/mine.ts, sim/kinds/projectiles/mine.ts.
import type { TurretDef } from '../../types';

/** Lob time from the turret to the mine's lane spot (s); a mine in flight is not armed. */
export const MINE_ARM_TIME = 0.5;
/** Delay between a blast and each mine it sets off (s): chains ripple instead of popping in one frame. */
export const MINE_CHAIN_FUSE = 0.12;
/** Chain bonus stops growing after this many links. */
export const MINE_CHAIN_MAX_DEPTH = 4;
/** Candidate spots sampled per seed; the one farthest from existing mines wins (even coverage). */
export const MINE_SEED_TRIES = 4;
/** Lane sample spacing (world units) for seed spots. */
export const MINE_LANE_STEP = 1.5;
/** Lateral scatter across the lane, as a fraction of the lane width (±). */
export const MINE_LATERAL = 0.3;

export const MINE: TurretDef = {
  type: 'mine', available: true, botRole: 'area', name: 'Mine Layer', hotkey: 8, canHitAir: false, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'seed',
  levels: [
    { cost: 150, damage: 60, rate: 1, range: 14, splash: 3, mines: { cap: 4, trigger: 1.6, idleDelay: 1, seedInterval: 0.8, chainRadius: 5, chainBonus: 0.25 } },
    { cost: 120, damage: 90, rate: 1, range: 15, splash: 3.2, mines: { cap: 5, trigger: 1.6, idleDelay: 1, seedInterval: 0.7, chainRadius: 5, chainBonus: 0.25 } },
    { cost: 200, damage: 130, rate: 1, range: 16, splash: 3.4, mines: { cap: 6, trigger: 1.6, idleDelay: 1, seedInterval: 0.6, chainRadius: 5.5, chainBonus: 0.3 } },
  ],
  branches: {
    A: { cost: 360, damage: 75, rate: 1, range: 17, splash: 2.6, mines: { cap: 14, trigger: 1.4, idleDelay: 1, seedInterval: 0.3, chainRadius: 4.5, chainBonus: 0.35 } },
    B: { cost: 360, damage: 220, rate: 1, range: 16, splash: 4.2, tremorRadius: 9, mines: { cap: 5, trigger: 1.8, idleDelay: 1, seedInterval: 0.7, chainRadius: 6, chainBonus: 0.3 } },
  },
  branchNames: { A: 'Cluster Field', B: 'Tremor Charge' },
  branchBlurb: { A: 'small mines, fast seeding', B: 'heavy seismic charges' },
};
