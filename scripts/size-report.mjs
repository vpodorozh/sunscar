// Bundle budget gate (OVERVIEW §2.3 #6, ROADMAP "Initial download"): gzip size of the <dist>/assets JS and CSS
// (argument, default dist). The 400 KB target is the initial download: what index.html loads plus the static imports
// of the entry, plus one locale catalogue. Chunks reached only through a dynamic `import()` or `new Worker()` (the
// music sequencer, the replay-verification worker, the desktop UI) are fetched on demand and listed separately.
// Warns when the initial download is above 400 KB; fails when it, or everything a page can fetch, is above 600 KB. Web and portal builds also fail if desktop-shell code leaked in
// (the Electron bridge `sunscarDesktop` is referenced only by the Steam build; STEAM.md §2.2).
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const WARN_BYTES = 400 * 1024;
export const FAIL_BYTES = 600 * 1024;

/** Lazy locale catalogue chunks (src/ui/i18n.ts): a page loads at most one, so only the largest counts. */
export const LOCALE_CHUNK = /^(es|pt|de|fr|uk|pl|tr|ja)-[\w-]+\.js$/;

/**
 * Pure: `files` is [{ name, raw, gzip, lazy? }] in bytes. `raw` / `gzip` total the initial download (files not marked
 * lazy, plus the largest locale catalogue: a page loads at most one). `lazyGzip` totals the on-demand chunks.
 */
export function summarize(files) {
  const rows = [...files].sort((a, b) => b.gzip - a.gzip);
  const locales = rows.filter((f) => LOCALE_CHUNK.test(f.name));
  const counted = rows.filter((f) => !LOCALE_CHUNK.test(f.name) && !f.lazy).concat(locales.slice(0, 1));
  const lazy = rows.filter((f) => !LOCALE_CHUNK.test(f.name) && f.lazy);
  const raw = counted.reduce((n, f) => n + f.raw, 0);
  const gzip = counted.reduce((n, f) => n + f.gzip, 0);
  const lazyGzip = lazy.reduce((n, f) => n + f.gzip, 0);
  const status = gzip > FAIL_BYTES || gzip + lazyGzip > FAIL_BYTES ? 'fail' : gzip > WARN_BYTES ? 'warn' : 'ok';
  return { rows, raw, gzip, lazyGzip, status };
}

/**
 * Pure: the asset names index.html loads (scripts, stylesheets, modulepreloads) and, transitively, what those JS files
 * import statically. `read(name)` returns a JS asset's source. Anything else is on demand.
 */
export function initialAssets(html, read) {
  const seen = new Set();
  const queue = [...html.matchAll(/(?:src|href)="\.?\/?assets\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  while (queue.length) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    if (!name.endsWith('.js')) continue;
    const src = read(name) ?? '';
    // static `import … from"./x.js"` and bare `import"./x.js"`; a dynamic `import("./x.js")` does not match
    for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*)["']\.\/([\w.-]+\.(?:js|css))["']/g)) queue.push(m[1]);
  }
  return seen;
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = join(resolve(root, process.argv[2] ?? 'dist'), 'assets');
  let names;
  try {
    names = readdirSync(dir).filter((f) => /\.(js|css)$/.test(f));
  } catch {
    names = [];
  }
  if (names.length === 0) {
    console.error(`size-report: no JS/CSS in ${dir} (run vite build first)`);
    process.exit(1);
  }
  let html = '';
  try { html = readFileSync(join(dir, '..', 'index.html'), 'utf8'); } catch { /* no html: count everything */ }
  const initial = html ? initialAssets(html, (n) => { try { return readFileSync(join(dir, n), 'utf8'); } catch { return null; } }) : null;
  const { rows, raw, gzip, lazyGzip, status } = summarize(names.map((name) => {
    const buf = readFileSync(join(dir, name));
    return { name, raw: buf.length, gzip: gzipSync(buf).length, lazy: initial ? !initial.has(name) : false };
  }));
  const width = Math.max(...rows.map((r) => r.name.length + 2), 11);
  const row = (a, b, c) => console.log(`${a.padEnd(width)}  ${b.padStart(10)}  ${c.padStart(10)}`);
  row('file', 'raw', 'gzip');
  for (const r of rows) row(r.name + (r.lazy && !LOCALE_CHUNK.test(r.name) ? ' *' : ''), kb(r.raw), kb(r.gzip));
  row('initial', kb(raw), kb(gzip));
  row('on demand *', '', kb(lazyGzip));
  if (rows.some((r) => LOCALE_CHUNK.test(r.name))) console.log('(initial counts only the largest lazy locale chunk: a page loads one)');
  const argDir = process.argv[2] ?? 'dist';
  if (!/dist-steam\/?$/.test(argDir)) {
    const leaked = names.filter((n) => n.endsWith('.js') && readFileSync(join(dir, n), 'utf8').includes('sunscarDesktop'));
    if (leaked.length) {
      console.error(`size-report: FAIL, desktop-shell code (sunscarDesktop) in a non-Steam build: ${leaked.join(', ')}`);
      process.exit(1);
    }
  }
  if (status === 'fail') {
    console.error(`size-report: FAIL, ${kb(gzip)} initial / ${kb(gzip + lazyGzip)} with on-demand chunks, limit ${kb(FAIL_BYTES)}`);
    process.exit(1);
  }
  if (status === 'warn') console.warn(`size-report: WARNING, ${kb(gzip)} gzip initial download is over the ${kb(WARN_BYTES)} target`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
