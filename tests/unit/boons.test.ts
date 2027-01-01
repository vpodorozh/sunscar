// P3-D Gauntlet: draft gating, deterministic offers, no dead picks, each boon's mechanic, bot pick, determinism.
import { describe, expect, it } from 'vitest';
import { cannonStats, overchargeActive, updateAbilities } from '../../src/sim/abilities';
import { applyBoon, drawOptions, isBoonLive, isDraftWave, openDraft } from '../../src/sim/boons';
import { botTick, createBot } from '../../src/sim/bot';
import { pickBoonFor } from '../../src/sim/bot/boons';
import * as cmd from '../../src/sim/commands';
import { FIXED_DT } from '../../src/sim/constants';
import { ORBITAL } from '../../src/sim/data/abilities';
import { BOON_IDS, BOONS, DRAFT_SIZE, type BoonId } from '../../src/sim/data/boons';
import { ENEMIES } from '../../src/sim/data/enemies';
import { TURRETS, TURRET_TYPES } from '../../src/sim/data/turrets';
import { clearBonus } from '../../src/sim/data/waves';
import { applyDamage, applySplash } from '../../src/sim/damage';
import { buildCost, killBounty, sellValue, upgradeCost } from '../../src/sim/economy';
import { mulberry32 } from '../../src/sim/rng';
import { deserialize, serialize } from '../../src/sim/serialize';
import { gauntletKey, judgeGauntlet } from '../../src/app/features/bests';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { toSnapshot } from '../../src/sim/snapshot';
import { effectiveRange, updateTurrets } from '../../src/sim/turrets';
import { checkWaveClears } from '../../src/sim/waves';
import type { GameEvent, GameState } from '../../src/sim/types';
import { addTurret, arena, dummy, ofType, stepN } from './helpers';

/** An endless state right after victory (Skirmish: final wave 10), with a couple of turrets. */
function endlessArena(seed = 1): GameState {
  const s = arena(seed);
  s.config = { ...s.config, length: 'skirmish' };
  s.mods.finalWave = 10;
  s.endless = true;
  s.wave = 15;
  addTurret(s, 0, 'pulse');
  addTurret(s, 1, 'mortar');
  return s;
}

/** Mark wave w as finished so checkWaveClears pays it (and opens a draft on draft waves). */
function clearWave(s: GameState, w: number): GameEvent[] {
  s.waveRemaining[w] = 0;
  checkWaveClears(s);
  const ev = s.events;
  s.events = [];
  return ev;
}

describe('draft gating', () => {
  it('opens only after boss-cadence waves of an endless run past the final wave', () => {
    const s = endlessArena();
    expect(isDraftWave(s, 15)).toBe(true);
    expect(isDraftWave(s, 10)).toBe(false); // the final wave itself is not Gauntlet
    expect(isDraftWave(s, 16)).toBe(false);
    const ev = clearWave(s, 16);
    expect(s.draft ?? null).toBeNull();
    expect(ofType(ev, 'draftOpen')).toHaveLength(0);
    const ev2 = clearWave(s, 15);
    expect(s.draft?.wave).toBe(15);
    expect(s.draft?.options).toHaveLength(DRAFT_SIZE);
    expect(ofType(ev2, 'draftOpen')).toEqual([{ t: 'draftOpen', wave: 15, options: s.draft!.options }]);
    expect(s.phase).toBe('playing');
  });

  it('never opens outside endless (a normal run clearing wave 5 / 15)', () => {
    const s = arena();
    clearWave(s, 5);
    clearWave(s, 15);
    expect(s.draft ?? null).toBeNull();
  });

  it('freezes the countdown and refuses early calls until a boon is chosen', () => {
    const s = endlessArena();
    s.countdown = 10;
    clearWave(s, 15);
    expect(s.draft).toBeTruthy();
    stepN(s, 120);
    expect(s.countdown).toBe(10);
    expect(cmd.callNextWave(s)).toEqual({ ok: false, reason: 'phase' });
    expect(cmd.chooseBoon(s, 'nope')).toEqual({ ok: false, reason: 'invalid' });
    const off = BOON_IDS.find((id) => !s.draft!.options.includes(id))!;
    expect(cmd.chooseBoon(s, off)).toEqual({ ok: false, reason: 'invalid' });
    const id = s.draft!.options[1]!;
    expect(cmd.chooseBoon(s, id)).toEqual({ ok: true });
    expect(s.draft).toBeNull();
    expect(s.mods.boons[id]).toBe(1);
    expect(ofType(s.events, 'boonPick')).toEqual([{ t: 'boonPick', id, wave: 15 }]);
    expect(cmd.chooseBoon(s, id)).toEqual({ ok: false, reason: 'phase' });
    stepN(s, 60);
    expect(s.countdown).toBeLessThan(10);
  });

  it('snapshot carries the draft', () => {
    const s = endlessArena();
    expect(toSnapshot(s).draft).toBeNull();
    clearWave(s, 15);
    expect(toSnapshot(s).draft).toEqual({ options: s.draft!.options, wave: 15 });
  });
});

