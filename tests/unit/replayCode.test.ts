// P4-C replay link codec: round trips, link size of a full Siege run against REPLAY_CAP, and hostile input.
import { describe, expect, it } from 'vitest';
import {
  MAX_CODE_CHARS, MAX_RAW_BYTES, REPLAY_CAP, decodeReplay, deflateRaw, encodeReplay, encodeReplayRaw, inflateRaw, packReplay,
  replayFromHash, replayId, toBase64Url, unpackReplay,
} from '../../src/app/replayCode';
import { shareUrl } from '../../src/app/share';
import { dailyConfig } from '../../src/app/rotation';
import { checkDaily } from '../../src/app/replayCode';
import { encode } from '../../src/app/runCode';
import { botTick, createBot } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { Recorder, SIM_VERSION, claimOf, replayConfigOf, verifyReplay, type Replay } from '../../src/sim/replay';
import type { GameConfig } from '../../src/sim/types';
import fixture from '../e2e/fixtures/replay-scar.json';

function botReplay(cfg: GameConfig): Replay {
  const s = createGame(cfg);
  const bot = createBot();
  bot.rec = new Recorder();
  while (s.phase !== 'won' && s.phase !== 'lost') { botTick(bot, s); step(s, 1 / 60); s.events.length = 0; }
  return { simVersion: SIM_VERSION, config: replayConfigOf(s.config), log: bot.rec.log, claim: claimOf(s) };
}

const sample: Replay = {
  simVersion: SIM_VERSION,
  config: { seed: -123456, map: 'twinmaw', length: 'skirmish', difficulty: 'scorched', mutators: ['swarm', 'overclock'], perks: ['veins'], opening: 'firstRun', daily: 3 },
  log: [
    { tick: 0, cmd: { c: 'start' } },
    { tick: 2, cmd: { c: 'placeTurret', pad: 4, type: 'mine' } },
    { tick: 9, cmd: { c: 'fireCannon', x: -32768, z: 32767 } },
    { tick: 9, cmd: { c: 'castOrbital', x: 32767, z: -32768 } },
    { tick: 30, cmd: { c: 'setTargetMode', id: 7, mode: 'closest' } },
    { tick: 31, cmd: { c: 'chooseBranch', id: 7, b: 'B' } },
    { tick: 40, cmd: { c: 'chooseBoon', id: 'minefocus' } },
    { tick: 41, cmd: { c: 'upgradeTurret', id: 999_999 } },
    { tick: 42, cmd: { c: 'sellTurret', id: 1 } },
    { tick: 43, cmd: { c: 'cycleTargetMode', id: 2 } },
    { tick: 44, cmd: { c: 'callNextWave' } },
    { tick: 45, cmd: { c: 'upgradeCannon' } },
    { tick: 46, cmd: { c: 'castOvercharge' } },
    { tick: 47, cmd: { c: 'continueEndless' } },
  ],
  claim: { tick: 100, score: 123_456, rngState: -99 },
};

