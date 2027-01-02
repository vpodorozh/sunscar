// CAMPAIGN package A (docs/tech/CAMPAIGN.md §8 "campaign.test.ts"): unlock graph, NEXT, mergeResult / settleMission
// (upgrade only, Cores once per star, completion once), grants and boot repair, sanitize, the medals / bests / feats
// guards, campaign feats and their progress, share text, verified stars of a mission replay, BEAT IT of a mission.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_MAPS, grantUnlock, buyUnlock, UNLOCKS } from '../../src/app/arsenal';
import { createBus } from '../../src/app/bus';
import {
  CAMPAIGN_CORES, MAX_STARS, campaignGrants, campaignProgress, mergeResult, missionOpen, nextMission, settleMission, totalStars,
} from '../../src/app/campaign';
import { evaluateFeats, lifetimeOf, withCampaignProgress, type EvalInput } from '../../src/app/feats';
import { runKey } from '../../src/app/features/bests';
import { beatLayer, cleanResult } from '../../src/app/features/replay';
import { createProfile } from '../../src/app/profile';
import { shareText, starStrip } from '../../src/app/share';
import { arsenalSlice } from '../../src/app/slices/arsenal';
import { defaultCampaign, sanitizeCampaign, type CampaignData } from '../../src/app/slices/campaign';
import { medalEligible, runMedal } from '../../src/app/slices/medals';
import { resetStorageForTests } from '../../src/app/storage';
import { isUnlocked } from '../../src/app/unlocks';
import { verifyWithStars } from '../../src/app/verifyStars';
import { botTick, createBot } from '../../src/sim/bot';
import { emptyTally, FEATS } from '../../src/sim/data/feats';
import { FINAL_MISSION, MAIN_MISSIONS, MISSIONS } from '../../src/sim/data/missions';
import { MISSION_IDS, type MissionId } from '../../src/sim/ids';
import { missionConfig, missionStars } from '../../src/sim/mission';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf } from '../../src/sim/replay';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState, Turret } from '../../src/sim/types';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

beforeEach(() => { installStorage(new MemoryStorage()); resetStorageForTests(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); removeStorage(); });

const withStars = (stars: Partial<Record<MissionId, 1 | 2 | 3>>): CampaignData => {
  const d = defaultCampaign();
  for (const [id, s] of Object.entries(stars)) d.best[id as MissionId] = { stars: s, mask: s === 3 ? 3 : s === 2 ? 1 : 0 };
  return d;
};
const allStars = (n: 1 | 2 | 3): CampaignData => withStars(Object.fromEntries(MISSION_IDS.map((id) => [id, n])));

describe('unlock graph (§1.1)', () => {
  it('mission 1 is open, each main mission opens after one star on the one before, the side mission after mission 5', () => {
    const d = defaultCampaign();
    expect(MISSION_IDS.filter((id) => missionOpen(d, id))).toEqual(['m01']);
    const d2 = withStars({ m01: 1, m02: 1, m03: 1, m04: 1 });
    expect(MISSION_IDS.filter((id) => missionOpen(d2, id))).toEqual(['m01', 'm02', 'm03', 'm04', 'm05']);
    const d3 = withStars({ m01: 1, m02: 1, m03: 1, m04: 1, m05: 2 });
    expect(missionOpen(d3, 's01')).toBe(true);
    expect(missionOpen(d3, 'm06')).toBe(true);
    expect(missionOpen(d3, 'm07')).toBe(false);
  });
  it('the side mission blocks nothing: m06 → m09 open without it', () => {
    const d = withStars({ m01: 1, m02: 1, m03: 1, m04: 1, m05: 1, m06: 1, m07: 1, m08: 1 });
    expect(missionOpen(d, FINAL_MISSION)).toBe(true);
    expect(d.best.s01).toBeUndefined();
  });
  it('totalStars sums the best results; 30 in all', () => {
    expect(MAX_STARS).toBe(30);
    expect(totalStars(withStars({ m01: 3, m02: 1 }))).toBe(4);
    expect(totalStars(allStars(3))).toBe(30);
  });
});

