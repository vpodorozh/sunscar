// Campaign logic over the `campaign` slice (docs/tech/CAMPAIGN.md §5.2). Pure: no DOM, no profile access. OWNER:
// package A (signatures frozen in P0; P0 bodies are complete for the rules of §1.1, §1.2 and §1.4).
import { CAMPAIGN_MAPS } from './arsenal';
import { FINAL_MISSION, MISSIONS } from '../sim/data/missions';
import { MISSION_IDS, type MissionId } from '../sim/ids';
import type { CampaignData } from './slices/campaign';

/** Cores per first-time star and for the completion (§1.4). */
export const CAMPAIGN_CORES = { star: 10, done: 50 } as const;
/** Stars in the whole campaign (three per mission). */
export const MAX_STARS = MISSION_IDS.length * 3;

/** Stars of the best run of a mission (0 = never won). */
export const starsOf = (d: Readonly<CampaignData>, id: MissionId): number => d.best[id]?.stars ?? 0;

/** §1.1: mission 1 is open; a mission opens when the one before it (MissionDef.after) has at least one star. */
export function missionOpen(d: Readonly<CampaignData>, id: MissionId): boolean {
  const after = MISSIONS[id]?.after;
  if (after === undefined) return false;
  return after === null || starsOf(d, after) > 0;
}

export function totalStars(d: Readonly<CampaignData>): number {
  let n = 0;
  for (const id of MISSION_IDS) n += starsOf(d, id);
  return n;
}

/**
 * The mission NEXT plays after `after` (null = from the start): the first open main mission after it in campaign order
 * that has no star yet, else the first open one after it, else null (after mission 9 and after the side mission the
 * result screen opens the campaign screen instead).
 */
export function nextMission(d: Readonly<CampaignData>, after: MissionId | null): MissionId | null {
  if (after !== null && (after === FINAL_MISSION || MISSIONS[after]?.side)) return null;
  const main = MISSION_IDS.filter((id) => !MISSIONS[id].side);
  const from = after === null ? 0 : main.indexOf(after) + 1;
  const rest = main.slice(Math.max(0, from)).filter((id) => missionOpen(d, id));
  return rest.find((id) => starsOf(d, id) === 0) ?? rest[0] ?? null;
}

export interface MergeOutcome {
  /** The data to store (a new object; `d` is not mutated). */
  data: CampaignData;
  /** Cores owed for stars earned for the first time on this mission. */
  cores: number;
  /** First win of this mission. */
  first: boolean;
  /** The best result improved (stars up, or a tie with a new goal mask). */
  improved: boolean;
}

/**
 * Merge one finished run (§1.2): the best star count is kept; on a tie the later run's goal mask replaces the old one.
 * Cores are owed once per star per mission (tracked in `paid`, so replays of the same result pay nothing).
 */
export function mergeResult(d: Readonly<CampaignData>, id: MissionId, stars: number, mask: number): MergeOutcome {
  const s = Math.max(0, Math.min(3, Math.floor(stars)));
  const data: CampaignData = { ...d, best: { ...d.best }, paid: { ...d.paid } };
  const prev = d.best[id];
  const first = s > 0 && !prev;
  let improved = false;
  if (s > 0 && (!prev || s >= prev.stars)) {
    improved = !prev || s > prev.stars || (mask & 3) !== prev.mask;
    data.best[id] = { stars: s as 1 | 2 | 3, mask: mask & 3 };
  }
  const best = data.best[id]?.stars ?? 0;
  const paid = d.paid[id] ?? 0;
  const owed = Math.max(0, best - paid);
  if (owed > 0) data.paid[id] = best;
  return { data, cores: owed * CAMPAIGN_CORES.star, first, improved };
}

/** Arsenal unlock ids the profile must hold (§3.5 grants and boot repair): the three maps and VERDANT after mission 9, SOLSTICE at 30 stars. */
export function campaignGrants(d: Readonly<CampaignData>): string[] {
  const out: string[] = [];
  if (d.done || starsOf(d, FINAL_MISSION) > 0) out.push(...CAMPAIGN_MAPS, 'verdant');
  if (d.all || totalStars(d) >= MAX_STARS) out.push('solstice');
  return out;
}

/** Feats progress keys fed from the campaign (and medals) slices (CAMPAIGN §5.4). */
export type CampaignProgress = Record<'campStars' | 'campDone' | 'campSide' | 'campLast3' | 'campMaps', number>;

/**
 * The campaign numbers the six campaign feats read: stars, mission 9 won, a side mission won, three stars on mission 9,
 * and how many reward maps hold a medal in any cell (`cells` = the medals slice cells, keys `${map}:${len}:${diff}`).
 */
export function campaignProgress(d: Readonly<CampaignData>, cells: Readonly<Record<string, unknown>>): CampaignProgress {
  const medalled = new Set(Object.keys(cells).filter((k) => cells[k]).map((k) => k.split(':')[0]));
  return {
    campStars: totalStars(d),
    campDone: d.done || starsOf(d, FINAL_MISSION) > 0 ? 1 : 0,
    campSide: MISSION_IDS.some((id) => MISSIONS[id].side && starsOf(d, id) > 0) ? 1 : 0,
    campLast3: starsOf(d, FINAL_MISSION) === 3 ? 1 : 0,
    campMaps: CAMPAIGN_MAPS.filter((id) => medalled.has(id)).length,
  };
}

/**
 * Finish a mission run's bookkeeping on top of mergeResult (§1.4): the completion reward (mission 9 won: `done`, 50
 * Cores) and the all-stars flag. Returns the data to store, the Cores owed in all and whether the campaign was
 * completed by this run. Pure; paid once: a later win of mission 9 finds `done` already set.
 */
export function settleMission(d: Readonly<CampaignData>, id: MissionId, stars: number, mask: number): MergeOutcome & { completed: boolean } {
  const m = mergeResult(d, id, stars, mask);
  const data = m.data;
  let cores = m.cores;
  let completed = false;
  if (id === FINAL_MISSION && stars > 0 && !data.done) { data.done = true; cores += CAMPAIGN_CORES.done; completed = true; }
  if (!data.all && totalStars(data) >= MAX_STARS) data.all = true;
  return { ...m, data, cores, completed };
}
