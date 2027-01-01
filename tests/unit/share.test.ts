import { describe, expect, it } from 'vitest';
import { deliver, pageUrl, shareText, shareUrl, waveGrid } from '../../src/app/share';
import { WAVE_BOSS, WAVE_CLEAN, WAVE_FELL, WAVE_LEAKED } from '../../src/sim/waveLog';

const log = [WAVE_CLEAN, WAVE_LEAKED, WAVE_BOSS, WAVE_FELL];

describe('share text', () => {
  it('maps wave codes to glyphs, 20 per line', () => {
    expect(waveGrid(log)).toBe('🟩🟧🟥⬛');
    expect(waveGrid(Array(25).fill(0)).split('\n').map((r) => [...r].length)).toEqual([20, 5]);
  });
  it('builds the daily and the free-run block', () => {
    const d = { length: 'skirmish', difficulty: 'veteran', score: 48210, grade: 'A', waveLog: log, streak: 4 } as const;
    expect(shareText({ ...d, daily: 11 })).toBe('SUNSCAR · DAILY #12\n48\u202F210 · A\n🟩🟧🟥⬛\nstreak 4');
    expect(shareText({ ...d, daily: 11, practice: true })).toContain('DAILY #12 · PRACTICE');
    expect(shareText({ ...d, daily: null })).toBe('SUNSCAR · SKIRMISH · VETERAN\n48\u202F210 · A\n🟩🟧🟥⬛');
  });
  it('keeps only the run code in the link', () => {
    expect(shareUrl('https://x.dev/game/?test&daily=2027-01-01#a', 'AbC_-1')).toBe('https://x.dev/game/?c=AbC_-1');
  });
});

describe('deliver', () => {
  const ok = async () => {};
  const fail = (name: string) => async () => { throw Object.assign(new Error(name), { name }); };
  it('falls back from Web Share to clipboard to manual', async () => {
    expect(await deliver({ share: ok, writeText: ok }, 't', 'u')).toBe('native');
    expect(await deliver({ share: fail('NotAllowedError'), writeText: ok }, 't', 'u')).toBe('clipboard');
    expect(await deliver({ share: fail('AbortError'), writeText: ok }, 't', 'u')).toBe('cancelled');
    expect(await deliver({ writeText: fail('NotAllowedError') }, 't', 'u')).toBe('manual');
    expect(await deliver({}, 't', 'u')).toBe('manual');
  });
  it('puts the link under the text on the clipboard', async () => {
    let got = '';
    await deliver({ writeText: async (t) => { got = t; } }, 't', 'u');
    expect(got).toBe('t\nu');
  });
});

describe('pageUrl (operation shares)', () => {
  it('bare page with an optional replay hash, within REPLAY_CAP', () => {
    expect(pageUrl('https://x.dev/game/?test&c=zz#r=old')).toBe('https://x.dev/game/');
    expect(pageUrl('https://x.dev/game/?test', 'DAbc_-')).toBe('https://x.dev/game/#r=DAbc_-');
    expect(pageUrl('https://x.dev/game/', 'D<script>')).toBe('https://x.dev/game/');
    expect(pageUrl('https://x.dev/game/', `D${'a'.repeat(3000)}`)).toBe('https://x.dev/game/');
  });
});