describe('NEXT (§2.4)', () => {
  it('goes to the next open main mission without a star, skips the side mission', () => {
    expect(nextMission(withStars({ m01: 1 }), 'm01')).toBe('m02');
    expect(nextMission(withStars({ m01: 1, m02: 1, m03: 1, m04: 1, m05: 1 }), 'm05')).toBe('m06');
  });
  it('after a replayed mission it offers the first unplayed open mission after it, else the next one', () => {
    const d = withStars({ m01: 3, m02: 1, m03: 1 });
    expect(nextMission(d, 'm01')).toBe('m04');
    expect(nextMission(withStars({ m01: 3, m02: 3 }), 'm01')).toBe('m03');
  });
  it('nothing after mission 9 or after the side mission (the campaign screen opens instead)', () => {
    expect(nextMission(allStars(1), FINAL_MISSION)).toBeNull();
    expect(nextMission(allStars(1), 's01')).toBeNull();
  });
  it('a loss never opens the next mission', () => {
    expect(nextMission(defaultCampaign(), 'm01')).toBeNull();
  });
});

describe('mergeResult / settleMission (§1.2, §1.4)', () => {
  it('keeps the best star count; a tie takes the later goal mask; a worse run changes nothing', () => {
    let d = defaultCampaign();
    let m = mergeResult(d, 'm01', 2, 1);
    expect(m).toMatchObject({ cores: 20, first: true, improved: true });
    d = m.data;
    m = mergeResult(d, 'm01', 2, 2);
    expect(m).toMatchObject({ cores: 0, first: false, improved: true });
    expect(m.data.best.m01).toEqual({ stars: 2, mask: 2 });
    m = mergeResult(m.data, 'm01', 1, 0);
    expect(m).toMatchObject({ cores: 0, improved: false });
    expect(m.data.best.m01).toEqual({ stars: 2, mask: 2 });
    m = mergeResult(m.data, 'm01', 0, 0);
    expect(m.data.best.m01).toEqual({ stars: 2, mask: 2 });
  });
  it('Cores once per star per mission, across replays of the same result', () => {
    let d = defaultCampaign();
    let total = 0;
    for (const [stars, mask] of [[1, 0], [1, 0], [3, 3], [2, 1], [3, 3]] as const) {
      const m = mergeResult(d, 'm02', stars, mask);
      total += m.cores;
      d = m.data;
    }
    expect(total).toBe(3 * CAMPAIGN_CORES.star);
    expect(d.paid.m02).toBe(3);
  });
  it('does not mutate its input', () => {
    const d = defaultCampaign();
    mergeResult(d, 'm01', 3, 3);
    expect(d).toEqual(defaultCampaign());
  });
  it('a star already paid (imported `paid`) is not paid again', () => {
    const d = { ...defaultCampaign(), paid: { m01: 2 } };
    expect(mergeResult(d, 'm01', 3, 3).cores).toBe(CAMPAIGN_CORES.star);
  });
  it('completion: mission 9 won pays 50 Cores and sets done exactly once', () => {
    const d = withStars({ m01: 1, m02: 1, m03: 1, m04: 1, m05: 1, m06: 1, m07: 1, m08: 1 });
    const a = settleMission(d, FINAL_MISSION, 1, 0);
    expect(a).toMatchObject({ completed: true, cores: CAMPAIGN_CORES.star + CAMPAIGN_CORES.done });
    expect(a.data.done).toBe(true);
    const b = settleMission(a.data, FINAL_MISSION, 3, 3);
    expect(b).toMatchObject({ completed: false, cores: 2 * CAMPAIGN_CORES.star });
    expect(settleMission(d, FINAL_MISSION, 0, 0)).toMatchObject({ completed: false, cores: 0 });
  });
  it('the whole campaign pays 350 Cores; all 30 stars set `all`', () => {
    let d = defaultCampaign();
    let cores = 0;
    for (const id of MISSION_IDS) { const m = settleMission(d, id, 3, 3); cores += m.cores; d = m.data; }
    expect(cores).toBe(350);
    expect(d.all).toBe(true);
  });
});

