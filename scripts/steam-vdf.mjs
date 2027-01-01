// Render the SteamPipe build scripts (docs/tech/STEAM.md §7): steam/vdf/*.vdf.tpl + the ids in the untracked
// steam/steam.local.json → release/steam-vdf/*.vdf.
//
//   npm run steam:vdf -- [--desc "text"] [--setlive beta] [--config file] [--out dir]
//
// steam/steam.local.json: { "appId": 123, "depots": { "win": 124, "mac": 125, "linux": 126 } }
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const die = (m) => { console.error(`steam-vdf: ${m}`); process.exit(1); };

const configFile = resolve(arg('config', join(ROOT, 'steam/steam.local.json')));
let config;
try {
  config = JSON.parse(readFileSync(configFile, 'utf8'));
} catch (err) {
  die(`cannot read ${configFile} (${err.code ?? err.message}). It needs {"appId":…,"depots":{"win":…,"mac":…,"linux":…}}`);
}

const id = (value, what) => {
  if (!Number.isSafeInteger(value) || value <= 0) die(`${what} must be a positive integer in ${configFile}`);
  if (value === 480) die(`${what} is 480 (Valve's Spacewar test app); use your own ids`);
  return String(value);
};

const version = () => {
  const { version: v } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  try { return `${v} ${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()}`; } catch { return v; }
};

const setLive = arg('setlive', 'beta');
// SteamPipe can only set beta branches live; the default branch is set by hand on the Steamworks site
if (setLive === 'default' || !/^[A-Za-z0-9_-]*$/.test(setLive)) die(`--setlive must be a beta branch name or empty, not "${setLive}"`);

const values = {
  __APPID__: id(config.appId, 'appId'),
  __DEPOT_WIN__: id(config.depots?.win, 'depots.win'),
  __DEPOT_MAC__: id(config.depots?.mac, 'depots.mac'),
  __DEPOT_LINUX__: id(config.depots?.linux, 'depots.linux'),
  __DESC__: arg('desc', version()).replace(/["\\\r\n]/g, ' '),
  __SETLIVE__: setLive,
};

const out = resolve(arg('out', join(ROOT, 'release/steam-vdf')));
mkdirSync(out, { recursive: true });
for (const name of ['app_build', 'depot_win', 'depot_mac', 'depot_linux']) {
  const tpl = readFileSync(join(ROOT, 'steam/vdf', `${name}.vdf.tpl`), 'utf8');
  const text = tpl.replace(/__[A-Z_]+__/g, (key) => values[key] ?? die(`unknown placeholder ${key} in ${name}.vdf.tpl`));
  writeFileSync(join(out, `${name}.vdf`), text);
}
console.log(join(out, 'app_build.vdf'));
