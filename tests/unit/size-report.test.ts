import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped build script
import { FAIL_BYTES, WARN_BYTES, initialAssets, summarize } from '../../scripts/size-report.mjs';

const file = (gzip: number, name = 'a.js') => ({ name, raw: gzip * 3, gzip });

describe('size report', () => {
  it('totals the files, largest first', () => {
    const s = summarize([file(10, 'a.css'), file(20)]);
    expect(s).toMatchObject({ gzip: 30, raw: 90, status: 'ok' });
    expect(s.rows.map((r: { name: string }) => r.name)).toEqual(['a.js', 'a.css']);
  });
  it('warns above the target and fails above the limit, on the total', () => {
    expect(summarize([file(WARN_BYTES)]).status).toBe('ok');
    expect(summarize([file(WARN_BYTES), file(1)]).status).toBe('warn');
    expect(summarize([file(FAIL_BYTES)]).status).toBe('warn');
    expect(summarize([file(FAIL_BYTES), file(1)]).status).toBe('fail');
  });
  it('counts only the largest lazy locale chunk (a page loads one catalogue)', () => {
    const s = summarize([file(100, 'index-abc.js'), file(9, 'uk-Xy_1.js'), file(8, 'de-Q2.js'), file(8, 'ja-Z.js')]);
    expect(s.gzip).toBe(109);
    expect(s.rows).toHaveLength(4);
  });
  it('counts on-demand chunks apart from the initial download; fails when everything exceeds the limit', () => {
    const s = summarize([file(100, 'index-abc.js'), { ...file(30, 'replayWorker-1.js'), lazy: true }]);
    expect(s).toMatchObject({ gzip: 100, lazyGzip: 30, status: 'ok' });
    expect(summarize([file(WARN_BYTES), { ...file(1), lazy: true }]).status).toBe('ok');
    expect(summarize([file(FAIL_BYTES - 10), { ...file(11), lazy: true }]).status).toBe('fail');
  });
  it('finds the initial assets from index.html and static imports, not dynamic ones', () => {
    const html = '<script type="module" src="./assets/index-a.js"></script><link rel="stylesheet" href="./assets/index-b.css">';
    const src: Record<string, string> = {
      'index-a.js': 'import{x as y}from"./shared-c.js";import"./side-d.js";const m=()=>import("./music-e.js");new Worker(new URL("./replayWorker-f.js",import.meta.url))',
      'shared-c.js': 'export const x=1',
      'side-d.js': '',
    };
    const got = initialAssets(html, (n: string) => src[n] ?? null);
    expect([...got].sort()).toEqual(['index-a.js', 'index-b.css', 'shared-c.js', 'side-d.js']);
  });
});
