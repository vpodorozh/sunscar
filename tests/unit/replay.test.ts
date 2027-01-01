// P4-C verified replays: record → playback equality, headless verification, the Game playback mode, recordability.
import { describe, expect, it } from 'vitest';
import { createBus } from '../../src/app/bus';
import { Game } from '../../src/app/game';
import { parseParams } from '../../src/app/params';
import { botTick, createBot } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { serialize, deserialize } from '../../src/sim/serialize';
import {
  MAX_TICKS, Recorder, SIM_VERSION, XZ_QUANTUM, claimOf, quantize, replayConfigOf, runReplay, validateReplay, verifyReplay,
  type Replay,
} from '../../src/sim/replay';
import type { GameConfig, GameState, MapId } from '../../src/sim/types';

const replayOf = (s: GameState, log: readonly Replay['log'][number][]): Replay => ({ simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: [...log], claim: claimOf(s) });
const strip = (s: GameState) => ({ ...s, events: [] });

/** A scripted human-ish run through the Game API (unquantised coordinates, mode changes, a sale, early calls). */
function scripted(map: MapId, seed: number): Game {
  const g = new Game(parseParams(`?seed=${seed}&map=${map}&test`), createBus());
  g.newRun({ map, seed }, false);
  expect(g.start().ok).toBe(true);
  const pads = g.state.pads;
  g.placeTurret(0, 'pulse');
  g.placeTurret(Math.min(3, pads.length - 1), 'mortar');
  g.callNextWave(); // pre-game skip
  for (let i = 0; i < 240; i++) {
    g.advance(1.3);
    const e = g.state.enemies[0];
    if (e) g.fireCannon(e.x + 0.123, e.z - 0.377);
    if (i === 20) g.setTargetMode(g.state.turrets[0]!.id, 'strongest');
    if (i === 30) g.cycleTargetMode(g.state.turrets[0]!.id);
    if (i === 40 && e) g.castOrbital(e.x + 0.01, e.z);
    if (i % 25 === 10) { const t = g.state.turrets[0]; if (t) g.upgradeTurret(t.id); }
    if (i === 60) g.castOvercharge();
    if (i === 80) { const t = g.state.turrets[1]; if (t) g.sellTurret(t.id); }
    if (i === 90) g.placeTurret(Math.min(5, pads.length - 1), 'arc');
    if (i % 17 === 0) g.callNextWave();
    if (g.state.phase === 'lost' || g.state.phase === 'won') break;
  }
  return g;
}