describe('codec', () => {
  it('pack/unpack round-trips every command and config field', () => {
    expect(unpackReplay(packReplay(sample))).toEqual(sample);
    const minimal: Replay = { simVersion: SIM_VERSION, config: { seed: 5 }, log: [], claim: { tick: 0, score: 0, rngState: 5 } };
    expect(unpackReplay(packReplay(minimal))).toEqual(minimal);
  });

  it('encode/decode round-trips through deflate-raw and the raw variant', async () => {
    const text = await encodeReplay(sample);
    expect(text).toMatch(/^D[A-Za-z0-9_-]+$/);
    expect(await decodeReplay(text!)).toEqual(sample);
    expect(await decodeReplay(encodeReplayRaw(sample))).toEqual(sample);
  });

  it('a full bot Siege run on The Scar fits a link under REPLAY_CAP and verifies after the round trip', async () => {
    const r = botReplay({ seed: 1 });
    const text = (await encodeReplay(r))!;
    const url = shareUrl('https://vpodorozh.github.io/sunscar/?test', encode({ map: 'scar', length: 'siege', difficulty: 'veteran', mutators: [], seed: 1, target: r.claim.score }), text);
    expect(url).toContain('#r=');
    expect(url.length).toBeLessThanOrEqual(REPLAY_CAP);
    const back = await decodeReplay(replayFromHash(new URL(url).hash)!);
    expect(back).toEqual(r);
    expect(verifyReplay(back).status).toBe('verified');
  }, 30_000);

  it('shareUrl drops the hash past REPLAY_CAP or for a non-base64url replay', () => {
    const href = 'https://x.test/sunscar/?c=old#r=Dold';
    expect(shareUrl(href, 'abcd', 'D' + 'A'.repeat(REPLAY_CAP))).toBe('https://x.test/sunscar/?c=abcd');
    expect(shareUrl(href, 'abcd', 'D<script>')).toBe('https://x.test/sunscar/?c=abcd');
    expect(shareUrl(href, 'abcd', 'Dabc')).toBe('https://x.test/sunscar/?c=abcd#r=Dabc');
    expect(shareUrl(href, 'abcd')).toBe('https://x.test/sunscar/?c=abcd');
  });

  it('replayFromHash reads only the exact #r= shape', () => {
    expect(replayFromHash('#r=Dabc_-')).toBe('Dabc_-');
    for (const h of ['', '#', '#r=', '#r=Xabc', '#r=D<img>', '#x=Dabc', '#r=Dabc&x=1', `#r=D${'a'.repeat(MAX_CODE_CHARS)}`]) expect(replayFromHash(h)).toBeNull();
    expect(replayId('Dabc')).toMatch(/^[0-9a-f]{8}$/);
    expect(replayId('Dabc')).not.toBe(replayId('Dabd'));
  });
});

describe('hostile input', () => {
  it('rejects oversize text, bad alphabet, unknown kinds', async () => {
    expect(await decodeReplay('D' + 'A'.repeat(MAX_CODE_CHARS))).toBe('too-long');
    expect(await decodeReplay('D$$$$')).toBe('malformed');
    expect(await decodeReplay('Zabcd')).toBe('malformed');
    expect(await decodeReplay('')).toBe('malformed');
    expect(await decodeReplay(undefined as unknown as string)).toBe('malformed');
  });

  it('a decompression bomb is cut off at MAX_RAW_BYTES', async () => {
    const bomb = await deflateRaw(new Uint8Array(2 * 1024 * 1024)); // 2 MiB of zeros → a few KiB compressed
    expect(bomb.length).toBeLessThan(MAX_CODE_CHARS);
    expect(await inflateRaw(bomb)).toBeNull();
    expect(await decodeReplay(`D${toBase64Url(bomb)}`)).toMatch(/oversize|too-long/);
    const small = await deflateRaw(new Uint8Array(MAX_RAW_BYTES + 1));
    expect(await decodeReplay(`D${toBase64Url(small)}`)).toBe('oversize');
  });

  it('garbage compressed data and truncated payloads are rejected', async () => {
    expect(await decodeReplay(`D${toBase64Url(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))}`)).toMatch(/oversize|malformed/);
    const raw = packReplay(sample);
    for (let n = 0; n < raw.length; n++) expect(unpackReplay(raw.slice(0, n)), `truncated at ${n}`).toBeNull();
    expect(unpackReplay(new Uint8Array([...raw, 0]))).toBeNull(); // trailing byte
  });

  it('out-of-range fields are rejected', () => {
    const raw = packReplay(sample);
    const at = (patch: (b: Uint8Array) => void) => { const b = raw.slice(); patch(b); return unpackReplay(b); };
    expect(at((b) => { b[0] = 2; })).toBeNull(); // format
    expect(at((b) => { b[2] = 9; })).toBeNull(); // map index
    expect(at((b) => { b[3] = 0xff; })).toBeNull(); // length/difficulty byte
    // command count past MAX_COMMANDS
    const huge: Replay = { ...sample, log: new Array(20_001).fill(0).map(() => ({ tick: 0, cmd: { c: 'start' } as const })) };
    expect(unpackReplay(packReplay(huge))).toBeNull();
    // an unknown opcode
    const bad = packReplay({ ...sample, log: [{ tick: 0, cmd: { c: 'start' } }] });
    bad[bad.length - 2] = 200; // the single opcode byte (followed by one delta byte)
    expect(unpackReplay(bad)).toBeNull();
  });

  it('every single-byte corruption of a real payload is rejected or fails verification, never crashes', () => {
    const r = botReplay({ seed: 4, length: 'skirmish' });
    const raw = packReplay(r);
    let verified = 0;
    for (let i = 0; i < raw.length; i += 7) {
      const b = raw.slice();
      b[i] = b[i]! ^ 0x5a;
      const back = unpackReplay(b);
      if (back && verifyReplay(back).status === 'verified') verified++;
    }
    // a flip may land in a no-op argument (a mode change on a sold turret, a missed shot), but the claim is checked
    expect(verified).toBeLessThan(Math.ceil(raw.length / 7) / 4);
  }, 60_000);
});

