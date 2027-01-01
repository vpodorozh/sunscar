// First-run opening preset (roadmap 1.4, PHASE1 P1-B). Entered only via `GameConfig.opening === 'firstRun'` with
// `startWave` 1; absent, the game is byte-for-byte today's game. "Power first": a short countdown, two free turrets,
// and a dense, fragile swarm they shred while the player learns to fire the cannon.
import type { TurretType, WaveDef } from '../types';

export const OPENING = {
  /** Pre-game countdown (s) instead of PREGAME_COUNTDOWN. */
  countdown: 3,
  /** Pre-built turrets [padId, type] on The Scar; free (spent 0, sell for 0), no `build` events. Phase 2 moves to MapDef.opening. */
  turrets: [[17, 'pulse'], [15, 'pulse']] as [number, TurretType][],
  /**
   * Wave 1 replacement: 24 scuttlers alternating lanes A/B over 6 s (both lanes merge in front of the pads). They
   * surface part-way down each lane (~3 s of walking from the free turrets' range) instead of at the map edge, so
   * the action starts right after the countdown rather than ~15 s in.
   */
  wave1: {
    groups: [{ type: 'scuttler', count: 24, interval: 0.25, delay: 0, lanes: ['A', 'B'], startDist: { A: 90, B: 66 } }],
    storm: false,
  } as WaveDef,
};
