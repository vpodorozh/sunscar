// Win a campaign mission in the page deterministically (1.3.0 integration): the greedy bot plays the mission in Node,
// its accepted commands are recorded with their ticks, and the page replays them through the `__game` write methods at
// the same ticks. Missions are fixed-seed runs, so the page plays the identical run (and its result counts: this is
// not a replay or autoplay). The page must be at tick 0 of the mission (menu phase or just started).
import type { Page } from '@playwright/test';
import { botTick, createBot } from '../../src/sim/bot';
import type { MissionId } from '../../src/sim/ids';
import { missionConfig } from '../../src/sim/mission';
import { dequantize, Recorder, type LoggedCommand } from '../../src/sim/replay';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';

const cache = new Map<MissionId, LoggedCommand[]>();

/** The bot's accepted commands on the mission (world coordinates for the page API). Throws if the bot loses. */
export function missionBotLog(id: MissionId): LoggedCommand[] {
  const hit = cache.get(id);
  if (hit) return hit;
  const s = createGame(missionConfig(id));
  const bot = createBot();
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  if (s.phase !== 'won') throw new Error(`missionBotLog: the bot loses ${id}`);
  const log = bot.rec.log.map(({ tick, cmd }) => ({
    tick,
    cmd: cmd.c === 'fireCannon' || cmd.c === 'castOrbital' ? { ...cmd, x: dequantize(cmd.x), z: dequantize(cmd.z) } : cmd,
  }));
  cache.set(id, log);
  return log;
}

export interface PlayResult { phase: string; next: number; failed: number }

/**
 * Apply `log[from, until)` in the page (the live loop paused), advancing the sim to each command's tick. When the log
 * is exhausted, advance until the run ends.
 */
export function playMissionLog(page: Page, log: LoggedCommand[], from = 0, until = log.length): Promise<PlayResult> {
  return page.evaluate(({ log, from, until }) => {
    const g = window.__game;
    g.pause(true);
    let failed = 0;
    let i = from;
    for (; i < until; i++) {
      const { tick, cmd } = log[i]!;
      const s = g.getState();
      if (s.tick < tick) g.advance((tick - s.tick) / 60);
      const c = cmd as { c: string; [k: string]: unknown };
      const n = (k: string) => c[k] as number;
      const r = c.c === 'start' ? (g.getState().phase === 'menu' ? g.start() : undefined, { ok: true })
        : c.c === 'placeTurret' ? g.placeTurret(n('pad'), c.type as never)
        : c.c === 'upgradeTurret' ? g.upgradeTurret(n('id'))
        : c.c === 'chooseBranch' ? g.chooseBranch(n('id'), c.b as never)
        : c.c === 'sellTurret' ? g.sellTurret(n('id'))
        : c.c === 'setTargetMode' ? g.setTargetMode(n('id'), c.mode as never)
        : c.c === 'callNextWave' ? g.callNextWave()
        : c.c === 'upgradeCannon' ? g.upgradeCannon()
        : c.c === 'fireCannon' ? g.fireCannon(n('x'), n('z'))
        : c.c === 'castOrbital' ? g.castOrbital(n('x'), n('z'))
        : c.c === 'castOvercharge' ? g.castOvercharge()
        : c.c === 'chooseBoon' ? g.chooseBoon(c.id as string)
        : c.c === 'mapAction' ? g.mapAction(n('id'))
        : c.c === 'forge' ? g.forge()
        : c.c === 'fortify' ? g.fortify(c.track as never)
        : c.c === 'fireFlash' ? g.fireFlash()
        : { ok: false };
      if (!r || !(r as { ok: boolean }).ok) failed++;
    }
    if (i >= log.length) {
      for (let k = 0; k < 4000; k++) {
        const s = g.getState();
        if (s.phase === 'won' || s.phase === 'lost') break;
        g.advance(1);
      }
    }
    return { phase: g.getState().phase, next: i, failed };
  }, { log, from, until });
}
