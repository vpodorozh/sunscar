// Replay verification worker (PHASE4 §P4-C): re-simulates a decoded replay off the main thread at full speed and
// posts back the VerifyResult (with the stars of a mission replay, CAMPAIGN §4.5). The message is untrusted data:
// verifyReplay validates it before running anything.
import { verifyWithStars, type VerifyOutcome } from './verifyStars';

const scope = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: VerifyOutcome): void };

scope.onmessage = (e: MessageEvent) => {
  let out: VerifyOutcome;
  try { out = verifyWithStars(e.data); } catch { out = { status: 'invalid' }; }
  scope.postMessage(out);
};