describe('offers', () => {
  it('are deterministic per seed and wave, and consume no game randomness', () => {
    const a = endlessArena(7);
    const b = endlessArena(7);
    const rng = a.rngState;
    expect(drawOptions(a, 20)).toEqual(drawOptions(b, 20));
    expect(a.rngState).toBe(rng);
    const seen = new Set<string>();
    for (let w = 15; w <= 100; w += 5) seen.add(drawOptions(a, w).join());
    expect(seen.size).toBeGreaterThan(10);
    expect(drawOptions(endlessArena(8), 20)).not.toEqual(drawOptions(a, 20)); // seeds 7/8 differ at wave 20
  });

  it('are distinct, never capped, never dead (property test over 200 random states)', () => {
    const r = mulberry32(12345);
    const types = TURRET_TYPES;
    for (let n = 0; n < 200; n++) {
      const s = arena(1 + Math.floor(r() * 1e6));
      s.endless = true;
      s.mods.finalWave = 10;
      s.mods.cannonEnabled = r() > 0.2;
      s.mods.overchargePermanent = r() < 0.15;
      s.mods.padLimit = r() < 0.2 ? Math.floor(r() * 4) : null;
      s.coreHp = r() < 0.5 ? s.mods.startCore : Math.floor(r() * s.mods.startCore);
      const nt = Math.floor(r() * 6);
      for (let i = 0; i < nt; i++) {
        const pad = Math.floor(r() * s.pads.length);
        if (s.pads[pad]!.turretId === null) addTurret(s, pad, types[Math.floor(r() * types.length)]!, (1 + Math.floor(r() * 4)) as 1 | 2 | 3 | 4, 'A');
      }
      // random prior picks, some up to their cap
      for (let k = 0; k < 12; k++) {
        const id = BOON_IDS[Math.floor(r() * BOON_IDS.length)]!;
        if (isBoonLive(s, BOONS[id])) applyBoon(s, id);
      }
      const w = 15 + 5 * Math.floor(r() * 20);
      const opts = drawOptions(s, w);
      expect(new Set(opts).size).toBe(opts.length);
      expect(opts.length).toBeGreaterThan(0); // War Chest is always live
      for (const id of opts) {
        const b = BOONS[id];
        expect((s.mods.boons[id] ?? 0) < b.cap, `${id} capped`).toBe(true);
        expect(isBoonLive(s, b), `${id} dead`).toBe(true);
        for (const need of b.needs) if (typeof need === 'object') expect(s.turrets.some((t) => t.type === need.type)).toBe(true);
        if (b.needs.includes('cannon')) expect(s.mods.cannonEnabled).toBe(true);
        if (b.needs.includes('damaged')) expect(s.coreHp).toBeLessThan(s.mods.startCore);
        if (b.needs.includes('overcharge')) expect(s.mods.overchargePermanent).toBe(false);
      }
    }
  });

  it('respects stack caps and gates turret boons on the turret being built', () => {
    const s = endlessArena();
    for (let i = 0; i < BOONS.twintubes.cap; i++) applyBoon(s, 'twintubes');
    for (let w = 15; w < 400; w += 5) expect(drawOptions(s, w)).not.toContain('twintubes');
    for (let w = 15; w < 400; w += 5) expect(drawOptions(s, w)).not.toContain('arcfocus'); // no Arc Coil built
    expect(BOON_IDS.length).toBeGreaterThanOrEqual(24);
  });

  it('skips the draft when nothing is live (defensive)', () => {
    const s = endlessArena();
    s.mods.boons = Object.fromEntries(BOON_IDS.map((id) => [id, 999]));
    expect(openDraft(s, 15)).toBe(false);
    expect(s.draft ?? null).toBeNull();
  });
});

