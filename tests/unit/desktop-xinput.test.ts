// ST-A XInput fallback (docs/tech/STEAM.md D6): XINPUT_STATE → PadSnapshot mapping, with fixtures (no DLL).
import { describe, expect, it } from 'vitest';
import { XINPUT_BUTTONS, startXInput, xinputToSnapshot, type XInputGamepad } from '../../desktop/xinput';
import { PAD_BUTTONS } from '../../src/app/pad/types';

const idle: XInputGamepad = { wButtons: 0, bLeftTrigger: 0, bRightTrigger: 0, sThumbLX: 0, sThumbLY: 0, sThumbRX: 0, sThumbRY: 0 };

describe('xinputToSnapshot', () => {
  it('an idle pad: no buttons, centred sticks, id xinput:<n>', () => {
    expect(xinputToSnapshot(2, idle)).toEqual({ id: 'xinput:2', buttons: {}, axes: { lx: 0, ly: 0, rx: 0, ry: 0 } });
  });

  it('maps every digital button bit to its standard-mapping name', () => {
    const names = new Set<string>();
    for (const [bit, name] of XINPUT_BUTTONS) {
      expect(PAD_BUTTONS).toContain(name);
      expect(xinputToSnapshot(0, { ...idle, wButtons: bit }).buttons).toEqual({ [name]: 1 });
      names.add(name);
    }
    expect(names.size).toBe(XINPUT_BUTTONS.length);
    // every standard button except the analog triggers and the guide button comes from a bit
    expect([...names].sort()).toEqual(PAD_BUTTONS.filter((b) => b !== 'lt' && b !== 'rt' && b !== 'home').sort());
    const all = xinputToSnapshot(0, { ...idle, wButtons: 0xf3ff });
    expect(Object.keys(all.buttons)).toHaveLength(XINPUT_BUTTONS.length);
  });

  it('A + START + d-pad up together', () => {
    expect(xinputToSnapshot(0, { ...idle, wButtons: 0x1000 | 0x0010 | 0x0001 }).buttons).toEqual({ a: 1, menu: 1, up: 1 });
  });

  it('triggers are analog 0..1', () => {
    const s = xinputToSnapshot(0, { ...idle, bLeftTrigger: 255, bRightTrigger: 51 });
    expect(s.buttons).toEqual({ lt: 1, rt: 0.2 });
  });

  it('sticks: full deflection to ±1, Y flipped to positive-down', () => {
    const s = xinputToSnapshot(0, { ...idle, sThumbLX: 32767, sThumbLY: 32767, sThumbRX: -32768, sThumbRY: -32768 });
    expect(s.axes).toEqual({ lx: 1, ly: -1, rx: -1, ry: 1 });
    const half = xinputToSnapshot(0, { ...idle, sThumbLX: 16384, sThumbLY: -16384 });
    expect(half.axes.lx).toBeCloseTo(0.5, 3);
    expect(half.axes.ly).toBeCloseTo(0.5, 3);
  });

  it('garbage values stay in range', () => {
    const s = xinputToSnapshot(0, { wButtons: -1, bLeftTrigger: 900, bRightTrigger: -3, sThumbLX: 1e9, sThumbLY: NaN, sThumbRX: -1e9, sThumbRY: 0 });
    expect(s.buttons.lt).toBe(1);
    expect(s.buttons.rt).toBeUndefined();
    expect(s.axes).toEqual({ lx: 1, ly: 0, rx: -1, ry: 0 });
  });
});

describe('startXInput', () => {
  it('does nothing outside Windows', () => {
    if (process.platform === 'win32') return;
    expect(startXInput(() => {}, () => true, () => {})).toBeNull();
  });
});
