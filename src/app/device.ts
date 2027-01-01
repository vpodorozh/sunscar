// Device detection (MOBILE §A4): touch capability + quality tier, once at boot. `?q=` / `?touch=` override.
import { desktopBridge } from './desktop/bridge';
import type { QualityOverride } from './params';

export type Tier = 'desktop' | 'mobile-high' | 'mobile-low';

export interface DeviceInfo {
  touch: boolean;
  tier: Tier;
  /** Steam Deck (STEAM.md §5); set only when true. */
  deck?: boolean;
}

export interface DeviceEnv {
  coarse: boolean;
  maxTouchPoints: number;
  deviceMemory?: number | undefined;
  hardwareConcurrency?: number | undefined;
  gpu?: string | undefined;
  /** `?deck`, or the desktop shell reports Deck hardware. */
  deck?: boolean | undefined;
}

// MOBILE §A4 regex, with (?!\d) so Mali-G710 / G57x-class names do not match the old G71/G57 entries.
const LOW_GPU = /Adreno \(TM\) [3-5]\d\d|Adreno \(TM\) 6[0-2]\d|Mali-[T4]|Mali-G5\d(?!\d)|Mali-G7[0-2](?!\d)|PowerVR/;

/** Pure tier table. */
export function detectDevice(env: DeviceEnv, override: { quality: QualityOverride | null; touch: boolean }): DeviceInfo {
  // Deck preset: `desktop` tier and desktop layout although it has a touchscreen (taps still work as pointer events)
  if (env.deck) return { touch: override.touch, tier: override.quality ?? 'desktop', deck: true };
  const touch = override.touch || env.coarse || env.maxTouchPoints > 1;
  let tier: Tier = 'desktop';
  if (touch) {
    const low =
      (env.deviceMemory !== undefined && env.deviceMemory <= 4) ||
      (env.hardwareConcurrency !== undefined && env.hardwareConcurrency <= 4) ||
      (env.gpu !== undefined && LOW_GPU.test(env.gpu));
    tier = low ? 'mobile-low' : 'mobile-high';
  }
  if (override.quality) tier = override.quality;
  return { touch, tier };
}

/** Reads the browser environment; `gl` is the game's own context (no throwaway context on phones). */
export function readDeviceEnv(gl: WebGLRenderingContext | WebGL2RenderingContext | null): DeviceEnv {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let gpu: string | undefined;
  try {
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } catch { /* ignore */ }
  return {
    coarse: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
    maxTouchPoints: nav.maxTouchPoints || 0,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency || undefined,
    gpu,
    deck: new URLSearchParams(globalThis.location?.search ?? '').has('deck')
      // the shell bridge is looked up only in the Steam build (web / portal bundles carry no shell code)
      || (import.meta.env.VITE_PORTAL === 'steam' && desktopBridge()?.boot.isDeck === true),
  };
}

/** Per-tier presentation budget (MOBILE §A4 table). */
export interface QualityPreset {
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  sparks: number;
  smoke: number;
  debris: number;
  wrecks: number;
  lights: number;
  numbers: number;
  grain: boolean;
  ladderMs: number;
  /** MAPS2: flora density (instances per species × this). */
  flora: number;
}

export const PRESETS: Record<Tier, QualityPreset> = {
  desktop: { maxDpr: 2, shadows: true, shadowMapSize: 2048, bloom: true, sparks: 4096, smoke: 1536, debris: 512, wrecks: 24, lights: 8, numbers: 48, grain: true, ladderMs: 18, flora: 1 },
  'mobile-high': { maxDpr: 2, shadows: true, shadowMapSize: 1024, bloom: true, sparks: 1536, smoke: 512, debris: 192, wrecks: 8, lights: 4, numbers: 24, grain: true, ladderMs: 20, flora: 0.6 },
  'mobile-low': { maxDpr: 1.5, shadows: false, shadowMapSize: 1024, bloom: false, sparks: 768, smoke: 256, debris: 96, wrecks: 4, lights: 2, numbers: 16, grain: false, ladderMs: 22, flora: 0.35 },
};