describe('each boon changes its mechanic', () => {
  const fresh = () => endlessArena(3);

  it('data sanity: short copy, caps, effects', () => {
    for (const id of BOON_IDS) {
      const b = BOONS[id];
      expect(b.id).toBe(id);
      expect(b.name.length).toBeLessThanOrEqual(14);
      expect(b.line.length).toBeLessThanOrEqual(28);
      expect(b.cap).toBeGreaterThan(0);
      expect(b.effects.length).toBeGreaterThan(0);
    }
  });

  it('Hot Rounds / type focus: turret damage', () => {
    const s = fresh();
    const e = dummy(s, 0, 0);
    const before = applyDamage(s, e, 100, { src: 'pulse', turretId: 1 });
    applyBoon(s, 'hotrounds');
    expect(applyDamage(s, e, 100, { src: 'pulse', turretId: 1 })).toBeCloseTo(before * 1.12, 6);
    applyBoon(s, 'pulsefocus');
    expect(applyDamage(s, e, 100, { src: 'pulse', turretId: 1 })).toBeCloseTo(before * 1.12 * 1.3, 6);
    expect(applyDamage(s, e, 100, { src: 'mortar', turretId: 1 })).toBeCloseTo(before * 1.12, 6);
    expect(applyDamage(s, e, 100, { src: 'cannon', turretId: -1 })).toBeCloseTo(before, 6); // player sources untouched
    for (const [id, type] of [['lancefocus', 'lance'], ['flakfocus', 'flak'], ['arcfocus', 'arc']] as const) {
      applyBoon(s, id);
      expect(s.mods.typeDmgMult[type]).toBeCloseTo(1.3, 9);
    }
  });

  it('Hair Trigger: fire rate', () => {
    const a = fresh();
    const b = fresh();
    applyBoon(b, 'hairtrigger');
    for (const s of [a, b]) dummy(s, s.turrets[0]!.x + 2, s.turrets[0]!.z);
    updateTurrets(a, FIXED_DT);
    updateTurrets(b, FIXED_DT);
    expect(b.turrets[0]!.cooldown).toBeLessThan(a.turrets[0]!.cooldown);
  });

  it('Twin Tubes: mortars fire twice', () => {
    const a = fresh();
    const b = fresh();
    applyBoon(b, 'twintubes');
    for (const s of [a, b]) { s.turrets.splice(0, 1); const m = s.turrets[0]!; dummy(s, m.x + 8, m.z); updateTurrets(s, FIXED_DT); }
    expect(b.projectiles.length).toBe(2 * a.projectiles.length);
    expect(a.projectiles.length).toBeGreaterThan(0);
  });

  it('Long Sight: range', () => {
    const s = fresh();
    const r0 = effectiveRange(s, s.turrets[0]!);
    applyBoon(s, 'longsight');
    expect(effectiveRange(s, s.turrets[0]!)).toBeCloseTo(r0 * 1.08, 9);
  });

  it('Bounty Hunter / Storm Tithe: kill bounty', () => {
    const s = fresh();
    applyBoon(s, 'bountyhunter');
    expect(killBounty(s, 100)).toBe(115);
    applyBoon(s, 'stormtithe');
    expect(killBounty(s, 100)).toBe(115);
    s.storm = true;
    expect(killBounty(s, 100)).toBe(230);
  });

  it('Salvage Rig / Prefab / Machinist: refunds and costs', () => {
    const s = fresh();
    const t = s.turrets[0]!;
    t.spent = 100;
    const sv = sellValue(s, t);
    applyBoon(s, 'salvagerig');
    expect(sellValue(s, t)).toBe(Math.floor((s.mods.sellRefund) * 100));
    expect(sellValue(s, t)).toBeGreaterThan(sv);
    for (let i = 0; i < 9; i++) if (isBoonLive(s, BOONS.salvagerig)) applyBoon(s, 'salvagerig');
    expect(s.mods.sellRefund).toBeLessThanOrEqual(0.95);
    const bc = buildCost(s, 'pulse');
    applyBoon(s, 'prefab');
    expect(buildCost(s, 'pulse')).toBe(Math.round(TURRETS.pulse.levels[0].cost * 0.88));
    expect(buildCost(s, 'pulse')).toBeLessThan(bc);
    const uc = upgradeCost(s, t)!;
    applyBoon(s, 'machinist');
    expect(upgradeCost(s, t)!).toBeLessThan(uc);
  });

  it('Parting Gift: sold turrets explode', () => {
    const s = fresh();
    const t = s.turrets[0]!;
    t.spent = 200;
    const e = dummy(s, t.x + 1, t.z, 'raider', { hp: 1000, maxHp: 1000 });
    expect(cmd.sellTurret(s, t.id).ok).toBe(true);
    expect(e.hp).toBe(1000);
    const t2 = s.turrets[0]!;
    t2.spent = 200;
    const e2 = dummy(s, t2.x + 1, t2.z, 'raider', { hp: 1000, maxHp: 1000 });
    applyBoon(s, 'partinggift');
    s.events.length = 0;
    expect(cmd.sellTurret(s, t2.id).ok).toBe(true);
    expect(e2.hp).toBeLessThan(1000);
    expect(ofType(s.events, 'explode').some((x) => x.kind === 'cannon')).toBe(true);
  });

  it('War Chest / Patch Walls: immediate Solite and Core', () => {
    const s = fresh();
    const m0 = s.money;
    applyBoon(s, 'warchest', 20);
    expect(s.money).toBe(m0 + 150 + 15 * 20);
    s.coreHp = s.mods.startCore - 2;
    expect(isBoonLive(s, BOONS.patchwalls)).toBe(true);
    applyBoon(s, 'patchwalls');
    expect(s.coreHp).toBe(s.mods.startCore); // capped
    expect(isBoonLive(s, BOONS.patchwalls)).toBe(false);
  });

  it('Heavy Shells / Quick Breech / Thunder Shell: the Bastion Cannon', () => {
    const s = fresh();
    const d0 = cannonStats(s).damage;
    applyBoon(s, 'heavyshells');
    expect(cannonStats(s).damage).toBeCloseTo(d0 * 1.4, 9);
    applyBoon(s, 'quickbreech');
    expect(s.mods.cannonCdMult).toBeCloseTo(0.8, 9);
    // chain lightning reaches enemies outside the blast
    const near = dummy(s, 0, 0, 'raider', { hp: 1e6, maxHp: 1e6 });
    const far = dummy(s, 7, 0, 'raider', { hp: 1e6, maxHp: 1e6 });
    applySplash(s, 0, 0, 3, 100, { src: 'cannon', turretId: -1, hitAir: true, hitGround: true });
    expect(near.hp).toBeLessThan(1e6);
    expect(far.hp).toBe(1e6);
    applyBoon(s, 'thundershell');
    applySplash(s, 0, 0, 3, 100, { src: 'cannon', turretId: -1, hitAir: true, hitGround: true });
    expect(far.hp).toBeLessThan(1e6);
  });

  it('Wide Lance / Sun Spear / Cool Heads: abilities', () => {
    const s = fresh();
    applyBoon(s, 'widelance');
    applyBoon(s, 'sunspear');
    applyBoon(s, 'coolheads');
    expect(s.mods.orbitalRadiusMult).toBeCloseTo(1.2, 9);
    expect(s.mods.abilityCdMult).toBeCloseTo(0.85, 9);
    const e = dummy(s, 0, 0, 'raider', { hp: 1e6, maxHp: 1e6, shield: 0, maxShield: 0 });
    s.abilities.orbital.pending = { x: 0, z: 0, t: 0 };
    updateAbilities(s, FIXED_DT);
    const armor = ENEMIES.raider.armor * (1 - ORBITAL.armorPierce);
    expect(1e6 - e.hp).toBeCloseTo(ORBITAL.damage * 1.35 - armor, 3);
  });

  it('Long Burn / Surge Lock: Overcharge', () => {
    const s = fresh();
    applyBoon(s, 'longburn');
    expect(s.mods.overchargeDurMult).toBeCloseTo(1.5, 9);
    applyBoon(s, 'surgelock');
    s.waveRemaining[s.wave] = 3; // wave alive
    expect(cmd.castOvercharge(s).ok).toBe(true);
    const t0 = s.abilities.overcharge.activeT;
    stepN(s, 600);
    expect(s.abilities.overcharge.activeT).toBe(t0);
    expect(overchargeActive(s)).toBe(true);
    delete s.waveRemaining[s.wave];
    stepN(s, 60);
    expect(s.abilities.overcharge.activeT).toBeLessThan(t0);
  });

  it('Dividend: wave-clear bonus', () => {
    const s = fresh();
    applyBoon(s, 'dividend');
    const ev = clearWave(s, 16);
    expect(ofType(ev, 'waveClear')[0]!.bonus).toBe(Math.round(clearBonus(16) * 1.5));
  });

  it('every boon id has a test above (or a mods field it writes)', () => {
    const covered: BoonId[] = ['hotrounds', 'hairtrigger', 'longsight', 'bountyhunter', 'stormtithe', 'salvagerig', 'partinggift', 'prefab',
      'machinist', 'warchest', 'patchwalls', 'heavyshells', 'thundershell', 'quickbreech', 'widelance', 'sunspear', 'longburn', 'surgelock',
      'twintubes', 'pulsefocus', 'lancefocus', 'flakfocus', 'arcfocus', 'coolheads', 'dividend'];
    for (const id of BOON_IDS) {
      if (covered.includes(id)) continue;
      // rail / mine focus: same effect kind as the tested type focus boons
      expect(BOONS[id].effects.every((e) => e.k === 'typeDmg')).toBe(true);
    }
  });
});