describe('record → playback', () => {
  for (const [map, seed] of [['scar', 11], ['glasspan', 12], ['twinmaw', 13]] as const) {
    it(`scripted run on ${map} replays to an identical state and verifies`, () => {
      const g = scripted(map, seed);
      expect(g.recordable).toBe(true);
      const r = replayOf(g.state, g.replayLog());
      expect(r.log.some((e) => e.cmd.c === 'fireCannon')).toBe(true);
      const { state, end, failed } = runReplay(r);
      expect(end).toBe('done');
      expect(failed).toBe(0);
      expect(strip(state)).toEqual(strip(g.state));
      expect(verifyReplay(r).status).toBe('verified');
    });
  }

  it('fire and orbital targets reach the sim quantised', () => {
    expect(quantize(1.13) * XZ_QUANTUM).toBe(1.25);
    const g = new Game(parseParams('?seed=3&test'), createBus());
    g.start();
    g.advance(20);
    g.fireCannon(10.13, -7.6);
    const cmd = g.replayLog().at(-1)!.cmd;
    expect(cmd).toEqual({ c: 'fireCannon', x: 41, z: -30 });
  });

  it('bot-driven full Siege run on The Scar verifies (recorder on the bot)', () => {
    const s = createGame({ seed: 1 });
    const bot = createBot();
    bot.rec = new Recorder();
    while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
    const r = replayOf(s, bot.rec.log);
    expect(r.log.length).toBeGreaterThan(100);
    const v = verifyReplay(r);
    expect(v).toMatchObject({ status: 'verified', score: r.claim.score });
  }, 30_000);

  it('Gauntlet: a victory, CONTINUE, and a boon pick replay exactly', () => {
    const cfg: GameConfig = { seed: 7, length: 'skirmish', difficulty: 'recruit' };
    const s = createGame(cfg);
    const bot = createBot();
    bot.rec = new Recorder();
    let guard = 0;
    while (s.phase !== 'won' && s.phase !== 'lost' && guard++ < MAX_TICKS) { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
    expect(s.phase).toBe('won');
    expect(bot.rec.exec(s, { c: 'continueEndless' }).ok).toBe(true);
    guard = 0;
    while (s.phase !== 'lost' && !bot.rec.log.some((e) => e.cmd.c === 'chooseBoon') && guard++ < MAX_TICKS) { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
    expect(bot.rec.log.some((e) => e.cmd.c === 'chooseBoon')).toBe(true);
    for (let i = 0; i < 600; i++) { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
    const r = replayOf(s, bot.rec.log);
    const { state } = runReplay(r);
    expect(strip(state)).toEqual(strip(s));
    expect(verifyReplay(r).status).toBe('verified');
  }, 60_000);
});

describe('verification', () => {
  const base = () => {
    const g = scripted('scar', 21);
    return replayOf(g.state, g.replayLog());
  };

  it('a tampered claim or command is a mismatch, never verified', () => {
    const r = base();
    expect(verifyReplay({ ...r, claim: { ...r.claim, score: r.claim.score + 1 } }).status).toBe('mismatch');
    expect(verifyReplay({ ...r, claim: { ...r.claim, rngState: r.claim.rngState ^ 1 } }).status).toBe('mismatch');
    const i = r.log.findIndex((e) => e.cmd.c === 'placeTurret');
    expect(verifyReplay({ ...r, log: r.log.filter((_, k) => k !== i) }).status).toBe('mismatch'); // one build fewer
    const more = [...r.log];
    more.splice(i + 1, 0, { tick: r.log[i]!.tick, cmd: { c: 'placeTurret', pad: 6, type: 'lance' } });
    expect(verifyReplay({ ...r, log: more }).status).toBe('mismatch'); // one build more
  });

  it('version gates', () => {
    const r = base();
    expect(verifyReplay({ ...r, simVersion: SIM_VERSION - 1 }).status).toBe('older');
    expect(verifyReplay({ ...r, simVersion: SIM_VERSION + 1 }).status).toBe('newer');
  });

  it('structural validation rejects out-of-range and unordered input', () => {
    const r = base();
    expect(validateReplay(r)).not.toBeNull();
    const bad: unknown[] = [
      null, 42, { ...r, config: { seed: 1.5 } }, { ...r, config: { seed: 1, map: 'atlantis' } },
      { ...r, config: { seed: 1, startWave: 5, god: true, mutators: ['nope'] } },
      { ...r, claim: { ...r.claim, tick: MAX_TICKS + 1 } },
      { ...r, log: [{ tick: 5, cmd: { c: 'start' } }, { tick: 4, cmd: { c: 'callNextWave' } }] },
      { ...r, log: [{ tick: 0, cmd: { c: 'placeTurret', pad: 0, type: '<img src=x>' } }] },
      { ...r, log: [{ tick: 0, cmd: { c: 'eval' } }] },
      { ...r, log: [{ tick: r.claim.tick + 1, cmd: { c: 'start' } }] },
      { ...r, log: new Array(20_001).fill({ tick: 0, cmd: { c: 'start' } }) },
    ];
    for (const b of bad) expect(validateReplay(b)).toBeNull();
    expect(verifyReplay(bad[6]).status).toBe('invalid');
  });

  it('a log that can never come due stalls instead of looping', () => {
    const s = createGame({ seed: 1 });
    const r: Replay = { simVersion: SIM_VERSION, config: { seed: 1 }, log: [{ tick: 50, cmd: { c: 'start' } }], claim: { tick: 60, score: 0, rngState: 1 } };
    expect(runReplay(r).end).toBe('stalled');
    expect(verifyReplay(r).status).toBe('mismatch');
    expect(s.tick).toBe(0);
  });
});

describe('Game playback mode', () => {
  it('plays the log, refuses player commands, emits no bus events; restart leaves without retry', () => {
    const g0 = scripted('scar', 31);
    const r = replayOf(g0.state, g0.replayLog());
    const bus = createBus(1000);
    const g = new Game(parseParams('?seed=5&test'), bus);
    g.startPlayback(r);
    expect(g.replaying).toBe(true);
    expect(g.recordable).toBe(false);
    expect(g.placeTurret(0, 'pulse')).toEqual({ ok: false, reason: 'phase' });
    expect(g.start()).toEqual({ ok: false, reason: 'phase' });
    expect(g.chooseBoon('hotrounds')).toEqual({ ok: false, reason: 'phase' });
    g.advance(r.claim.tick / 60 + 60);
    expect(strip(g.state)).toEqual(strip(g0.state));
    expect(g.playbackInfo()!.failed).toBe(0);
    expect(bus.recent()).toEqual([]);
    g.setSpeed(4);
    expect(g.loop.speed).toBe(4);
    g.restart(false);
    expect(g.replaying).toBe(false);
    expect(bus.recent().map((e) => e.e)).not.toContain('retry');
    expect(g.state.phase).toBe('menu');
    expect(g.placeTurret(0, 'pulse')).toEqual({ ok: false, reason: 'phase' }); // menu, normal refusal
  });

  it('stopPlayback returns to a fresh start screen', () => {
    const g0 = scripted('glasspan', 32);
    const g = new Game(parseParams('?seed=5&test'), createBus());
    g.startPlayback(replayOf(g0.state, g0.replayLog()));
    g.advance(5);
    g.stopPlayback();
    expect(g.replaying).toBe(false);
    expect(g.state.phase).toBe('menu');
    expect(g.replayLog()).toEqual([]);
  });
});

describe('recordability', () => {
  it('debug params, autoplay and resumed runs are not recordable', () => {
    for (const q of ['?seed=1&wave=5', '?seed=1&money=9999', '?seed=1&god', '?seed=1&autoplay']) {
      const g = new Game(parseParams(q), createBus());
      g.start();
      expect(g.recordable, q).toBe(false);
    }
    const g = new Game(parseParams('?seed=1'), createBus());
    g.start();
    g.advance(10);
    expect(g.recordable).toBe(true);
    g.replaceState(deserialize(serialize(g.state))!);
    expect(g.recordable).toBe(false);
    g.restart();
    expect(g.recordable).toBe(true);
    expect(g.replayLog()).toEqual([{ tick: 0, cmd: { c: 'start' } }]);
  });
});
