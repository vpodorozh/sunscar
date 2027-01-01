// Replay verification worker (PHASE4 §P4-C): re-simulates a decoded replay off the main thread at full speed and
// posts back the VerifyResult. The message is untrusted data: verifyReplay validates it before running anything.
import { verifyReplay, type VerifyResult } from '../sim/replay';

const scope = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: VerifyResult): void };

scope.onmessage = (e: MessageEvent) => {
  let out: VerifyResult;
  try { out = verifyReplay(e.data); } catch { out = { status: 'invalid' }; }
  scope.postMessage(out);
};
