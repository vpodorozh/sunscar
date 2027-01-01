// Build plugin (P4-B): stamps dist/sw.js with this build's precache list and version after the bundle is written.
// The version is build id + hash of the list and the listed bytes, so any changed build changes the worker's bytes.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { precacheList, swVersion } from '../src/app/pwa';

function walk(dir: string, root = dir, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).split('\\').join('/'));
  }
  return out;
}

/** Replace the @@ tokens of the worker source; throws if any token is missing (the template changed). */
export function stampWorker(src: string, version: string, build: string, list: readonly string[]): string {
  const tokens: [string, string][] = [
    ["'@@SW_VERSION@@'", JSON.stringify(version)],
    ["'@@SW_BUILD@@'", JSON.stringify(build)],
    ['/*@@SW_PRECACHE@@*/ []', JSON.stringify(list)],
  ];
  let out = src;
  for (const [token, value] of tokens) {
    if (!out.includes(token)) throw new Error(`sw precache: token ${token} not found in sw.js`);
    out = out.replace(token, () => value);
  }
  return out;
}

export function swPrecache(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'sunscar-sw-precache',
    apply: 'build',
    configResolved(c) { config = c; },
    closeBundle() {
      const outDir = resolve(config.root, config.build.outDir);
      const swPath = join(outDir, 'sw.js');
      if (!existsSync(swPath)) return;
      const raw = config.define?.__BUILD_ID__;
      const build = typeof raw === 'string' ? String(JSON.parse(raw)) : 'dev';
      const list = precacheList(walk(outDir));
      const contents = list.map((u) => readFileSync(join(outDir, u.slice(2))).toString('latin1'));
      const version = swVersion(build, list, contents);
      writeFileSync(swPath, stampWorker(readFileSync(swPath, 'utf8'), version, build, list));
      config.logger.info(`sw.js: ${list.length} files precached, version ${version}`);
    },
  };
}