describe('bot and determinism', () => {
  it('bot picks by fixed priority', () => {
    expect(pickBoonFor(['warchest', 'patchwalls', 'hotrounds'])).toBe('patchwalls');
    expect(pickBoonFor(['dividend', 'hairtrigger'])).toBe('hairtrigger');
    expect(pickBoonFor([])).toBeNull();
  });

  /** Greedy bot: Skirmish Recruit to victory, then endless for `endlessSeconds`. */
  function gauntletRun(seed: number, endlessSeconds: number): { s: GameState; picks: string[] } {
    const s = createGame({ seed, length: 'skirmish', difficulty: 'recruit' });
    const bot = createBot();
    const picks: string[] = [];
    const tick = () => {
      botTick(bot, s);
      step(s, FIXED_DT);
      for (const e of s.events) if (e.t === 'boonPick') picks.push(e.id);
      s.events.length = 0;
    };
    for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) tick();
    expect(s.phase).toBe('won');
    expect(cmd.continueEndless(s).ok).toBe(true);
    for (let i = 0; i < 60 * endlessSeconds && s.phase === 'playing'; i++) tick();
    return { s, picks };
  }

  it('bot drafts through endless; same seed → identical state', () => {
    const a = gauntletRun(4, 420);
    const b = gauntletRun(4, 420);
    expect(a.s.wave).toBeGreaterThanOrEqual(16);
    expect(a.picks.length).toBeGreaterThan(0);
    expect(a.picks).toEqual(b.picks);
    expect(a.s.draft ?? null).toBeNull();
    expect(serialize(a.s)).toBe(serialize(b.s));
  }, 60_000);
});

