// Release checks on the unpacked directories (docs/tech/STEAM.md §7).
//
//   npm run steam:checklist                    # every directory that exists under release/
//   npm run steam:checklist -- --release mac   # also require what only a shippable build has (SDK library, real
//                                              # AppID, Developer ID signature + stapled notarization)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, lstatSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const asar = createRequire(import.meta.url)('@electron/asar'); // ships with electron-builder

const TARGETS = {
  win: { dir: 'release/win-unpacked', res: 'resources', exe: ['SUNSCAR.exe'], koffi: ['win32-x64'], lib: 'win64/steam_api64.dll' },
  mac: {
    dir: 'release/mac-universal/SUNSCAR.app', res: 'Contents/Resources', exe: ['Contents/MacOS/SUNSCAR'],
    koffi: ['darwin-arm64', 'darwin-x64'], lib: 'osx/libsteam_api.dylib',
  },
  linux: { dir: 'release/linux-unpacked', res: 'resources', exe: ['sunscar', 'sunscar.sh'], koffi: ['linux-x64'], lib: 'linux64/libsteam_api.so' },
};

const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const args = process.argv.slice(2);
const release = args.includes('--release');
const wanted = args.filter((a) => !a.startsWith('--'));
const unknown = wanted.filter((w) => !(w in TARGETS));
if (unknown.length) { console.error(`steam-checklist: unknown target ${unknown.join(', ')}`); process.exit(1); }
const names = wanted.length ? wanted : Object.keys(TARGETS).filter((n) => existsSync(join(ROOT, TARGETS[n].dir)));
if (!names.length) { console.error('steam-checklist: nothing under release/ (run npm run package:steam)'); process.exit(1); }

/** Every file under `dir` (symlinks listed, not followed). */
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push({ path: p, size: st.size });
  }
  return out;
}

const run = (cmd, argv) => {
  try { return { ok: true, out: execFileSync(cmd, argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (err) { return { ok: false, out: String(err.stderr ?? err.message) }; }
};

let failed = false;
for (const name of names) {
  const t = TARGETS[name];
  const dir = join(ROOT, t.dir);
  const errors = [];
  const warnings = [];
  const must = (ok, message) => { if (!ok) errors.push(message); };
  const shippable = (ok, message) => { if (!ok) (release ? errors : warnings).push(message); };
  console.log(`\n${name}: ${t.dir}`);
  if (!existsSync(dir)) { console.log('  FAIL missing'); failed = true; continue; }

  for (const exe of t.exe) {
    const p = join(dir, exe);
    must(existsSync(p), `executable ${exe} is missing (launch option)`);
    if (existsSync(p) && name !== 'win' && process.platform !== 'win32') must((lstatSync(p).mode & 0o111) !== 0, `${exe} is not executable`);
  }

  const res = join(dir, t.res);
  const archive = join(res, 'app.asar');
  const files = walk(dir);
  const packed = existsSync(archive) ? asar.listPackage(archive).map((p) => p.replaceAll('\\', '/')) : [];
  must(packed.length > 0, 'app.asar is missing');
  const all = [...files.map((f) => f.path.replaceAll('\\', '/')), ...packed];
  must(!all.some((p) => p.endsWith('/steam_appid.txt')), 'steam_appid.txt is in the package');
  must(!packed.some((p) => /\/sw(-kill\.json|\.js)$/.test(p)), 'the service worker is in the package');
  must(!all.some((p) => /\.(js|cjs|mjs|css|ts)\.map$/.test(p)), 'source maps are in the package');
  must(packed.includes('/dist-steam/index.html'), 'dist-steam/index.html is missing from app.asar');
  must(packed.includes('/desktop/out/preload.cjs'), 'desktop/out/preload.cjs is missing from app.asar');
  if (packed.includes('/package.json')) {
    const version = JSON.parse(asar.extractFile(archive, 'package.json').toString('utf8')).version;
    must(version === VERSION, `stale package: version ${version}, package.json says ${VERSION} (run npm run package:steam)`);
  } else errors.push('package.json is missing from app.asar');
  if (packed.includes('/desktop/out/main.cjs')) {
    const main = asar.extractFile(archive, join('desktop', 'out', 'main.cjs')).toString('utf8');
    must(!/SUNSCAR_DEV\s*(\?\?=|\|\|=|=(?!=))/.test(main), 'main.cjs sets SUNSCAR_DEV by default');
  } else errors.push('desktop/out/main.cjs is missing from app.asar');
  if (existsSync(join(dir, 'sunscar.sh'))) must(!readFileSync(join(dir, 'sunscar.sh'), 'utf8').includes('SUNSCAR_DEV'), 'sunscar.sh sets SUNSCAR_DEV');

  for (const arch of t.koffi) {
    const prefix = `${res.replaceAll('\\', '/')}/app.asar.unpacked/node_modules/@koromix/koffi-${arch}/`;
    must(all.some((p) => p.startsWith(prefix) && p.endsWith('.node')), `Koffi for ${arch} is not unpacked`);
  }
  shippable(existsSync(join(res, 'redistributable_bin', t.lib)), `redistributable_bin/${t.lib} is missing (put the Steamworks SDK in steam/sdk/)`);
  let appId = 0;
  try { appId = JSON.parse(readFileSync(join(res, 'steam.json'), 'utf8')).appId; } catch { /* not generated */ }
  shippable(Number.isSafeInteger(appId) && appId > 0 && appId !== 480, 'resources/steam.json has no real AppID (steam/steam.local.json)');

  if (name === 'mac' && process.platform === 'darwin') {
    const archs = run('lipo', ['-archs', join(dir, t.exe[0])]).out;
    must(archs.includes('x86_64') && archs.includes('arm64'), `not universal (${archs.trim()})`);
    const verify = run('codesign', ['--verify', '--deep', '--strict', dir]);
    must(verify.ok, `codesign verify failed: ${verify.out.trim().split('\n')[0]}`);
    // codesign prints the signature details on stderr
    const info = run('sh', ['-c', 'codesign -dvv "$1" 2>&1', 'sh', dir]).out;
    shippable(info.includes('Authority=Developer ID Application'), 'not signed with a Developer ID certificate');
    shippable(run('xcrun', ['stapler', 'validate', dir]).ok, 'no stapled notarization ticket');
  }

  const total = files.reduce((n, f) => n + f.size, 0);
  console.log(`  size ${(total / 1e6).toFixed(0)} MB in ${files.length} files; largest:`);
  for (const f of [...files].sort((a, b) => b.size - a.size).slice(0, 3)) {
    console.log(`    ${(f.size / 1e6).toFixed(1).padStart(7)} MB  ${relative(dir, f.path)}`);
  }
  for (const w of warnings) console.log(`  warn ${w}`);
  for (const e of errors) console.log(`  FAIL ${e}`);
  if (errors.length) failed = true;
  else console.log('  ok');
}
process.exit(failed ? 1 : 0);
