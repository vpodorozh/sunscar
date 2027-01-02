// CAMPAIGN P0 (docs/tech/CAMPAIGN.md §4, §8): mission config, rule hooks, goals and stars, determinism, save / load,
// replay verification and the link codec, plus the identity guarantees for runs without a mission.
import { describe, expect, it } from 'vitest';
import { createBus } from '../../src/app/bus';
import { CAMPAIGN_CORES, MAX_STARS, campaignGrants, mergeResult, missionOpen, nextMission, totalStars } from '../../src/app/campaign';
import { Game } from '../../src/app/game';
import { parseParams } from '../../src/app/params';
import { packReplay, unpackReplay } from '../../src/app/replayCode';
import { defaultCampaign, sanitizeCampaign } from '../../src/app/slices/campaign';
import { medalEligible } from '../../src/app/slices/medals';
import { runKey } from '../../src/app/features/bests';
import { botTick, createBot } from '../../src/sim/bot';
import { continueEndless, forge, placeTurret, startGame } from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { MISSIONS } from '../../src/sim/data/missions';
import { FORT } from '../../src/sim/data/fortress';
import { MISSION_IDS, isMissionId } from '../../src/sim/ids';
import { goalMask, goalViews, missionConfig, missionStars } from '../../src/sim/mission';
import { buildMods } from '../../src/sim/mods';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, runReplay, validateConfig, verifyReplay, type Replay } from '../../src/sim/replay';
import { SERIAL_VERSION, deserialize, serialize } from '../../src/sim/serialize';
import { toSnapshot } from '../../src/sim/snapshot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { getWaveDef } from '../../src/sim/waves';
import type { GameConfig, GameState, MissionId } from '../../src/sim/types';

const strip = (s: GameState) => ({ ...s, events: [] });

function botRun(id: MissionId, rec?: Recorder, until?: (s: GameState) => boolean): GameState {
  const s = createGame(missionConfig(id));
  const bot = createBot();
  if (rec) bot.rec = rec;
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) {
    if (until?.(s)) break;
    botTick(bot, s);
    step(s, FIXED_DT);
    s.events.length = 0;
  }
  return s;
}

/** A started mission game (countdown), nothing else. */
function started(id: MissionId, patch: Partial<GameConfig> = {}): GameState {
  const s = createGame({ ...missionConfig(id), ...patch });
  startGame(s);
  return s;
}

describe('mission data and config', () => {
  it('ten missions, seeds 7301…7310, every Record complete', () => {
    expect(MISSION_IDS.map((id) => MISSIONS[id].seed)).toEqual(MISSION_IDS.map((_, i) => 7301 + i));
    for (const id of MISSION_IDS) {
      const d = MISSIONS[id];
      expect(d.id).toBe(id);
      expect(d.waves.length).toBeGreaterThanOrEqual(5);
      expect(d.waves.length).toBeLessThanOrEqual(8);
      expect(d.goals).toHaveLength(2);
      if (d.after) expect(isMissionId(d.after)).toBe(true);
    }
    expect(MISSIONS.m01.after).toBeNull();
    expect(MISSIONS.s01.side).toBe(true);
    expect(MISSION_IDS.filter((id) => MISSIONS[id].side)).toEqual(['s01']);
  });

  it('missionConfig is complete, recordable and stable', () => {
    for (const id of MISSION_IDS) {
      const c = missionConfig(id);
      const d = MISSIONS[id];
      expect(c).toEqual({ seed: d.seed, map: d.map, length: 'siege', difficulty: d.difficulty, mutators: d.mutators, mission: id });
      expect(missionConfig(id)).toEqual(c);
      expect(validateConfig(c)).toEqual(c);
    }
    expect(missionConfig('m01')).toEqual({ seed: 7301, map: 'scar', length: 'siege', difficulty: 'recruit', mutators: [], mission: 'm01' });
  });

  it('applyMission: finalWave = waves.length, then the ops; perks ignored', () => {
    for (const id of MISSION_IDS) expect(buildMods(missionConfig(id)).finalWave).toBe(MISSIONS[id].waves.length);
    expect(buildMods(missionConfig('m05')).bossHpMult).toBe(1.5);
    expect(buildMods(missionConfig('s01')).padLimit).toBe(6);
    const m9 = buildMods(missionConfig('m09'));
    expect(m9.padLimit).toBe(0);
    expect(m9.cannonCdMult).toBeCloseTo(0.6);
    expect(buildMods({ ...missionConfig('m05'), perks: ['breech', 'optics'] })).toEqual(buildMods(missionConfig('m05')));
  });

  it('createGame: own start Solite, own waves, the seeded fortress of mission 9', () => {
    expect(createGame(missionConfig('s01')).money).toBe(500);
    expect(createGame(missionConfig('m09')).money).toBe(1200);
    expect(createGame(missionConfig('m01')).money).toBe(createGame({ seed: 7301, difficulty: 'recruit' }).money);
    expect(createGame({ ...missionConfig('m09'), startMoney: 9 }).money).toBe(9);
    const s = createGame(missionConfig('m01'));
    expect(s.mission).toEqual({ id: 'm01', maxLive: 0, t0: -1, bossAt: -1, bossT: -1, endT: -1 });
    for (let w = 1; w <= 5; w++) expect(getWaveDef(s.seed, w, s.config)).toBe(MISSIONS.m01.waves[w - 1]);
    const f = createGame(missionConfig('m09')).fort!;
    expect(f).toMatchObject({ battery: 4, plating: 4, oasite: 0, forged: 0 });
    expect(f.gunCd.slice(0, 4).every((v, i) => v === i / (FORT.battery.rate * FORT.battery.guns))).toBe(true);
    expect(createGame(missionConfig('m01')).fort).toBeUndefined();
  });

  it('identity: a run without a mission has no mission key and a null snapshot field', () => {
    const s = createGame({ seed: 1 });
    expect('mission' in s).toBe(false);
    expect(toSnapshot(s).mission).toBeNull();
    expect(medalEligible({ seed: 1 })).toBe(true);
    expect(medalEligible(missionConfig('m01'))).toBe(false);
    expect(runKey(missionConfig('m03'))).toBe('mission:m03');
    expect(runKey({ seed: 1, map: 'mirage' })).toBe('mirage:siege:veteran');
    expect(SERIAL_VERSION).toBe(1);
    expect(SIM_VERSION).toBe(1);
  });
});

