// Portal contract (P4-0, docs/tech/PHASE4.md). Adapters for hosting portals implement this; P4-A adds them.
export interface PortalAdapter {
  name: 'none' | 'crazygames' | 'poki';
  init(): Promise<void>;
  gameplayStart(): void;
  gameplayStop(): void;
  happyMoment(): void;
  muteChanged(muted: boolean): void;
  openLink(url: string): void;
  /** The player's locale as the host knows it (BCP 47), once init has resolved. */
  locale?(): string | undefined;
  capabilities: { share: boolean; installHint: boolean; externalLinks: boolean };
  onHostMute(cb: (muted: boolean) => void): void;
  onHostPause(cb: (paused: boolean) => void): void;
}