describe('grants and boot repair (§3.5)', () => {
  const setup = () => {
    const bus = createBus();
    const p = createProfile({ bus });
    return { bus, p };
  };
  it('campaignGrants: the maps and VERDANT after mission 9, SOLSTICE at 30 stars, nothing before', () => {
    expect(campaignGrants(defaultCampaign())).toEqual([]);
    expect(campaignGrants(withStars({ m09: 1 }))).toEqual([...CAMPAIGN_MAPS, 'verdant']);
    expect(campaignGrants({ ...defaultCampaign(), done: true })).toEqual([...CAMPAIGN_MAPS, 'verdant']);
    expect(campaignGrants(allStars(3))).toEqual([...CAMPAIGN_MAPS, 'verdant', 'solstice']);
  });
  it('grantUnlock is idempotent (exactly once in the ledger) and refuses ids that are not granted', () => {
    const { bus, p } = setup();
    for (let i = 0; i < 3; i++) for (const g of campaignGrants(allStars(3))) grantUnlock(p, bus, g);
    const u = arsenalSlice(p).get().unlocked;
    for (const g of [...CAMPAIGN_MAPS, 'verdant', 'solstice']) expect(u.filter((x) => x === g)).toHaveLength(1);
    expect(grantUnlock(p, bus, 'glasspan')).toEqual({ ok: false, reason: 'unknown' });
    for (const id of CAMPAIGN_MAPS) expect(isUnlocked(id, p)).toBe(true);
  });
  it('granted unlocks are never sold', () => {
    const { bus, p } = setup();
    for (const id of [...CAMPAIGN_MAPS, 'verdant', 'solstice']) {
      expect(UNLOCKS[id]?.granted).toBe(true);
      expect(buyUnlock(p, bus, id)).toEqual({ ok: false, reason: 'unknown' });
      expect(isUnlocked(id, p)).toBe(false);
    }
  });
  it('repair: an imported ledger without the grants gets them back from the campaign slice', () => {
    const { bus, p } = setup();
    const imported = sanitizeCampaign({ best: { m09: { stars: 2, mask: 1 } }, paid: { m09: 2 }, done: true });
    arsenalSlice(p).update((a) => { a.unlocked = ['glasspan']; });
    for (const g of campaignGrants(imported)) grantUnlock(p, bus, g);
    expect(arsenalSlice(p).get().unlocked).toEqual(['glasspan', ...CAMPAIGN_MAPS, 'verdant']);
  });
});

describe('sanitize (§5.1)', () => {
  it('drops unknown ids and malformed entries, clamps numbers', () => {
    const d = sanitizeCampaign({
      best: { m01: { stars: 3, mask: 3 }, m02: { stars: 9, mask: 1 }, m03: { stars: 2, mask: 7 }, zz: { stars: 1, mask: 0 }, m04: 'x' },
      paid: { m01: 7, m02: -1, m03: 1.6, nope: 2, m04: Number.NaN },
      done: 'yes', all: true, last: 'm99',
    });
    expect(d).toEqual({ best: { m01: { stars: 3, mask: 3 }, m03: { stars: 2, mask: 0 } }, paid: { m01: 3, m03: 2 }, done: false, all: true, last: null });
    expect(sanitizeCampaign(null)).toEqual(defaultCampaign());
    expect(sanitizeCampaign({ last: 's01' }).last).toBe('s01');
  });
});

describe('guards (§1.5)', () => {
  const mc = missionConfig('m01');
  it('a mission never earns a medal, and keeps its own best key', () => {
    expect(medalEligible(mc)).toBe(false);
    expect(runMedal(mc, true, 0)).toBeNull();
    expect(runKey(mc)).toBe('mission:m01');
    expect(runKey({ seed: 1, map: 'scar', length: 'siege', difficulty: 'recruit' })).toBe('scar:siege:recruit');
  });

  const finished = (mission: boolean, patch: Partial<GameState> = {}): GameState => {
    const s = createGame(mission ? missionConfig('m01') : { seed: 1, map: 'scar', length: 'siege', difficulty: 'recruit' });
    s.phase = 'won';
    s.wave = s.mods.finalWave;
    Object.assign(s, patch);
    return s;
  };
  const input = (s: GameState, over: Partial<EvalInput> = {}): EvalInput =>
    ({ won: true, s, tally: emptyTally(), counters: { runs: 1, wins: 1, daysPlayed: 1 }, progress: {}, streak: 0, unlocked: {}, ...over });
  const mono = { turrets: [{ id: 1, padId: 0, type: 'pulse', level: 1, branch: null } as unknown as Turret] };

  it('skill and style feats are not judged on a mission run; volume and discovery are', () => {
    const plain = evaluateFeats(input(finished(false, mono)));
    expect(plain).toEqual(expect.arrayContaining(['mono', 'untouched', 'firstrun']));
    const mission = evaluateFeats(input(finished(true, mono)));
    expect(mission).toContain('firstrun');
    const judged = new Set(FEATS.filter((f) => f.group === 'volume' || f.group === 'discovery').map((f) => f.id));
    for (const id of mission) expect(judged.has(id), id).toBe(true);
    expect(mission).not.toContain('mono');
    expect(mission).not.toContain('untouched');
  });
});

