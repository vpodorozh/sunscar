// Glyph family from a pad id (ST-B, STEAM.md D9): Sony vendor id 054c or a DualShock / DualSense name → PlayStation;
// Xbox / XInput / the virtual pad → Xbox; anything else reads as Xbox-style too ('generic' keeps the distinction).
import type { PadFamily } from './types';

export function padFamily(id: string): PadFamily {
  const s = id.toLowerCase();
  if (/054c|dualsense|dualshock|playstation|wireless controller \(standard gamepad vendor: 054c/.test(s)) return 'playstation';
  if (/xbox|xinput|045e|virtual/.test(s) || s === '') return 'xbox';
  return 'generic';
}
