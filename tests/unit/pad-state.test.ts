// ST-B pad state (STEAM.md §3.1): dead zone + curve, button edges, d-pad / stick repeat with a fake clock, source
// priority, the Web Gamepad snapshot and family detection.
import { describe, expect, it } from 'vitest';
import { padFamily } from '../../src/app/pad/family';
import { createWebPadSource, createXInputSource, pickSnapshot, webPadSnapshot, type WebPadLike } from '../../src/app/pad/sources';
import { PadProcessor, padHasInput, shapeStick, shapeTrigger, STICK_NAV_THRESHOLD } from '../../src/app/pad/state';
import { PAD_BUTTONS, PAD_DEFAULTS, PAD_REPEAT_DELAY_MS, PAD_REPEAT_EVERY_MS, type PadSnapshot, type PadSource } from '../../src/app/pad/types';
import { setVirtualPad, virtualPadSource } from '../../src/app/pad/virtual';

const snap = (buttons: PadSnapshot['buttons'] = {}, axes: PadSnapshot['axes'] = {}): PadSnapshot => ({ id: 'virtual', buttons, axes });
const DZ = PAD_DEFAULTS.deadzone;

describe('dead zone and response curve', () => {
  it('zeroes input inside the radial dead zone, in any direction', () => {
    expect(shapeStick(0.1, 0.1, DZ)).toEqual([0, 0]);
    expect(shapeStick(0, -DZ, DZ)).toEqual([0, 0]);
  });
  it('reaches full deflection at the rim and keeps the direction', () => {
    const [x, y] = shapeStick(1, 0, DZ);
    expect(x).toBeCloseTo(1, 6);
    expect(y).toBe(0);
    const [dx, dy] = shapeStick(-0.6, 0.6, DZ);
    expect(dx).toBeLessThan(0);
    expect(dy).toBeCloseTo(-dx, 9);
  });
  it('is monotonic and gentler than linear near the centre', () => {
    let prev = 0;
    for (let m = DZ + 0.01; m <= 1; m += 0.05) {
      const v = shapeStick(m, 0, DZ)[0];
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    const lin = (0.4 - DZ) / (1 - DZ);
    expect(shapeStick(0.4, 0, DZ)[0]).toBeLessThan(lin);
  });
  it('triggers have their own small dead zone', () => {
    expect(shapeTrigger(0.05)).toBe(0);
    expect(shapeTrigger(1)).toBe(1);
    expect(shapeTrigger(0.5)).toBeGreaterThan(0);
  });
});

describe('PadProcessor', () => {
  it('reports pressed on the first frame, down while held, released once', () => {
    const p = new PadProcessor();
    let s = p.update(snap({ a: 1 }), 'virtual', 0, DZ);
    expect([s.pressed.a, s.down.a, s.released.a]).toEqual([true, true, false]);
    s = p.update(snap({ a: 1 }), 'virtual', 16, DZ);
    expect([s.pressed.a, s.down.a]).toEqual([false, true]);
    s = p.update(snap({}), 'virtual', 32, DZ);
    expect([s.down.a, s.released.a]).toEqual([false, true]);
    s = p.update(snap({}), 'virtual', 48, DZ);
    expect(s.released.a).toBe(false);
  });
  it('analog triggers count as held above one half', () => {
    const p = new PadProcessor();
    expect(p.update(snap({ rt: 0.4 }), 'web', 0, DZ).down.rt).toBe(false);
    expect(p.update(snap({ rt: 0.8 }), 'web', 16, DZ).pressed.rt).toBe(true);
  });
  it('repeats a held direction after the delay, then at the interval', () => {
    const p = new PadProcessor();
    const fired: number[] = [];
    for (let t = 0; t <= 1000; t += 10) if (p.update(snap({ down: 1 }), 'virtual', t, DZ).repeat.down) fired.push(t);
    expect(fired[0]).toBe(0);
    expect(fired[1]).toBe(PAD_REPEAT_DELAY_MS);
    expect(fired[2]! - fired[1]!).toBe(PAD_REPEAT_EVERY_MS);
    expect(fired.length).toBe(1 + 1 + Math.floor((1000 - PAD_REPEAT_DELAY_MS) / PAD_REPEAT_EVERY_MS));
  });
  it('the left stick past the nav threshold acts as a direction (dominant axis)', () => {
    const p = new PadProcessor();
    const s = p.update(snap({}, { lx: STICK_NAV_THRESHOLD + 0.1, ly: 0.2 }), 'virtual', 0, DZ);
    expect(s.repeat.right).toBe(true);
    expect(s.repeat.down).toBe(false);
  });
  it('disconnect releases everything', () => {
    const p = new PadProcessor();
    p.update(snap({ b: 1 }), 'virtual', 0, DZ);
    const s = p.update(null, null, 16, DZ);
    expect(s.connected).toBe(false);
    expect(s.released.b).toBe(true);
    expect(padHasInput(s)).toBe(false);
  });
  it('padHasInput ignores sticks inside the dead zone', () => {
    const p = new PadProcessor();
    expect(padHasInput(p.update(snap({}, { lx: 0.1 }), 'web', 0, DZ))).toBe(false);
    expect(padHasInput(p.update(snap({}, { lx: 0.6 }), 'web', 16, DZ))).toBe(true);
  });
});

describe('sources', () => {
  const src = (kind: PadSource['kind'], s: PadSnapshot | null): PadSource => ({ kind, poll: () => s });
  it('the first non-null source wins (virtual, then xinput, then web)', () => {
    const w = snap({ a: 1 });
    const x = { ...snap({ b: 1 }), id: 'xinput:0' };
    expect(pickSnapshot([src('virtual', null), src('xinput', x), src('web', w)], 0)?.kind).toBe('xinput');
    expect(pickSnapshot([src('virtual', null), src('xinput', null), src('web', w)], 0)?.kind).toBe('web');
    expect(pickSnapshot([src('virtual', null), src('web', null)], 0)).toBeNull();
    setVirtualPad(snap({ y: 1 }));
    expect(pickSnapshot([virtualPadSource, src('web', w)], 0)?.kind).toBe('virtual');
    setVirtualPad(null);
  });
  it('xinput caches the last pushed snapshot', () => {
    let push: (s: PadSnapshot | null) => void = () => {};
    const s = createXInputSource((cb) => { push = cb; })!;
    expect(s.poll(0)).toBeNull();
    push({ id: 'xinput:0', buttons: { a: 1 }, axes: {} });
    expect(s.poll(0)?.buttons.a).toBe(1);
    push(null);
    expect(s.poll(0)).toBeNull();
    expect(createXInputSource(null)).toBeNull();
  });
  const pad = (over: Partial<WebPadLike> = {}): WebPadLike => ({
    id: 'Xbox Wireless Controller', index: 0, connected: true, mapping: 'standard',
    buttons: PAD_BUTTONS.map(() => ({ value: 0, pressed: false })), axes: [0, 0, 0, 0], ...over,
  });
  it('web: only standard-mapping pads that produced input; then sticks to that pad', () => {
    const idle = pad();
    const other = pad({ index: 1, mapping: '' , buttons: PAD_BUTTONS.map(() => ({ value: 1, pressed: true })) });
    let pads: (WebPadLike | null)[] = [idle, other];
    const s = createWebPadSource(() => pads);
    expect(s.poll(0)).toBeNull();
    const pressed = pad({ buttons: PAD_BUTTONS.map((b) => ({ value: b === 'a' ? 1 : 0, pressed: b === 'a' })) });
    pads = [pressed, other];
    expect(s.poll(0)?.buttons.a).toBe(1);
    pads = [idle, other];
    expect(s.poll(0)).not.toBeNull(); // stays on the chosen pad while idle
    pads = [null, other];
    expect(s.poll(0)).toBeNull();
  });
  it('webPadSnapshot maps standard indices to names', () => {
    const p = pad({ axes: [0.5, -1, 0, 0.25], buttons: PAD_BUTTONS.map((b) => ({ value: b === 'rt' ? 0.7 : 0, pressed: false })) });
    const s = webPadSnapshot(p);
    expect(s.axes).toEqual({ lx: 0.5, ly: -1, rx: 0, ry: 0.25 });
    expect(s.buttons.rt).toBe(0.7);
  });
});

describe('family', () => {
  it('detects PlayStation from the vendor id or name', () => {
    expect(padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
    expect(padFamily('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('playstation');
    expect(padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox');
    expect(padFamily('xinput:0')).toBe('xbox');
    expect(padFamily('virtual')).toBe('xbox');
    expect(padFamily('8BitDo Pro 2')).toBe('generic');
  });
});