describe('rule hooks', () => {
  it('the allow list: other turrets fail with disabled', () => {
    const s = started('m01');
    expect(placeTurret(s, 0, 'arc')).toEqual({ ok: false, reason: 'disabled' });
    expect(placeTurret(s, 0, 'pulse').ok).toBe(true);
    const m9 = started('m09');
    expect(placeTurret(m9, 0, 'pulse')).toEqual({ ok: false, reason: 'disabled' });
    const m8 = started('m08'); // allow null: everything available
    expect(placeTurret(m8, 0, 'rail').ok).toBe(true);
  });

  it('Fortress Works off unless the mission allows it', () => {
    expect(forge(started('m01'))).toEqual({ ok: false, reason: 'disabled' });
    expect(forge(started('m08', { startMoney: 5000 })).ok).toBe(true);
    expect(forge(started('m09')).ok).toBe(true);
  });

  it('continueEndless fails after a mission win', () => {
    const s = botRun('m01');
    expect(s.phase).toBe('won');
    expect(continueEndless(s)).toEqual({ ok: false, reason: 'invalid' });
    expect(s.phase).toBe('won');
  });
});

describe('goals and stars', () => {
  it('a won bot run: stars = 1 + goals met, mask matches, snapshot agrees', () => {
    const s = botRun('m01');
    expect(s.phase).toBe('won');
    const g = goalViews(s);
    const met = g.filter((x) => x.state === 'met').length;
    expect(missionStars(s)).toBe(1 + met);
    expect(goalMask(s)).toBe((g[0].state === 'met' ? 1 : 0) | (g[1].state === 'met' ? 2 : 0));
    expect(toSnapshot(s).mission).toEqual({ id: 'm01', goals: g, stars: missionStars(s) });
    expect(s.mission!.t0).toBeGreaterThanOrEqual(0);
    expect(s.mission!.endT).toBeCloseTo(s.time - FIXED_DT - s.mission!.t0, 6);
  });

  it('each goal kind, including lost', () => {
    // goal numbers come from the tuned data (package D): read them, do not pin them here
    const tgt = (id: MissionId, i: 0 | 1): number => { const g = MISSIONS[id].goals[i]; return 'max' in g ? g.max : g.min; };
    const s = started('m01'); // leaks ≤ A, time ≤ B
    const T = tgt('m01', 1);
    s.phase = 'playing';
    s.wave = 1;
    s.mission!.t0 = 0;
    s.time = T - 10;
    expect(goalViews(s).map((v) => v.state)).toEqual(['open', 'open']); // leaks within (open until the win), clock within
    s.stats.leaks = tgt('m01', 0) + 1;
    s.time = T + 1;
    expect(goalViews(s)).toEqual([
      { k: 'leaks', target: tgt('m01', 0), value: tgt('m01', 0) + 1, state: 'lost' },
      { k: 'time', target: T, value: T + 1, state: 'lost' },
    ]);

    const c = started('m02'); // combo ≥ n is secured as soon as it happens
    c.combo.best = tgt('m02', 0);
    expect(goalViews(c)[0]).toEqual({ k: 'combo', target: tgt('m02', 0), value: tgt('m02', 0), state: 'met' });

    const t = started('m03'); // turrets ≤ n
    t.mission!.maxLive = tgt('m03', 1) + 1;
    expect(goalViews(t)[1]).toMatchObject({ k: 'turrets', value: tgt('m03', 1) + 1, state: 'lost' });

    const k = started('m04'); // core ≥ n
    k.coreHp = tgt('m04', 0) - 1;
    expect(goalViews(k)[0]).toMatchObject({ k: 'core', value: tgt('m04', 0) - 1, state: 'lost' });

    const B = tgt('m05', 0);
    const b = started('m05'); // boss ≤ n
    b.mission!.bossAt = 10;
    b.time = 10 + B - 30;
    expect(goalViews(b)[0]).toMatchObject({ k: 'boss', value: B - 30, state: 'open' });
    b.mission!.bossT = B - 5;
    expect(goalViews(b)[0]).toMatchObject({ k: 'boss', value: B - 5, state: 'met' });
    b.mission!.bossT = -1;
    b.time = 10 + B + 1;
    expect(goalViews(b)[0]).toMatchObject({ k: 'boss', value: B + 1, state: 'lost' });
  });

  it('a loss gives 0 stars and every unmet goal reads lost', () => {
    const s = started('m02');
    const g = MISSIONS.m02.goals[0];
    s.combo.best = 'min' in g ? g.min + 10 : 0;
    s.phase = 'lost';
    expect(missionStars(s)).toBe(0);
    expect(goalMask(s)).toBe(0);
    expect(goalViews(s).map((v) => v.state)).toEqual(['met', 'lost']);
  });

  it('the boss clock runs from the final (boss) wave start to the last boss death', () => {
    const s = botRun('m05');
    expect(s.phase).toBe('won');
    expect(s.mission!.bossAt).toBeGreaterThan(0);
    expect(s.mission!.bossT).toBeGreaterThan(0);
    expect(s.mission!.bossT).toBeLessThan(s.time - s.mission!.bossAt + 1e-9);
  });
});

