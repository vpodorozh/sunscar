// 1.1.0 integration (MAPS2 × Fortress Works): the opcode table carries both appended families at distinct codes, a
// recorded Nightbloom run that switches the gate AND forges / fortifies verifies and round-trips the link codec, and a
// committed link using both families still decodes and verifies (golden fixture: an opcode or sim change breaks it).
// Re-record only with an opcode / SIM_VERSION change:  REPLAY11_RECORD=1 npx vitest run tests/unit/release11.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeReplay, encodeReplay, packReplay, unpackReplay } from '../../src/app/replayCode';
import { botTick, createBot } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { COMMAND_CODES, Recorder, SIM_VERSION, claimOf, replayConfigOf, verifyReplay, type Replay } from '../../src/sim/replay';

const FIXTURE = join(__dirname, 'fixtures/replay-nightbloom-fort.json');
const RECORD = process.env.REPLAY11_RECORD === '1';

function nightbloomFortReplay(): Replay {
  // rush: ARRAY from wave 8, so fortress commands land mid-run next to the gate toggles
  const s = createGame({ seed: 2, map: 'nightbloom', length: 'siege', difficulty: 'recruit' });
  const bot = createBot({ fortress: 'rush' });
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  return { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) };
}

describe('1.1.0 opcode table', () => {
  it('MAPS2 and Fortress Works opcodes are appended at distinct codes after continueEndless', () => {
    expect(COMMAND_CODES.indexOf('continueEndless')).toBe(13);
    expect(COMMAND_CODES.indexOf('mapAction')).toBe(14);
    expect(COMMAND_CODES.indexOf('forge')).toBe(15);
    expect(COMMAND_CODES.indexOf('fortify')).toBe(16);
    expect(COMMAND_CODES.indexOf('fireFlash')).toBe(17);
    expect(new Set(COMMAND_CODES).size).toBe(COMMAND_CODES.length);
  });

  it('a hand-written log mixing both families round-trips; each family decodes to its own command', () => {
    const r: Replay = {
      simVersion: SIM_VERSION,
      config: { seed: 7, map: 'nightbloom', length: 'siege', difficulty: 'veteran' },
      log: [
        { tick: 1, cmd: { c: 'start' } },
        { tick: 60, cmd: { c: 'mapAction', id: 0 } },
        { tick: 61, cmd: { c: 'forge' } },
        { tick: 62, cmd: { c: 'fortify', track: 'battery' } },
        { tick: 63, cmd: { c: 'fortify', track: 'flash' } },
        { tick: 64, cmd: { c: 'fireFlash' } },
        { tick: 65, cmd: { c: 'mapAction', id: 15 } },
      ],
      claim: { tick: 70, score: 0, rngState: 1 },
    };
    const bytes = packReplay(r);
    expect(unpackReplay(bytes)).toEqual(r);
  });
});

describe('1.1.0 recorded run (Nightbloom, gate + fortress)', () => {
  it('the bot switches the gate and fortifies; the replay verifies and the link round-trips', async () => {
    const r = nightbloomFortReplay();
    const kinds = new Set(r.log.map((e) => e.cmd.c));
    for (const c of ['mapAction', 'forge', 'fortify'] as const) expect(kinds.has(c), c).toBe(true);
    const v = verifyReplay(r);
    expect(v.status).toBe('verified');
    const code = await encodeReplay(r);
    expect(code).not.toBeNull();
    const back = await decodeReplay(code!);
    expect(back).toEqual(r);
    if (RECORD) writeFileSync(FIXTURE, JSON.stringify({ hash: code, score: r.claim.score }, null, 1) + '\n');
  }, 120_000);

  it('the committed link still decodes and verifies', async () => {
    expect(existsSync(FIXTURE)).toBe(true);
    const fx = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { hash: string; score: number };
    const r = await decodeReplay(fx.hash);
    expect(typeof r).toBe('object');
    expect(verifyReplay(r as Replay)).toMatchObject({ status: 'verified', score: fx.score });
  });
});
