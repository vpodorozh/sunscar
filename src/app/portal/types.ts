// Portal contract (P4-0, docs/tech/PHASE4.md). Adapters for hosting portals implement this; P4-A adds them.
// ST-0 (docs/tech/STEAM.md §2.2) appends the 'steam' adapter and the achievements / quit / display members; existing
// members do not change.
export interface PortalCapabilities {
  share: boolean;
  installHint: boolean;
  externalLinks: boolean;
  /** `unlockAchievement` reaches a platform (Steam). */
  achievements: boolean;
  /** The app can quit itself (QUIT TO DESKTOP). */
  quit: boolean;
  /** Display mode / window size rows (desktop shell). */
  display: boolean;
}

export interface PortalAdapter {
  name: 'none' | 'crazygames' | 'poki' | 'steam';
  init(): Promise<void>;
  gameplayStart(): void;
  gameplayStop(): void;
  happyMoment(): void;
  muteChanged(muted: boolean): void;
  openLink(url: string): void;
  /** The player's locale as the host knows it (BCP 47), once init has resolved. */
  locale?(): string | undefined;
  capabilities: PortalCapabilities;
  onHostMute(cb: (muted: boolean) => void): void;
  onHostPause(cb: (paused: boolean) => void): void;
  /** Feat id (`untouched`); the adapter maps it to the platform's name. Idempotent; a no-op without achievements. */
  unlockAchievement(id: string): void;
  /** Close the app. A no-op where `capabilities.quit` is false. */
  quit(): void;
}
