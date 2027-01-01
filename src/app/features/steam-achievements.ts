// Feats → Steam achievements (docs/tech/STEAM.md §2.4, D5). Order 115, after `feats` (110). Each `feat_unlocked`
// reaches the portal; at boot every feat already in the profile is sent again, and so is any feat that appears later
// through the slice (profile import, a cloud-synced file). Unlocks are idempotent on the Steam side; this module sends
// each id at most once per session. Only in the steam build; a no-op wherever the portal has no achievements.
import type { AppBus } from '../bus';
import type { AppContext, Feature } from '../features';
import { portal, type PortalAdapter } from '../portal';
import type { Profile } from '../profile';
import { featsSlice } from '../slices/feats';

export function installAchievements(bus: AppBus, profile: Profile, adapter: PortalAdapter): void {
  if (!adapter.capabilities.achievements) return;
  const sent = new Set<string>();
  const send = (id: string) => {
    if (sent.has(id)) return;
    sent.add(id);
    adapter.unlockAchievement(id);
  };
  const feats = featsSlice(profile);
  const sendAll = () => { for (const id of Object.keys(feats.get().unlocked)) send(id); };
  bus.on('feat_unlocked', (e) => send(e.id));
  sendAll();
  feats.subscribe(sendAll);
}

export default {
  id: 'steam-achievements',
  order: 115,
  // steam build only (decided at build time); the capability check inside covers a steam build without the shell
  init: import.meta.env.VITE_PORTAL === 'steam' ? (ctx: AppContext) => installAchievements(ctx.bus, ctx.profile, portal) : () => {},
} satisfies Feature;
