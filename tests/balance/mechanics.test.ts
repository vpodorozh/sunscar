// MAPS2 §8 impact checks (`npm run balance`): each map mechanic must matter for the greedy bot on Siege Veteran.
// - Mirage Hollow: with the grove mechanic removed the bot wins at most 4 of 10; built grove pads average stage 3 or more
//   at wave 12 (pads built late start from 0).
// - Drowned Wadi: at least 7 floods a run, at least 20 enemies swept a run (mean), flood kills at most 12% of kills,
//   low-pad turrets offline 15–35% of the time while built.
// - Nightbloom: a bot that never touches the gate wins at most 4 of 10; the active bot toggles 20–120 times a run
//   (mean) and its branch-pad turrets average at least +15% damage.
import { describe, expect, it } from 'vitest';
import { botTick, createBot, type BotOptions } from '../../src/sim/bot';
import { FIXED_DT } from '../../src/sim/constants';
import { getMap } from '../../src/sim/map';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState, MapId, MechState } from '../../src/sim/types';
import { SEEDS } from './bands';

const seeds = process.env.BALANCE_SEEDS ? process.env.BALANCE_SEEDS.split(',').map(Number) : SEEDS;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

interface Probe { tick(s: GameState): void }

function play(map: MapId, seed: number, opts: BotOptions = {}, noMech = false, probe?: Probe): GameState {
  const s = createGame({ seed, map, length: 'siege', difficulty: 'veteran' });
  if (noMech) delete s.mech;
  const bot = createBot(opts);
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) {
    botTick(bot, s);
    step(s, FIXED_DT);
    probe?.tick(s);
    s.events.length = 0;
  }
  return s;
}

const report: string[] = [];

describe('MAPS2 mechanic impact (Siege Veteran, greedy bot)', () => {
  it('Mirage Hollow: the grove carries the map', () => {
    const def = getMap('mirage').mechanic!;
    if (def.kind !== 'grove') throw new Error('grove');
    const off = seeds.map((seed) => play('mirage', seed, {}, true)).filter((s) => s.phase === 'won').length;
    const stages: number[] = [];
    for (const seed of seeds) {
      let taken = false;
      play('mirage', seed, {}, false, {
        tick(s) {
          if (taken || s.wave < 12) return;
          taken = true;
          const st = s.mech as Extract<MechState, { kind: 'grove' }>;
          const built = def.pads.filter((p) => st.owner[p]! >= 0);
          if (built.length) stages.push(mean(built.map((p) => st.stage[p]!)));
        },
      });
    }
    report.push(`mirage: mechanic-off wins ${off}/${seeds.length}, mean grove stage at wave 12 ${mean(stages).toFixed(2)}`);
    expect(off).toBeLessThanOrEqual(4);
    expect(mean(stages)).toBeGreaterThanOrEqual(3);
  });

  it('Drowned Wadi: the flood cycles, sweeps, and takes low pads offline', () => {
    const def = getMap('wadi').mechanic!;
    if (def.kind !== 'flood') throw new Error('flood');
    const floods: number[] = [], swept: number[] = [], killShare: number[] = [], offline: number[] = [];
    for (const seed of seeds) {
      let built = 0, down = 0;
      const s = play('wadi', seed, {}, false, {
        tick(x) {
          if (x.phase !== 'playing') return;
          const st = x.mech as Extract<MechState, { kind: 'flood' }>;
          for (const p of def.lowPads) {
            const tid = x.pads[p]!.turretId;
            if (tid === null) continue;
            built++;
            if (st.phase >= 2 && (x.turrets.find((t) => t.id === tid)?.stunT ?? 0) > 0) down++;
          }
        },
      });
      const st = s.mech as Extract<MechState, { kind: 'flood' }>;
      floods.push(st.floods);
      swept.push(st.swept);
      killShare.push(st.floodKills / Math.max(1, s.stats.kills));
      offline.push(down / Math.max(1, built));
    }
    report.push(`wadi: floods ${mean(floods).toFixed(1)} (min ${Math.min(...floods)}), swept ${mean(swept).toFixed(1)}, flood kills ${(mean(killShare) * 100).toFixed(1)}%, low pads offline ${(mean(offline) * 100).toFixed(1)}%`);
    expect(Math.min(...floods)).toBeGreaterThanOrEqual(7);
    expect(mean(swept)).toBeGreaterThanOrEqual(20);
    expect(mean(killShare)).toBeLessThanOrEqual(0.12);
    expect(mean(offline)).toBeGreaterThanOrEqual(0.15);
    expect(mean(offline)).toBeLessThanOrEqual(0.35);
  });

  it('Nightbloom: working the gate wins the map', () => {
    const def = getMap('nightbloom').mechanic!;
    if (def.kind !== 'gates') throw new Error('gates');
    const passive = seeds.map((seed) => play('nightbloom', seed, { mapActions: false })).filter((s) => s.phase === 'won').length;
    const toggles: number[] = [], bonus: number[] = [];
    for (const seed of seeds) {
      let sum = 0, n = 0;
      const s = play('nightbloom', seed, {}, false, {
        tick(x) {
          if (x.phase !== 'playing') return;
          const st = x.mech as Extract<MechState, { kind: 'gates' }>;
          for (const t of x.turrets) {
            const b = def.padBranch[t.padId]!;
            if (b >= 0) { sum += st.charge[b as 0 | 1] * def.maxBonus; n++; }
          }
        },
      });
      toggles.push((s.mech as Extract<MechState, { kind: 'gates' }>).toggles);
      bonus.push(n ? sum / n : 0);
    }
    report.push(`nightbloom: passive wins ${passive}/${seeds.length}, toggles ${mean(toggles).toFixed(1)}, mean branch-pad bonus +${(mean(bonus) * 100).toFixed(1)}%`);
    expect(passive).toBeLessThanOrEqual(4);
    expect(mean(toggles)).toBeGreaterThanOrEqual(20);
    expect(mean(toggles)).toBeLessThanOrEqual(120);
    expect(mean(bonus)).toBeGreaterThanOrEqual(0.15);
  });

  it('report', () => {
    process.stdout.write(`\nMAPS2 mechanic impact\n${report.map((l) => `- ${l}`).join('\n')}\n`);
    expect(report.length).toBe(3);
  });
});
