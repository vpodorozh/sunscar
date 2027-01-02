// CAMPAIGN §7.2 impact checks for package C (`npm run balance`), greedy bot, Siege Veteran, seeds 1–10:
// - Mirror Flats: a bot that never moves the beam wins at most 4 of 10; the active bot moves it 15–90 times a run
//   (mean); beam damage is 8–25 % of damageDealt (mean).
// - Emerald Terraces: with the vents removed the bot wins at most 5 of 10; at least 25 eruptions a run (mean);
//   eruption damage is 8–20 % of damageDealt (mean).
import { afterAll, describe, expect, it } from 'vitest';
import { botTick, createBot, type BotOptions } from '../../src/sim/bot';
import { FIXED_DT } from '../../src/sim/constants';
import { VENTS } from '../../src/sim/mechanics/vents';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState, MapId, MechState } from '../../src/sim/types';
import { SEEDS } from './bands';

const seeds = process.env.BALANCE_SEEDS ? process.env.BALANCE_SEEDS.split(',').map(Number) : SEEDS;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const need = (n: number) => Math.ceil((n / 10) * seeds.length); // bands are "of 10"

function play(map: MapId, seed: number, opts: BotOptions = {}, noMech = false): GameState {
  const s = createGame({ seed, map, length: 'siege', difficulty: 'veteran' });
  if (noMech) delete s.mech;
  const bot = createBot(opts);
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) {
    botTick(bot, s);
    step(s, FIXED_DT);
    s.events.length = 0;
  }
  return s;
}

const report: string[] = [];

describe('CAMPAIGN C mechanic impact (Siege Veteran, greedy bot)', () => {
  it('Mirror Flats: working the beam wins the map', () => {
    const passive = seeds.map((seed) => play('mirror', seed, { mapActions: false })).filter((s) => s.phase === 'won').length;
    const moves: number[] = [], share: number[] = [];
    for (const seed of seeds) {
      const s = play('mirror', seed);
      const st = s.mech as Extract<MechState, { kind: 'beam' }>;
      moves.push(st.moves);
      share.push(st.burned / Math.max(1, s.stats.damageDealt));
    }
    report.push(`mirror: passive wins ${passive}/${seeds.length}, beam moves ${mean(moves).toFixed(1)} a run, beam damage ${(mean(share) * 100).toFixed(1)}%`);
    expect(passive).toBeLessThanOrEqual(need(4));
    expect(mean(moves)).toBeGreaterThanOrEqual(15);
    expect(mean(moves)).toBeLessThanOrEqual(90);
    expect(mean(share)).toBeGreaterThanOrEqual(0.08);
    expect(mean(share)).toBeLessThanOrEqual(0.25);
  });

  it('Emerald Terraces: the vents carry the map', () => {
    const off = seeds.map((seed) => play('terraces', seed, {}, true)).filter((s) => s.phase === 'won').length;
    // eruption damage: the vents' update hook deals nothing but eruptions, so measure damageDealt across it
    let ventDmg = 0;
    const update = VENTS.update;
    VENTS.update = (s, def, dt) => { const b = s.stats.damageDealt; update(s, def, dt); ventDmg += s.stats.damageDealt - b; };
    const eruptions: number[] = [], share: number[] = [];
    try {
      for (const seed of seeds) {
        ventDmg = 0;
        const s = play('terraces', seed);
        eruptions.push((s.mech as Extract<MechState, { kind: 'vents' }>).eruptions);
        share.push(ventDmg / Math.max(1, s.stats.damageDealt));
      }
    } finally {
      VENTS.update = update;
    }
    report.push(`terraces: mechanic-off wins ${off}/${seeds.length}, eruptions ${mean(eruptions).toFixed(1)} a run (min ${Math.min(...eruptions)}), eruption damage ${(mean(share) * 100).toFixed(1)}%`);
    expect(off).toBeLessThanOrEqual(need(5));
    expect(mean(eruptions)).toBeGreaterThanOrEqual(25);
    expect(mean(share)).toBeGreaterThanOrEqual(0.08);
    expect(mean(share)).toBeLessThanOrEqual(0.2);
  });

  afterAll(() => {
    process.stdout.write(`\nCAMPAIGN C mechanic impact\n${report.map((l) => `- ${l}`).join('\n')}\n`);
  });
});
