// ST-A achievement retry queue (docs/tech/STEAM.md §2.4): unlocks made while Steam is unavailable, or that fail, are
// persisted in <userData>/achievements-pending.json and flushed after the next init.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { API_NAME, createPendingQueue, noneBridge, withRetryQueue, type SteamBridge } from '../../desktop/steam';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const file = () => { const d = mkdtempSync(join(tmpdir(), 'sunscar-steamq-')); dirs.push(d); return join(d, 'achievements-pending.json'); };
const quiet = () => {};

function realish(results: Record<string, boolean> = {}): SteamBridge & { calls: string[] } {
  const calls: string[] = [];
  return {
    kind: 'real', available: true, isDeck: false, reason: '', calls,
    unlock: async (n) => { calls.push(n); return results[n] ?? true; },
    onOverlay() {}, runCallbacks() {}, shutdown() {},
  };
}

describe('pending queue file', () => {
  it('persists a deduplicated list of valid API names', () => {
    const f = file();
    const q = createPendingQueue(f);
    q.add('FEAT_A'); q.add('FEAT_A'); q.add('feat_bad'); q.add('FEAT_B');
    expect(q.list()).toEqual(['FEAT_A', 'FEAT_B']);
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual(['FEAT_A', 'FEAT_B']);
    q.remove('FEAT_A');
    expect(createPendingQueue(f).list()).toEqual(['FEAT_B']);
  });

  it('ignores a corrupt or hostile file', () => {
    const f = file();
    writeFileSync(f, '{oops');
    expect(createPendingQueue(f).list()).toEqual([]);
    writeFileSync(f, JSON.stringify(['FEAT_OK', 7, 'x'.repeat(80), '../../etc', 'FEAT_OK']));
    expect(createPendingQueue(f).list()).toEqual(['FEAT_OK']);
  });

  it('API names match the renderer mapping and main\'s validation', () => {
    expect(API_NAME.test('FEAT_UNTOUCHED')).toBe(true);
    expect(API_NAME.test('FEAT_' + 'X'.repeat(60))).toBe(false);
    expect(API_NAME.test('feat_x')).toBe(false);
  });
});

describe('withRetryQueue', () => {
  it('without Steam: queues (resolves true), sends nothing', async () => {
    const f = file();
    const b = withRetryQueue(noneBridge('init'), createPendingQueue(f), quiet);
    expect(await b.unlock('FEAT_A')).toBe(true);
    expect(await b.unlock('FEAT_B')).toBe(true);
    await b.flush();
    expect(createPendingQueue(f).list()).toEqual(['FEAT_A', 'FEAT_B']);
    expect(b.available).toBe(false);
  });

  it('after the next successful init, flush sends the queue and empties it', async () => {
    const f = file();
    createPendingQueue(f).add('FEAT_A');
    createPendingQueue(f).add('FEAT_B');
    const steam = realish();
    const b = withRetryQueue(steam, createPendingQueue(f), quiet);
    await b.flush();
    expect(steam.calls).toEqual(['FEAT_A', 'FEAT_B']);
    expect(createPendingQueue(f).list()).toEqual([]);
  });

  it('a failed unlock stays queued; a name set this session is not sent twice', async () => {
    const f = file();
    const steam = realish({ FEAT_FAIL: false });
    const b = withRetryQueue(steam, createPendingQueue(f), quiet);
    expect(await b.unlock('FEAT_OK')).toBe(true);
    expect(await b.unlock('FEAT_OK')).toBe(true);
    expect(await b.unlock('FEAT_FAIL')).toBe(true);
    expect(steam.calls).toEqual(['FEAT_OK', 'FEAT_FAIL']);
    expect(createPendingQueue(f).list()).toEqual(['FEAT_FAIL']);
  });

  it('a throwing binding counts as a failure; invalid names are refused', async () => {
    const f = file();
    const steam = { ...realish(), unlock: async () => { throw new Error('ffi'); } };
    const b = withRetryQueue(steam, createPendingQueue(f), quiet);
    expect(await b.unlock('FEAT_X')).toBe(true);
    expect(createPendingQueue(f).list()).toEqual(['FEAT_X']);
    expect(await b.unlock('not valid')).toBe(false);
  });
});
