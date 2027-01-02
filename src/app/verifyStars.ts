// Replay verification with campaign stars (CAMPAIGN §4.5): a verified mission replay also reports the stars its
// re-simulated final state earns, `missionStars(runReplay(replay).state)`. Pure; used by the verification worker and
// by its main-thread fallback (features/replay.ts). Kept apart from app/campaign.ts so the worker bundle stays sim-only.
import { missionStars } from '../sim/mission';
import { runReplay, validateReplay, verifyReplay, type VerifyResult } from '../sim/replay';

export type VerifyOutcome = VerifyResult & { stars?: 0 | 1 | 2 | 3 };

export function verifyWithStars(input: unknown): VerifyOutcome {
  const v = verifyReplay(input);
  if (v.status !== 'verified') return v;
  const r = validateReplay(input);
  if (r?.config.mission === undefined) return v;
  return { ...v, stars: missionStars(runReplay(r).state) };
}