describe('determinism, save / load, replay', () => {
  it('two bot runs of a mission are identical', () => {
    expect(strip(botRun('m02'))).toEqual(strip(botRun('m02')));
  });

  it('serialize → deserialize → continue equals the uninterrupted run', () => {
    const whole = botRun('m05');
    const bot = createBot();
    const a = createGame(missionConfig('m05'));
    for (let i = 0; i < 60 * 150; i++) { botTick(bot, a); step(a, FIXED_DT); a.events.length = 0; }
    expect(a.mission!.t0).toBeGreaterThanOrEqual(0);
    expect(a.phase).toBe('playing');
    const b = deserialize(serialize(a))!;
    expect(b).not.toBeNull();
    expect(strip(b)).toEqual(strip(a));
    for (let i = 0; i < 60 * 3600 && b.phase !== 'won' && b.phase !== 'lost'; i++) { botTick(bot, b); step(b, FIXED_DT); b.events.length = 0; }
    expect(strip(b)).toEqual(strip(whole));
  }, 30_000);

  it('serialize rejects a broken or mismatched mission field', () => {
    const s = createGame(missionConfig('m01'));
    const bad = (mut: (d: { state: Record<string, unknown> }) => void) => {
      const d = JSON.parse(serialize(s));
      mut(d);
      return deserialize(JSON.stringify(d));
    };
    expect(bad(() => {})).not.toBeNull();
    expect(bad((d) => { delete d.state.mission; })).toBeNull();
    expect(bad((d) => { (d.state.mission as Record<string, unknown>).id = 'm02'; })).toBeNull();
    expect(bad((d) => { (d.state.mission as Record<string, unknown>).t0 = 'x'; })).toBeNull();
    expect(bad((d) => { (d.state.config as Record<string, unknown>).mission = 'm99'; })).toBeNull();
    const plain = JSON.parse(serialize(createGame({ seed: 1 })));
    plain.state.mission = { id: 'm01', maxLive: 0, t0: -1, bossAt: -1, bossT: -1, endT: -1 };
    expect(deserialize(JSON.stringify(plain))).toBeNull();
  });

  it('a recorded bot run verifies and recomputes the stars; its link round-trips', () => {
    const rec = new Recorder();
    const s = botRun('m04', rec);
    const r: Replay = { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: rec.log, claim: claimOf(s) };
    expect(r.config).toEqual(missionConfig('m04'));
    expect(verifyReplay(r).status).toBe('verified');
    expect(missionStars(runReplay(r).state)).toBe(missionStars(s));
    const back = unpackReplay(packReplay(r));
    expect(back).toEqual(r);
  }, 30_000);

  it('a link with a changed seed, map, mutator, difficulty or extra field is rejected', () => {
    const base = missionConfig('m02');
    const bad: Record<string, unknown>[] = [
      { ...base, seed: base.seed + 1 }, { ...base, map: 'scar' }, { ...base, mutators: [] }, { ...base, mutators: ['swarm', 'glass'] },
      { ...base, difficulty: 'veteran' }, { ...base, length: 'skirmish' }, { ...base, perks: ['breech'] }, { ...base, opening: 'firstRun' },
      { ...base, daily: 3 }, { ...base, operation: 1, rule: 'horde' }, { ...base, mapSeed: 5 }, { ...base, mission: 'm99' }, { ...base, mission: 'm03' },
    ];
    for (const c of bad) expect(validateConfig(c), JSON.stringify(c)).toBeNull();
    const r: Replay = { simVersion: SIM_VERSION, config: base, log: [], claim: { tick: 0, score: 0, rngState: base.seed } };
    expect(unpackReplay(packReplay(r))).toEqual(r);
    for (const c of bad.slice(0, 6)) expect(unpackReplay(packReplay({ ...r, config: c as unknown as GameConfig }))).toBeNull();
  });

  it('Game: a mission layer starts a recordable mission run without perks', () => {
    const g = new Game(parseParams('?seed=5&test'), createBus());
    g.setConfigLayer('perks', { perks: ['breech'] });
    g.setConfigLayer('challenge', { ...missionConfig('m03'), perks: undefined });
    g.newRun({ opening: undefined }, true);
    expect(g.state.config).toEqual(missionConfig('m03'));
    expect(g.state.mission?.id).toBe('m03');
    expect(g.recordable).toBe(true);
  });
});

