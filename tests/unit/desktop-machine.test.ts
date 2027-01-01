// ST-A machine.json (docs/tech/STEAM.md §2.3 / §4): sanitizer, visible-bounds check, windowed size list, atomic file.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MIN_HEIGHT, MIN_WIDTH, WINDOW_SIZES, boundsVisible, defaultMachine, readMachine, sanitizeMachine, windowSizes, writeMachine,
} from '../../desktop/machine';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'sunscar-machine-')); dirs.push(d); return d; };

describe('sanitizeMachine', () => {
  it('defaults to borderless fullscreen', () => {
    expect(defaultMachine().mode).toBe('fullscreen');
    for (const bad of [null, undefined, 3, 'x', [], { mode: 'exclusive' }]) expect(sanitizeMachine(bad).mode).toBe('fullscreen');
  });

  it('keeps valid values and clamps sizes to the window minimum', () => {
    expect(sanitizeMachine({ mode: 'windowed', width: 1600.4, height: 900, bounds: { x: -20, y: 30, width: 1700, height: 950 } }))
      .toEqual({ mode: 'windowed', width: 1600, height: 900, bounds: { x: -20, y: 30, width: 1700, height: 950 } });
    const s = sanitizeMachine({ mode: 'windowed', width: 10, height: -5, bounds: { x: 0, y: 0, width: 1, height: 1 } });
    expect([s.width, s.height]).toEqual([MIN_WIDTH, MIN_HEIGHT]);
    expect([s.bounds!.width, s.bounds!.height]).toEqual([MIN_WIDTH, MIN_HEIGHT]);
  });

  it('drops unknown fields, non-numeric sizes and absurd positions', () => {
    const s = sanitizeMachine({ mode: 'windowed', width: 'big', height: NaN, evil: 1, bounds: { x: 1e12, y: 0 } });
    expect(s).toEqual({ mode: 'windowed', width: 1280, height: 720, bounds: null });
    expect(sanitizeMachine({ bounds: { x: '1', y: 2 } }).bounds).toBeNull();
  });
});

describe('boundsVisible', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  it('needs the title bar corner on a display', () => {
    expect(boundsVisible({ x: 100, y: 100, width: 1280, height: 720 }, [area])).toBe(true);
    expect(boundsVisible({ x: 5000, y: 100, width: 1280, height: 720 }, [area])).toBe(false);
    expect(boundsVisible({ x: 100, y: -200, width: 1280, height: 720 }, [area])).toBe(false);
    expect(boundsVisible({ x: 1880, y: 10, width: 1280, height: 720 }, [area])).toBe(false); // only 40 px on screen
    expect(boundsVisible({ x: 2000, y: 10, width: 1280, height: 720 }, [area, { x: 1920, y: 0, width: 2560, height: 1440 }])).toBe(true);
  });
});

describe('windowSizes', () => {
  it('offers the ladder that fits the work area, native last', () => {
    expect(windowSizes({ width: 2560, height: 1440 }, { width: 2560, height: 1400 })).toEqual([...WINDOW_SIZES, { width: 2560, height: 1440 }]);
    expect(windowSizes({ width: 1920, height: 1080 }, { width: 1920, height: 1040 })).toEqual([
      { width: 1280, height: 720 }, { width: 1600, height: 900 }, { width: 1920, height: 1080 },
    ]);
    expect(windowSizes({ width: 1280, height: 800 }, { width: 1280, height: 770 })).toEqual([
      { width: 1280, height: 720 }, { width: 1280, height: 800 },
    ]);
  });
});

describe('machine.json file', () => {
  it('round-trips, falls back to defaults on a missing or corrupt file', () => {
    const d = tmp();
    const f = join(d, 'sub', 'machine.json');
    expect(readMachine(f)).toEqual(defaultMachine());
    const c = { mode: 'windowed' as const, width: 1600, height: 900, bounds: { x: 10, y: 20, width: 1600, height: 930 } };
    expect(writeMachine(f, c)).toBe(true);
    expect(readMachine(f)).toEqual(c);
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual(c);
    writeFileSync(f, '{not json');
    expect(readMachine(f)).toEqual(defaultMachine());
  });
});