describe('committed e2e fixture', () => {
  it('still verifies on this engine (a sim change that breaks it must bump SIM_VERSION and regenerate)', async () => {
    const r = await decodeReplay(fixture.hash);
    expect(typeof r).toBe('object');
    const v = verifyReplay(r);
    expect(v).toMatchObject({ status: 'verified', score: fixture.score });
  });
});

describe('daily binding (spoofed daily replays)', () => {
  const now = Date.UTC(2027, 0, 5, 12); // day index 4
  const real = replayConfigOf(dailyConfig('2027-01-03')); // day index 2

  it("a genuine past or today's daily is accepted; a non-daily replay is 'none'", () => {
    expect(checkDaily(real, now)).toBe('ok');
    expect(checkDaily(replayConfigOf(dailyConfig('2027-01-05')), now)).toBe('ok');
    const { daily: _d, ...plain } = real;
    expect(checkDaily(plain, now)).toBe('none');
  });

  it('any field off the derived daily config is a mismatch', () => {
    const other = dailyConfig('2027-01-04');
    const spoofs = [
      { ...real, seed: real.seed + 1 },
      { ...real, seed: other.seed }, // another day's seed under this day's label
      { ...real, map: real.map === 'scar' ? 'glasspan' : 'scar' },
      { ...real, length: real.length === 'siege' ? 'skirmish' : 'siege' },
      { ...real, difficulty: 'recruit' },
      { ...real, mutators: [] },
      { ...real, mutators: [...(real.mutators ?? [])].reverse() },
      { ...real, mutators: [...(real.mutators ?? []), 'overclock', 'budget'] },
      { ...real, perks: ['veins'] },
      { ...real, opening: 'firstRun' },
      { ...real, map: undefined },
    ] as const;
    for (const s of spoofs) expect(checkDaily(s as never, now), JSON.stringify(s)).toBe('mismatch');
  });

  it('a day later than today (UTC) is rejected, even when its config is genuine', () => {
    expect(checkDaily(replayConfigOf(dailyConfig('2027-01-06')), now)).toBe('future');
    expect(checkDaily({ ...real, daily: 99_999 }, now)).toBe('future');
  });

  it('a spoofed daily survives the codec round trip and is still caught', async () => {
    const r: Replay = { simVersion: SIM_VERSION, config: { ...real, difficulty: 'recruit' }, log: [], claim: { tick: 0, score: 0, rngState: real.seed } };
    const back = await decodeReplay((await encodeReplay(r))!);
    expect(typeof back).toBe('object');
    expect(checkDaily((back as Replay).config, now)).toBe('mismatch');
  });
});
