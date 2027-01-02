// CAMPAIGN §7.2 Veinfall checks (`npm run balance`), Siege Veteran, greedy bot, seeds 1–10: wins and median core
// inside VEINFALL_BAND; with the vein mechanic removed the bot wins at most `offWins`; the veins pay between
// `paid[0]` and `paid[1]` bonus Solite a run (mean); and the veins get mined (the fullest vein ends at most `leftFrac`
// full, mean over runs). The standard 6 matrix cells run in matrix.test.ts; the fortress checks in fortress.test.ts.
import { describe, expect, it } from 'vitest';
import { botTick, createBot } from '../../src/sim/bot';
import { FIXED_DT } from '../../src/sim/constants';
import { getMap } from '../../src/sim/map';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState, MechState } from '../../src/sim/types';
import { SEEDS, VEINFALL_BAND } from './bands';

const seeds = process.env.BALANCE_SEEDS ? process.env.BALANCE_SEEDS.split(',').map(Number) : SEEDS;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : NaN;
};
type VeinSt = Extract<MechState, { kind: 'veins' }>;

function play(seed: number, noMech = false): GameState {
  const s = createGame({ seed, map: 'veinfall', length: 'siege', difficulty: 'veteran' });
  if (noMech) delete s.mech;
  const bot = createBot();
  for (let i = 0; i < 60 * 3600 && s.phase !== 'won' && s.phase !== 'lost'; i++) {
    botTick(bot, s);
    step(s, FIXED_DT);
    s.events.length = 0;
  }
  return s;
}

describe('Veinfall (CAMPAIGN §7.2)', () => {
  it('Siege Veteran band, mechanic impact, veins mined', () => {
    const def = getMap('veinfall').mechanic!;
    if (def.kind !== 'veins') throw new Error('veins');
    const on = seeds.map((seed) => play(seed));
    const off = seeds.map((seed) => play(seed, true));
    const won = on.filter((s) => s.phase === 'won');
    const offWins = off.filter((s) => s.phase === 'won').length;
    const paid = on.map((s) => (s.mech as VeinSt).paid);
    const fullest = on.map((s) => Math.max(...(s.mech as VeinSt).left) / def.reserve);
    const core = median(won.map((s) => s.coreHp));
    process.stdout.write(`\nveinfall: wins ${won.length}/${seeds.length} (${on.map((s) => (s.phase === 'won' ? `W${s.coreHp}` : `L${s.wave}`)).join(' ')}), median core ${core}, mechanic-off wins ${offWins} (${off.map((s) => (s.phase === 'won' ? `W${s.coreHp}` : `L${s.wave}`)).join(' ')}), paid ${mean(paid).toFixed(0)} (${paid.join(' ')}), fullest vein ${(mean(fullest) * 100).toFixed(0)}% (${fullest.map((f) => Math.round(f * 100)).join(' ')})\n`);
    if (process.env.BALANCE_ENFORCE === '0') return;
    const n = (k: number) => Math.round((k / 10) * seeds.length);
    expect(won.length).toBeGreaterThanOrEqual(n(VEINFALL_BAND.wins[0]));
    expect(won.length).toBeLessThanOrEqual(n(VEINFALL_BAND.wins[1]));
    expect(core).toBeGreaterThanOrEqual(VEINFALL_BAND.medianCore[0]);
    expect(core).toBeLessThanOrEqual(VEINFALL_BAND.medianCore[1]);
    expect(offWins).toBeLessThanOrEqual(n(VEINFALL_BAND.offWins));
    expect(mean(paid)).toBeGreaterThanOrEqual(VEINFALL_BAND.paid[0]);
    expect(mean(paid)).toBeLessThanOrEqual(VEINFALL_BAND.paid[1]);
    expect(mean(fullest)).toBeLessThanOrEqual(VEINFALL_BAND.leftFrac);
  });
});
