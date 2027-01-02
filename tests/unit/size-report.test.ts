import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped build script
import { FAIL_BYTES, WARN_BYTES, summarize } from '../../scripts/size-report.mjs';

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
});
