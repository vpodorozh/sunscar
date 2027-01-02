// RELEASE_REVIEW_1: B1 (MENU tears the run down), B2 (share base + pasted codes), the endless-resume guard.
import { describe, expect, it } from 'vitest';
import { createBus, type AppEvent } from '../../src/app/bus';
import { leaveAction } from '../../src/app/features/menu';
import { Game } from '../../src/app/game';
import { MAX_PASTE_CHARS, parseImport } from '../../src/app/importCode';
import { parseParams } from '../../src/app/params';
import { encode } from '../../src/app/runCode';
import { WEB_URL, pageUrl, shareBase, shareUrl } from '../../src/app/share';
import { deserialize, serialize } from '../../src/sim/serialize';

const names = (ev: readonly AppEvent[]) => ev.map((e) => e.e);
const CODE = encode({ map: 'scar', length: 'skirmish', difficulty: 'veteran', mutators: [], seed: 42, target: 12345 });
const REPLAY = `R${'A'.repeat(40)}`;

describe('B1: Game.toMenu', () => {
  it('returns to a fresh menu state without retry or run_end; layers carry over', () => {
    const bus = createBus(1000);
    const g = new Game(parseParams('?seed=1&test'), bus);
    g.setConfigLayer('modes', { map: 'glasspan', length: 'skirmish' });
    g.start();
    g.placeTurret(17, 'pulse');
    g.advance(5);
    g.pause(true);
    g.toMenu();
    expect(g.state.phase).toBe('menu');
    expect(g.loop.paused).toBe(false);
    expect(g.state.turrets).toHaveLength(0);
    expect(g.state.config.map).toBe('glasspan');
    expect(names(bus.recent())).toEqual(['run_start']); // no retry (the autosave stays), no run_end (nothing paid)
    expect(g.start().ok).toBe(true);
    expect(names(bus.recent())).toEqual(['run_start', 'run_start']);
  });

  it('from a finished run: one run_end in total, none on the way out', () => {
    const bus = createBus(1000);
    const g = new Game(parseParams('?seed=1&test'), bus);
    g.start();
    g.advance(900);
    expect(g.state.phase).toBe('lost');
    g.toMenu();
    expect(g.state.phase).toBe('menu');
    expect(names(bus.recent()).filter((e) => e === 'run_end')).toHaveLength(1);
  });

  it('a resumed endless continuation does not pay out a second run_end when it falls', () => {
    const bus = createBus(1000);
    const g = new Game(parseParams('?seed=1&test'), bus);
    g.start();
    const s = deserialize(serialize(g.state))!;
    s.endless = true; // as after CONTINUE · ENDLESS (its victory already had its run_end)
    g.replaceState(s);
    g.advance(900);
    expect(g.state.phase).toBe('lost');
    expect(names(bus.recent()).filter((e) => e === 'run_end')).toHaveLength(0);
  });

  it('leaveAction: save when the autosave can hold the run, ask when it cannot, leave when nothing is at stake', () => {
    expect(leaveAction({ replaying: false, phase: 'playing', saveable: true, savingOn: true })).toBe('save');
    expect(leaveAction({ replaying: false, phase: 'playing', saveable: true, savingOn: false })).toBe('confirm');
    expect(leaveAction({ replaying: false, phase: 'playing', saveable: false, savingOn: true })).toBe('confirm');
    expect(leaveAction({ replaying: false, phase: 'countdown', saveable: false, savingOn: true })).toBe('leave');
    expect(leaveAction({ replaying: true, phase: 'playing', saveable: true, savingOn: true })).toBe('leave');
  });
});

describe('B2: share links from the desktop build', () => {
  it('shareBase keeps http(s) pages and maps anything else to the public web build', () => {
    expect(shareBase('https://example.org/sunscar/?x=1')).toBe('https://example.org/sunscar/?x=1');
    expect(shareBase('http://localhost:4173/')).toBe('http://localhost:4173/');
    expect(shareBase('app://sunscar/index.html')).toBe(WEB_URL);
    expect(shareBase('file:///C:/game/index.html')).toBe(WEB_URL);
    expect(shareBase('not a url')).toBe(WEB_URL);
    const link = shareUrl(shareBase('app://sunscar/index.html?deck'), CODE, REPLAY);
    expect(link).toBe(`${WEB_URL}?c=${CODE}#r=${REPLAY}`);
    expect(pageUrl(shareBase('app://sunscar/index.html'))).toBe(WEB_URL);
    expect(link).not.toContain('app://');
  });
});

describe('B2: parseImport', () => {
  it('takes full links (web and old app://), the whole share text, fragments and raw codes', () => {
    expect(parseImport(`${WEB_URL}?c=${CODE}`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`${WEB_URL}?c=${CODE}#r=${REPLAY}`)).toEqual({ kind: 'replay', text: REPLAY });
    expect(parseImport(`${WEB_URL}#r=${REPLAY}`)).toEqual({ kind: 'replay', text: REPLAY });
    expect(parseImport(`app://sunscar/index.html?c=${CODE}`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`SUNSCAR · SKIRMISH · VETERAN\n12 345 · B\n🟩🟩🟧\n${WEB_URL}?c=${CODE}`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`SUNSCAR · SKIRMISH · VETERAN12 345 · B${WEB_URL}?c=${CODE}`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`see (${WEB_URL}?c=${CODE}).`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`  ${CODE}\n`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`?c=${CODE}`)).toEqual({ kind: 'challenge', code: CODE });
    expect(parseImport(`#r=${REPLAY}`)).toEqual({ kind: 'replay', text: REPLAY });
    expect(parseImport(REPLAY)).toEqual({ kind: 'replay', text: REPLAY });
  });

  it('rejects everything else', () => {
    for (const bad of [
      '', '   ', 'hello world', 'AAAA', `${CODE}x`, `${WEB_URL}`, `${WEB_URL}?c=nope`, `javascript:alert(1)//?c=${CODE}`,
      `ftp://x/?c=${CODE}`, `#r=X${'A'.repeat(20)}`, `<img src=x onerror=alert(1)>`, `R${'A'.repeat(5000)}`,
      'x'.repeat(MAX_PASTE_CHARS + 1), 42, null, undefined, {},
    ]) expect(parseImport(bad), String(bad).slice(0, 40)).toBeNull();
  });
});
