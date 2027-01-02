// `campaign` slice (docs/tech/CAMPAIGN.md §5.1) — contract frozen in P0; logic in src/app/campaign.ts (package A).
// Profile export / import and Steam Cloud carry it with the rest of the profile. Every field is validated on load and
// import: unknown mission ids are dropped, numbers are integers clamped to their range.
import { MISSION_IDS, isMissionId, type MissionId } from '../../sim/ids';
import { sharedSlice } from './define';
import { isObj } from './sanitize';

export interface CampaignBest { stars: 1 | 2 | 3; mask: number }

export interface CampaignData {
  /** Best result per mission: stars 1–3 and the goals met in that run (bit 0 = goal A, bit 1 = goal B). */
  best: Partial<Record<MissionId, CampaignBest>>;
  /** Stars already paid in Cores per mission (0–3). */
  paid: Partial<Record<MissionId, number>>;
  /** Completion reward paid (maps, VERDANT, 50 Cores). */
  done: boolean;
  /** SOLSTICE granted. */
  all: boolean;
  /** Last mission opened on the campaign screen. */
  last: MissionId | null;
}

export const CAMPAIGN_VERSION = 1;

export const defaultCampaign = (): CampaignData => ({ best: {}, paid: {}, done: false, all: false, last: null });

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/** Repair stored / imported data: drop unknown ids and malformed entries, clamp numbers. Never throws. */
export function sanitizeCampaign(v: unknown): CampaignData {
  const o = isObj(v) ? v : {};
  const d = defaultCampaign();
  const best = isObj(o.best) ? o.best : {};
  const paid = isObj(o.paid) ? o.paid : {};
  for (const id of MISSION_IDS) {
    const b = best[id];
    if (isObj(b) && isInt(b.stars, 1, 3)) d.best[id] = { stars: b.stars as 1 | 2 | 3, mask: isInt(b.mask, 0, 3) ? b.mask : 0 };
    const p = paid[id];
    if (typeof p === 'number' && Number.isFinite(p)) {
      const n = Math.min(3, Math.max(0, Math.round(p)));
      if (n > 0) d.paid[id] = n;
    }
  }
  d.done = o.done === true;
  d.all = o.all === true;
  d.last = isMissionId(o.last) ? o.last : null;
  return d;
}

export const campaignSlice = sharedSlice<CampaignData>({
  key: 'campaign',
  version: CAMPAIGN_VERSION,
  defaults: defaultCampaign,
  sanitize: (v) => sanitizeCampaign(v),
});
