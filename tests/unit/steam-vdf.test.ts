// SteamPipe templates (docs/tech/STEAM.md §7, ST-D): the renderer fills every placeholder and refuses bad ids.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function render(config: unknown, ...extra: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'sunscar-vdf-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'steam.json'), JSON.stringify(config));
  const r = spawnSync(process.execPath, ['scripts/steam-vdf.mjs', '--config', join(dir, 'steam.json'), '--out', join(dir, 'out'), ...extra], { encoding: 'utf8' });
  return { status: r.status, stderr: r.stderr, read: (name: string) => readFileSync(join(dir, 'out', `${name}.vdf`), 'utf8') };
}

const CONFIG = { appId: 1000, depots: { win: 1001, mac: 1002, linux: 1003 } };

describe('steam:vdf', () => {
  it('fills every placeholder and points each depot at its directory', () => {
    const r = render(CONFIG, '--desc', 'build "7"\nx');
    expect(r.status).toBe(0);
    const app = r.read('app_build');
    expect(app).toContain('"AppID" "1000"');
    expect(app).toContain('"SetLive" "beta"');
    expect(app).toContain('"Desc" "build  7  x"');
    for (const [name, id, dir] of [['win', 1001, 'win-unpacked'], ['mac', 1002, 'mac-universal'], ['linux', 1003, 'linux-unpacked']] as const) {
      expect(app).toContain(`"${id}" "depot_${name}.vdf"`);
      const depot = r.read(`depot_${name}`);
      expect(depot).toContain(`"DepotID" "${id}"`);
      expect(depot).toContain(`"ContentRoot" "../../release/${dir}"`);
      expect(depot).toContain('"FileExclusion" "steam_appid.txt"');
      expect(depot).not.toMatch(/__[A-Z_]+__/);
    }
    expect(app).not.toMatch(/__[A-Z_]+__/);
  });

  it('refuses the test AppID, missing depots and the default branch', () => {
    expect(render({ ...CONFIG, appId: 480 }).status).toBe(1);
    expect(render({ appId: 1000, depots: { win: 1001 } }).status).toBe(1);
    expect(render(CONFIG, '--setlive', 'default').status).toBe(1);
  });

  it('keeps placeholders, never real ids, in the tracked templates', () => {
    const tpl = readFileSync('steam/vdf/app_build.vdf.tpl', 'utf8');
    expect(tpl).toContain('"AppID" "__APPID__"');
  });
});
