import { describe, expect, it } from 'vitest';
import { botTick, createBot, type Bot } from '../../src/sim/bot';
import { FIXED_DT } from '../../src/sim/constants';
import { drainEvents, type GameEvent } from '../../src/sim/events';
import { deserialize, serialize, SERIAL_VERSION } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import type { GameState } from '../../src/sim/types';

function tick(bot: Bot, s: GameState): GameEvent[] {
  botTick(bot, s);
  step(s, FIXED_DT);
  return drainEvents(s);
}

/**
 * Bot game run to the step where wave `wave` clears (the autosave moment). Past wave ~3 the next wave is already
 * marching when the previous one clears, so this state carries live enemies, spawners and projectiles.
 */
function toClear(seed: number, wave: number, opts: Parameters<typeof createBot>[0] = {}): { s: GameState; bot: Bot } {
  const s = createGame({ seed });
  const bot = createBot(opts);
  for (let i = 0; i < 3600 * 60; i++) {
    if (tick(bot, s).some((e) => e.t === 'waveClear' && e.wave === wave)) return { s, bot };
    if (s.phase === 'lost' || s.phase === 'won') break;
  }
  throw new Error('wave never cleared');
}

function playBoth(a: GameState, botA: Bot, b: GameState, seconds: number): void {
  const botB: Bot = JSON.parse(JSON.stringify(botA));
  const evA: GameEvent[] = [];
  const evB: GameEvent[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    evA.push(...tick(botA, a));
    evB.push(...tick(botB, b));
  }
  expect(evA.length).toBeGreaterThan(0);
  expect(b).toEqual(a);
  expect(evB).toEqual(evA);
}

describe('serialize / deserialize', () => {
  it('round-trip determinism: restored at the wave-4 clear (seed 3), both play 120 s identically', () => {
    const { s: a, bot } = toClear(3, 4);
    expect(a.turrets.length).toBeGreaterThan(0);
    const b = deserialize(serialize(a));
    expect(b).not.toBeNull();
    expect(b).toEqual(a);
    playBoth(a, bot, b!, 120);
  });

  it('round-trip determinism from a clean inter-wave gap (wave 2, no early calls)', () => {
    const { s: a, bot } = toClear(3, 2, { callEarly: false });
    expect(a.enemies.length + a.spawners.length).toBe(0);
    expect(a.countdown).toBeGreaterThan(0);
    playBoth(a, bot, deserialize(serialize(a))!, 120);
  });

  it('keeps projectiles, spawners and mid-wave state', () => {
    const s = createGame({ seed: 7 });
    const bot = createBot();
    for (let i = 0; i < 90 * 60; i++) tick(bot, s);
    expect(s.enemies.length + s.projectiles.length).toBeGreaterThan(0);
    const r = deserialize(serialize(s))!;
    expect(r).toEqual(s);
    // detached copy: no shared references
    if (s.projectiles[0]) expect(r.projectiles[0]!.stats).not.toBe(s.projectiles[0]!.stats);
    expect(r.pads).not.toBe(s.pads);
  });

  it('carries Infinity and -0 exactly; rejects NaN', () => {
    const s = createGame({ seed: 2 });
    s.combo.timer = -0;
    s.abilities.cannon.cd = Infinity;
    const r = deserialize(serialize(s))!;
    expect(Object.is(r.combo.timer, -0)).toBe(true);
    expect(r.abilities.cannon.cd).toBe(Infinity);
    s.money = NaN;
    expect(() => serialize(s)).toThrow();
  });

  it('drops events', () => {
    const s = createGame({ seed: 2 });
    s.events.push({ t: 'waveClear', wave: 1, bonus: 1 });
    expect(deserialize(serialize(s))!.events).toEqual([]);
    expect(s.events).toHaveLength(1);
  });

  it('version mismatch → null', () => {
    const str = serialize(createGame({ seed: 1 }));
    expect(str.startsWith(`{"sv":${SERIAL_VERSION},`)).toBe(true);
    expect(deserialize(str.replace(`"sv":${SERIAL_VERSION}`, `"sv":${SERIAL_VERSION + 1}`))).toBeNull();
  });

  it('garbage → null', () => {
    for (const g of ['', 'null', '{', '[]', '{"sv":1}', '{"sv":1,"state":{}}', '{"sv":1,"state":{"seed":"x"}}']) expect(deserialize(g), g).toBeNull();
    const doc = JSON.parse(serialize(createGame({ seed: 1 })));
    doc.state.pads = doc.state.pads.slice(1);
    expect(deserialize(JSON.stringify(doc))).toBeNull();
    const doc2 = JSON.parse(serialize(createGame({ seed: 1 })));
    doc2.state.phase = 'paused';
    expect(deserialize(JSON.stringify(doc2))).toBeNull();
  });
});
