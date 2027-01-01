// steam/achievements.json (docs/tech/STEAM.md §2.4, ST-D): one row per feat and back, names unique and in the format
// the shell accepts, icons present. After changing feats run `npm run steam:achievements`.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { achievementApiName } from '../../src/app/portal/steam';
import { FEATS } from '../../src/sim/data/feats';

interface Row {
  apiName: string; featId: string; name: string; description: string; hidden: boolean; tier: number;
  iconAchieved: string; iconLocked: string;
}
const rows = JSON.parse(readFileSync('steam/achievements.json', 'utf8')) as Row[];

describe('steam achievement table', () => {
  it('has exactly one row per feat, matching its texts', () => {
    expect(rows.map((r) => r.featId)).toEqual(FEATS.map((f) => f.id));
    for (const [i, f] of FEATS.entries()) {
      expect(rows[i]).toMatchObject({ apiName: achievementApiName(f.id), name: f.name, description: f.desc, tier: f.tier });
    }
  });

  it('has unique API names the shell accepts', () => {
    expect(new Set(rows.map((r) => r.apiName)).size).toBe(rows.length);
    for (const r of rows) expect(r.apiName).toMatch(/^[A-Z0-9_]{1,64}$/);
  });

  it('has both icons for every row', () => {
    for (const r of rows) {
      for (const icon of [r.iconAchieved, r.iconLocked]) expect(existsSync(`steam/store/achievements/${icon}`), icon).toBe(true);
    }
  });
});
