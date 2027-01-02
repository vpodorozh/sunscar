// Share payload and transport (roadmap 2.7, PHASE2 §D.2). The text builder is pure; the transport takes the
// browser capabilities as arguments (Web Share → clipboard → manual copy), so it runs in Node tests too.
import { WAVE_BOSS, WAVE_CLEAN, WAVE_FELL, WAVE_LEAKED } from '../sim/waveLog';
import type { DifficultyId, LengthId } from '../sim/types';
import { REPLAY_CAP } from './replayCode';

export const WAVE_GLYPHS: Record<number, string> = {
  [WAVE_CLEAN]: '🟩', [WAVE_LEAKED]: '🟧', [WAVE_BOSS]: '🟥', [WAVE_FELL]: '⬛',
};
const ROW = 20;

/** One glyph per wave, 20 per line. */
export function waveGrid(log: readonly number[]): string {
  const glyphs = log.map((c) => WAVE_GLYPHS[c] ?? WAVE_GLYPHS[WAVE_CLEAN]!);
  const rows: string[] = [];
  for (let i = 0; i < glyphs.length; i += ROW) rows.push(glyphs.slice(i, i + ROW).join(''));
  return rows.join('\n');
}

/**
 * Public web build: links from builds that are not served over http(s) (the desktop app's app://) point here. Portal
 * builds (CrazyGames, Poki) are always served over https, hide SHARE and may not carry outside URLs
 * (scripts/portal-checklist.mjs), so the constant is empty there and the string is dropped at build time.
 */
export const WEB_URL = import.meta.env.VITE_PORTAL === 'crazygames' || import.meta.env.VITE_PORTAL === 'poki'
  ? ''
  : 'https://vpodorozh.github.io/sunscar/';

/**
 * Base for share links: the page itself when it is served over http(s), otherwise the public web build, so a link
 * copied from the Steam build opens for anyone (and pastes back into any build's RIVALS import; RELEASE_REVIEW_1 B2).
 */
export function shareBase(href: string): string {
  try {
    const u = new URL(href);
    if (u.protocol === 'https:' || u.protocol === 'http:') return href;
  } catch { /* fall through */ }
  return WEB_URL;
}

/** Stars as a fixed-width strip for text (share text, replay card): '★★☆'. */
export function starStrip(stars: number): string {
  const n = Math.max(0, Math.min(3, Math.floor(stars)));
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

export interface ShareData {
  /** Day index since 2027-01-01 for a daily run, else null. */
  daily: number | null;
  practice?: boolean;
  length: LengthId;
  difficulty: DifficultyId;
  score: number;
  grade: string;
  waveLog: readonly number[];
  streak?: number;
  /** CAMPAIGN §1.5: a mission run heads the text with the mission's name and its stars. */
  mission?: { name: string; stars: number };
}

/** The text block, without the link (Web Share takes the url separately). */
export function shareText(d: ShareData): string {
  const head = d.mission
    ? `SUNSCAR · ${d.mission.name} · ${starStrip(d.mission.stars)}`
    : d.daily !== null
    ? `SUNSCAR · DAILY #${d.daily + 1}${d.practice ? ' · PRACTICE' : ''}`
    : `SUNSCAR · ${d.length.toUpperCase()} · ${d.difficulty.toUpperCase()}`;
  const score = Math.round(d.score).toLocaleString('en-US').replace(/,/g, '\u202F');
  const lines = [head, `${score} · ${d.grade}`, waveGrid(d.waveLog)];
  if (d.daily !== null && d.streak) lines.push(`streak ${d.streak}`);
  return lines.filter(Boolean).join('\n');
}

/**
 * Page URL carrying only the run code (other params, such as test flags, and any hash are dropped). With `replay`
 * (the `#r=` text of a verified-replay link) the hash is added when the whole link stays within REPLAY_CAP;
 * otherwise the plain `?c=` link is returned.
 */
export function shareUrl(href: string, code: string, replay?: string | null): string {
  const u = new URL(href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('c', code);
  const plain = u.toString();
  if (!replay || !/^[A-Za-z0-9_-]+$/.test(replay)) return plain;
  const long = `${plain}#r=${replay}`;
  return long.length <= REPLAY_CAP ? long : plain;
}

/**
 * Bare page URL (no query) for runs a `?c=` code cannot describe (Weekly Operations: run code v1 drops the rule),
 * with the `#r=` replay hash when the link stays within REPLAY_CAP.
 */
export function pageUrl(href: string, replay?: string | null): string {
  const u = new URL(href);
  u.search = '';
  u.hash = '';
  const plain = u.toString();
  if (!replay || !/^[A-Za-z0-9_-]+$/.test(replay)) return plain;
  const long = `${plain}#r=${replay}`;
  return long.length <= REPLAY_CAP ? long : plain;
}

export interface ShareEnv {
  share?: (data: { text: string; url: string }) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}

/** 'manual' = neither API worked: the caller shows the text for copying by hand. */
export type ShareResult = 'native' | 'clipboard' | 'cancelled' | 'manual';

/** Call directly from a click handler: both APIs need the user activation. */
export async function deliver(env: ShareEnv, text: string, url: string): Promise<ShareResult> {
  if (env.share) {
    try {
      await env.share({ text, url });
      return 'native';
    } catch (err) {
      if ((err as { name?: string }).name === 'AbortError') return 'cancelled'; // the player closed the sheet
    }
  }
  if (env.writeText) {
    try {
      await env.writeText(`${text}\n${url}`);
      return 'clipboard';
    } catch { /* denied or insecure context */ }
  }
  return 'manual';
}
