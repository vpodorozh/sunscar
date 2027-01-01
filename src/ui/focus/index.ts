// Controller-only UI navigation (ST-B, STEAM.md §3.3). Scopes are registered in src/app/features/padnav.ts.
export { navScore, pickInDirection, type NavDir, type Rect } from './engine';
export { FOCUS_SELECTOR, focusEl, focusTargets, isUsable, scrollerFor, stepControl, visibleRect } from './dom';
export { FocusManager, type FocusScope } from './scopes';
