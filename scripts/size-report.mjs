// Bundle budget gate (OVERVIEW §2.3 #6): gzip size of every <dist>/assets JS and CSS file (argument, default dist).
// Fails above 600 KB total gzip, warns above 400 KB. Web and portal builds also fail if desktop-shell code leaked in
// (the Electron bridge `sunscarDesktop` is referenced only by the Steam build; STEAM.md §2.2).
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const WARN_BYTES = 400 * 1024;
export const FAIL_BYTES = 600 * 1024;

/** Lazy locale catalogue chunks (src/ui/i18n.ts): a page loads at most one, so only the largest counts. */
export const LOCALE_CHUNK = /^(es|pt|de|fr|uk|pl|tr|ja)-[\w-]+\.js$/;

/** Pure: `files` is [{ name, raw, gzip }] in bytes. Totals are what one page load can fetch (one locale chunk). */
export function summarize(files) {
  const rows = [...files].sort((a, b) => b.gzip - a.gzip);
  const locales = rows.filter((f) => LOCALE_CHUNK.test(f.name));
  const counted = rows.filter((f) => !LOCALE_CHUNK.test(f.name)).concat(locales.slice(0, 1));
  const raw = counted.reduce((n, f) => n + f.raw, 0);
  const gzip = counted.reduce((n, f) => n + f.gzip, 0);
  const status = gzip > FAIL_BYTES ? 'fail' : gzip > WARN_BYTES ? 'warn' : 'ok';
  return { rows, raw, gzip, status };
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
  const { rows, raw, gzip, status } = summarize(names.map((name) => {
    const buf = readFileSync(join(dir, name));
    return { name, raw: buf.length, gzip: gzipSync(buf).length };
  }));
  const width = Math.max(...rows.map((r) => r.name.length), 5);
  const row = (a, b, c) => console.log(`${a.padEnd(width)}  ${b.padStart(10)}  ${c.padStart(10)}`);
  row('file', 'raw', 'gzip');
  for (const r of rows) row(r.name, kb(r.raw), kb(r.gzip));
  row('total', kb(raw), kb(gzip));
  if (rows.some((r) => LOCALE_CHUNK.test(r.name))) console.log('(total counts only the largest lazy locale chunk: a page loads one)');
  const argDir = process.argv[2] ?? 'dist';
  if (!/dist-steam\/?$/.test(argDir)) {
    const leaked = names.filter((n) => n.endsWith('.js') && readFileSync(join(dir, n), 'utf8').includes('sunscarDesktop'));
    if (leaked.length) {
      console.error(`size-report: FAIL, desktop-shell code (sunscarDesktop) in a non-Steam build: ${leaked.join(', ')}`);
      process.exit(1);
    }
  }
  if (status === 'fail') {
    console.error(`size-report: FAIL, ${kb(gzip)} gzip is over the ${kb(FAIL_BYTES)} limit`);
    process.exit(1);
  }
  if (status === 'warn') console.warn(`size-report: WARNING, ${kb(gzip)} gzip is over the ${kb(WARN_BYTES)} target`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