describe('persistence', () => {
  it('a pre-Gauntlet save (mods without boon fields) loads with identity boon values', () => {
    const s = createGame({ seed: 2 });
    const str = serialize(s);
    const doc = JSON.parse(str) as { state: { mods: Record<string, unknown> } };
    for (const k of ['boons', 'turretDmgMult', 'typeDmgMult', 'fireRateMult', 'echoShots', 'cannonDmgMult', 'cannonChain',
      'orbitalDmgMult', 'overchargeWave', 'stormBountyMult', 'sellBlast', 'clearBonusMult']) delete doc.state.mods[k];
    const back = deserialize(JSON.stringify(doc))!;
    expect(back.mods).toEqual(s.mods);
  });

  it('Gauntlet row keeps best wave and best score independently', () => {
    expect(gauntletKey({ seed: 1 })).toBe('gauntlet:scar');
    expect(gauntletKey({ seed: 1, map: 'glasspan' })).toBe('gauntlet:glasspan');
    const first = judgeGauntlet(undefined, 1000, 'B', 25, 1)!;
    expect(first).toEqual({ score: 1000, grade: 'B', wave: 25, at: 1 });
    expect(judgeGauntlet(first, 900, 'C', 24, 2)).toBeNull();
    expect(judgeGauntlet(first, 900, 'C', 30, 3)).toEqual({ score: 1000, grade: 'B', wave: 30, at: 3 });
    expect(judgeGauntlet(first, 1200, 'A', 20, 4)).toEqual({ score: 1200, grade: 'A', wave: 25, at: 4 });
  });
});