describe('campaign logic (P0 bodies)', () => {
  it('unlock graph, merge, Cores once per star, grants', () => {
    let d = defaultCampaign();
    expect(MISSION_IDS.filter((id) => missionOpen(d, id))).toEqual(['m01']);
    expect(nextMission(d, null)).toBe('m01');
    let m = mergeResult(d, 'm01', 2, 1);
    expect(m).toMatchObject({ cores: 2 * CAMPAIGN_CORES.star, first: true, improved: true });
    d = m.data;
    expect(missionOpen(d, 'm02')).toBe(true);
    expect(nextMission(d, 'm01')).toBe('m02');
    m = mergeResult(d, 'm01', 2, 2); // tie: the later mask wins, nothing paid
    expect(m).toMatchObject({ cores: 0, first: false, improved: true });
    expect(m.data.best.m01).toEqual({ stars: 2, mask: 2 });
    expect(mergeResult(m.data, 'm01', 1, 0).data.best.m01).toEqual({ stars: 2, mask: 2 }); // never down
    expect(mergeResult(m.data, 'm01', 3, 3).cores).toBe(CAMPAIGN_CORES.star);
    expect(mergeResult(m.data, 'm01', 0, 0).cores).toBe(0);
    for (const id of MISSION_IDS) d = mergeResult(d, id, 3, 3).data;
    expect(totalStars(d)).toBe(MAX_STARS);
    expect(campaignGrants(d).sort()).toEqual(['mirror', 'solstice', 'terraces', 'veinfall', 'verdant']);
    expect(campaignGrants(defaultCampaign())).toEqual([]);
    expect(nextMission(d, 'm09')).toBeNull();
    expect(nextMission(d, 's01')).toBeNull();
  });

  it('sanitize drops unknown ids and clamps numbers', () => {
    expect(sanitizeCampaign({ best: { m01: { stars: 3, mask: 3 }, m77: { stars: 1, mask: 0 }, m02: { stars: 9 } }, paid: { m01: 7, zz: 1 }, done: 'yes', last: 'm05' }))
      .toEqual({ best: { m01: { stars: 3, mask: 3 } }, paid: { m01: 3 }, done: false, all: false, last: 'm05' });
    expect(sanitizeCampaign(null)).toEqual(defaultCampaign());
  });
});
