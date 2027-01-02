// Fortress Works balance bands (docs/tech/FORTRESS.md §8), under `npm run balance`. Prints the measured tables
// (copied into docs/BALANCE.md §9). Band numbers live in bands.ts (FORTRESS block). CAMPAIGN: the registered reward
// maps join the handcrafted six.
import { afterAll, describe, expect, it } from 'vitest';
import { FIXED_DT } from '../../src/sim/constants';
import { botTick, createBot, type BotOptions } from '../../src/sim/bot';
import { continueEndless } from '../../src/sim/commands';
import { isMapRegistered } from '../../src/sim/map';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { DifficultyId, GameConfig, GameState, MapId } from '../../src/sim/types';
import { runBot } from '../unit/helpers';
import { FORTRESS, bandFor } from './bands';

interface EndlessRun { s: GameState; wonSiege: boolean; bankAtClear: Map<number, number> }

/** Bot run of a Siege config; a win is continued into endless until the Core falls. */
function runEndless(config: GameConfig, opts?: BotOptions, maxSeconds = 9000): EndlessRun {
  const s = createGame(config);
  const bot = createBot(opts);
  const bankAtClear = new Map<number, number>();
  let wonSiege = false;
  for (let i = 0; i < maxSeconds * 60; i++) {
    botTick(bot, s);
    step(s, FIXED_DT);
    for (const e of s.events) if (e.t === 'waveClear') bankAtClear.set(e.wave, s.money);
    s.events.length = 0;
    if (s.phase === 'won') { wonSiege = true; continueEndless(s); }
    if (s.phase === 'lost') break;
  }
  return { s, wonSiege, bankAtClear };
}

const lines: string[] = [];
/** CAMPAIGN §7.2: the checks also run on the three reward maps, once their package has registered them. */
const MAPS: MapId[] = [...FORTRESS.maps, ...(['mirror', 'terraces', 'veinfall'] as MapId[]).filter(isMapRegistered)];
const compare = process.env.FORT_COMPARE === '1';
const range = (xs: number[]) => (xs.length ? `${Math.min(...xs)}–${Math.max(...xs)}` : '—');

describe('fortress bands', () => {
  for (const map of MAPS) {
    for (const difficulty of ['veteran', 'recruit'] as DifficultyId[]) {
      it(`endless ${map}:${difficulty}`, () => {
        const band = FORTRESS.endlessFall[difficulty]!;
        // FORT_COMPARE=1 also measures the same runs without the fortress (the "today" column of BALANCE §9)
        const off = compare ? FORTRESS.seeds.map((seed) => runEndless({ seed, map, length: 'siege', difficulty }, { fortress: 'off' })) : [];
        const on = FORTRESS.seeds.map((seed) => runEndless({ seed, map, length: 'siege', difficulty }));
        const cont = on.filter((r) => r.wonSiege);
        const offCont = off.filter((r) => r.wonSiege);
        lines.push(`| ${map} · ${difficulty} | ${range(offCont.map((r) => r.s.wave))} | ${range(cont.map((r) => r.s.wave))} | ${range(offCont.map((r) => r.s.money))} | ${range(cont.map((r) => r.s.money))} | ${range(cont.map((r) => r.s.fort?.forged ?? 0))} | ${range(cont.map((r) => r.s.fort?.flashes ?? 0))} |`);
        for (const r of cont) {
          expect(r.s.wave, `${map}:${difficulty} seed ${r.s.seed} fell`).toBeGreaterThanOrEqual(band[0]);
          expect(r.s.wave, `${map}:${difficulty} seed ${r.s.seed} fell`).toBeLessThanOrEqual(band[1]);
          expect(r.s.money, `${map}:${difficulty} seed ${r.s.seed} bank`).toBeLessThanOrEqual(FORTRESS.bankAtFall);
        }
      });
    }
  }

  it('glasspan siege veteran spends its surplus', () => {
    const { afterWave, max } = FORTRESS.glasspanBank;
    for (const seed of FORTRESS.seeds) {
      const r = runEndless({ seed, map: 'glasspan', length: 'siege', difficulty: 'veteran' }, undefined, 3600);
      for (const [w, bank] of r.bankAtClear) if (w > afterWave && w <= r.s.mods.finalWave) expect(bank, `seed ${seed} wave ${w}`).toBeLessThan(max);
    }
  });

  for (const map of MAPS) {
    it(`rush is not better ${map}`, () => {
      const cfg = (seed: number) => ({ seed, map, length: 'siege' as const, difficulty: 'veteran' as const });
      const greedy = FORTRESS.seeds.map((seed) => runBot(cfg(seed), 3600, { fortress: 'off' }));
      const rush = FORTRESS.seeds.map((seed) => runBot(cfg(seed), 3600, { fortress: 'rush' }));
      const gw = greedy.filter((s) => s.phase === 'won');
      const rw = rush.filter((s) => s.phase === 'won');
      lines.push(`| rush ${map} · siege · veteran | ${gw.length}/5, core ${range(gw.map((s) => s.coreHp))} | ${rw.length}/5, core ${range(rw.map((s) => s.coreHp))} · fell ${range(rush.filter((s) => s.phase === 'lost').map((s) => s.wave))} |`);
      expect(rw.length).toBeLessThanOrEqual(gw.length + FORTRESS.rushExtraWins);
      for (const s of rw) expect(s.coreHp, `seed ${s.seed}`).toBeLessThanOrEqual(FORTRESS.rushWinCoreFrac * s.mods.startCore);
    });

    // Rush must not stretch a Scorched run: it loses every seed, never later than the cell's Scorched band. Falling
    // EARLIER than the band is allowed (Glasspan rush falls at W11 against greedy W13: the early fortress is a worse
    // buy, which is what this guard protects; FORTRESS §8 deviation, recorded in docs/BALANCE.md §9).
    it(`rush scorched ${map}`, () => {
      const [, hi] = bandFor(map as MapId, 'siege', 'scorched').lossWaveFrac!;
      const rush = FORTRESS.seeds.map((seed) => runBot({ seed, map, length: 'siege', difficulty: 'scorched' }, 3600, { fortress: 'rush' }));
      lines.push(`| rush ${map} · siege · scorched | fell ${rush.map((s) => (s.phase === 'lost' ? s.wave : 'WON')).join(', ')} |`);
      for (const s of rush) {
        expect(s.phase, `seed ${s.seed}`).toBe('lost');
        expect(s.wave).toBeLessThanOrEqual(Math.floor(hi * s.mods.finalWave));
      }
    });
  }

  afterAll(() => {
    console.log(`\n| Cell | Falls at (off) | Falls at (fortress) | Banked at fall (off) | Banked (fortress) | Crystals | Flashes |\n|---|---|---|---|---|---|---|\n${lines.join('\n')}\n`);
  });
});
