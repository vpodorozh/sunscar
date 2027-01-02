// Pasted replay / challenge codes (RELEASE_REVIEW_1 B2). The desktop build cannot open links, so RIVALS takes what a
// friend sent: a full share link (web or an older app:// one), the whole share text with the link at the end, a bare
// `?c=` / `#r=` fragment, or the raw code. Pure and strict: only the run code and the replay text leave this module,
// both re-validated by their own decoders (runCode.decode now, replayCode.decodeReplay when the replay loads).
import { MAX_CODE_CHARS, replayFromHash } from './replayCode';
import { decode } from './runCode';

export type ImportedCode =
  | { kind: 'replay'; text: string }
  | { kind: 'challenge'; code: string };

/** Longest paste looked at (a replay link is at most REPLAY_CAP; the share text adds a few short lines). */
export const MAX_PASTE_CHARS = MAX_CODE_CHARS + 1024;

const RAW_REPLAY = /^[DR][A-Za-z0-9_-]+$/;
// no word boundary: a single-line field drops the share text's newlines, gluing the link to the grade ("· Bhttps://")
const LINK = /(?:https?|app):\/\/[^\s<>"']+/i;
const ALLOWED = new Set(['https:', 'http:', 'app:']);

function fromParts(c: string | null, hash: string): ImportedCode | null {
  const r = replayFromHash(hash);
  if (r) return { kind: 'replay', text: r };
  if (c !== null && decode(c)) return { kind: 'challenge', code: c };
  return null;
}

function fromRaw(raw: string): ImportedCode | null {
  // bare fragments: `?c=CODE`, `c=CODE`, `#r=TEXT`, `r=TEXT`
  const frag = /^[?#]?([cr])=(.+)$/.exec(raw);
  if (frag) return frag[1] === 'c' ? fromParts(frag[2]!, '') : fromParts(null, `#r=${frag[2]}`);
  if (decode(raw)) return { kind: 'challenge', code: raw }; // run codes start with 'A' (version byte 1 or 2)
  if (RAW_REPLAY.test(raw) && raw.length <= MAX_CODE_CHARS) return fromParts(null, `#r=${raw}`);
  return null;
}

/** The code in a paste, or null when it holds nothing this build can use. */
export function parseImport(input: unknown): ImportedCode | null {
  if (typeof input !== 'string' || input.length > MAX_PASTE_CHARS) return null;
  const text = input.trim();
  if (!text) return null;
  const link = LINK.exec(text);
  if (link) {
    let u: URL;
    try { u = new URL(link[0].replace(/[.,;:!?)\]}]+$/, '')); } catch { return null; } // trailing chat punctuation
    if (!ALLOWED.has(u.protocol)) return null;
    return fromParts(u.searchParams.get('c'), u.hash);
  }
  if (/\s/.test(text)) return null; // several words and no link
  return fromRaw(text);
}