describe('campaign feats (§1.4)', () => {
  it('six feats, 41 in all, discovery group, tiers as designed', () => {
    const ids = ['campaign', 'campside', 'campstars15', 'campstars30', 'lastwall3', 'newground'];
    expect(FEATS).toHaveLength(41);
    expect(FEATS.slice(-6).map((f) => [f.id, f.tier, f.group])).toEqual(
      ids.map((id, i) => [id, [2, 1, 2, 3, 3, 2][i], 'discovery']),
    );
  });
  it('campaignProgress reads the campaign and the reward-map medals', () => {
    expect(campaignProgress(defaultCampaign(), {})).toEqual({ campStars: 0, campDone: 0, campSide: 0, campLast3: 0, campMaps: 0 });
    const d = withStars({ m01: 3, s01: 1, m09: 3 });
    const cells = { 'mirror:siege:veteran': 'win', 'mirror:blitz:recruit': 'flawless', 'veinfall:siege:recruit': 'win', 'scar:siege:veteran': 'win' };
    expect(campaignProgress(d, cells)).toEqual({ campStars: 7, campDone: 1, campSide: 1, campLast3: 1, campMaps: 2 });
  });
  it('unlock from progress (also after a mission run); progress never goes down', () => {
    const s = createGame(missionConfig('m09'));
    s.phase = 'won';
    const camp = campaignProgress(allStars(3), { 'mirror:siege:veteran': 'win', 'terraces:siege:veteran': 'win', 'veinfall:siege:veteran': 'win' });
    const progress = withCampaignProgress({ kills: 5 }, camp);
    const got = evaluateFeats({ won: true, s, tally: emptyTally(), counters: { runs: 1, wins: 1, daysPlayed: 1 }, progress, streak: 0, unlocked: {} });
    expect(got).toEqual(expect.arrayContaining(['campaign', 'campside', 'campstars15', 'campstars30', 'lastwall3', 'newground']));
    const half = withCampaignProgress({}, campaignProgress(withStars({ m01: 3, m02: 3, m03: 3, m04: 3, m05: 2, m06: 1 }), {}));
    const got2 = evaluateFeats({ won: true, s, tally: emptyTally(), counters: { runs: 1, wins: 1, daysPlayed: 1 }, progress: half, streak: 0, unlocked: {} });
    expect(got2).toContain('campstars15');
    expect(got2).not.toContain('campstars30');
    expect(got2).not.toContain('campaign');
    expect(lifetimeOf(withCampaignProgress(progress, campaignProgress(defaultCampaign(), {})))).toMatchObject({ campStars: 30, campMaps: 3 });
  });
});

describe('share text (§1.5)', () => {
  it('a mission heads the text with its name and stars', () => {
    const txt = shareText({ daily: null, length: 'siege', difficulty: 'veteran', score: 12345, grade: 'A', waveLog: [0, 0, 1], mission: { name: MISSIONS.m05.name, stars: 2 } });
    expect(txt.split('\n')[0]).toBe('SUNSCAR · DEEP TREMOR · ★★☆');
    expect(starStrip(0)).toBe('☆☆☆');
    expect(starStrip(3)).toBe('★★★');
    expect(starStrip(9)).toBe('★★★');
  });
  it('an ordinary run keeps its header', () => {
    expect(shareText({ daily: null, length: 'siege', difficulty: 'veteran', score: 1, grade: 'D', waveLog: [] }).split('\n')[0]).toBe('SUNSCAR · SIEGE · VETERAN');
  });
});

describe('mission replays (§4.5)', () => {
  it('a verified mission replay reports the stars of its re-simulated state', () => {
    const s = createGame(missionConfig('m01'));
    const bot = createBot();
    bot.rec = new Recorder();
    while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
    const replay = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) };
    const v = verifyWithStars(JSON.parse(JSON.stringify(replay)));
    expect(v.status).toBe('verified');
    expect(v.stars).toBe(missionStars(s));
    // a forged claim: not verified, no stars
    const forged = verifyWithStars({ ...replay, claim: { ...replay.claim, score: replay.claim.score + 1 } });
    expect(forged.status).toBe('mismatch');
    expect(forged.stars).toBeUndefined();
  });
  it('the worker reply is trusted only as far as its shape', () => {
    expect(cleanResult({ status: 'verified', stars: 2 }).stars).toBe(2);
    expect(cleanResult({ status: 'verified', stars: 7 }).stars).toBeUndefined();
    expect(cleanResult({ status: 'mismatch', stars: 3 }).stars).toBeUndefined();
  });
  it('BEAT IT on a mission replay plays that mission', () => {
    const c = replayConfigOf(missionConfig('m03'));
    expect(beatLayer(c)).toMatchObject(missionConfig('m03'));
    expect(beatLayer(c).perks).toBeUndefined();
  });
  it('main path order is the campaign order', () => {
    expect(MAIN_MISSIONS).toEqual(['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09']);
  });
});
