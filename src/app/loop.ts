// Fixed-timestep accumulator with speed, pause, hit-stop gate and slow-mo scale.
import { FIXED_DT } from '../sim/constants';

export const MAX_STEPS_PER_FRAME = 5;
const MAX_FRAME_DT = 0.1;

export class GameLoop {
  paused = false;
  speed = 1;
  /** Slow-mo multiplier (M3); 1 = normal. */
  timeScale = 1;
  /** Hit-stop gate (M3): while it returns true the sim does not advance. */
  frozen: (realDt: number) => boolean = () => false;
  private acc = 0;

  constructor(private readonly stepOnce: () => void) {}

  /** Advance by real elapsed seconds; returns the number of sim steps run. */
  frame(realDt: number): number {
    const dt = Math.min(Math.max(realDt, 0), MAX_FRAME_DT);
    if (this.paused) return 0;
    if (this.frozen(dt)) return 0;
    this.acc += dt * this.speed * this.timeScale;
    const maxSteps = MAX_STEPS_PER_FRAME * Math.max(1, this.speed);
    let steps = 0;
    while (this.acc >= FIXED_DT - 1e-9 && steps < maxSteps) {
      this.stepOnce();
      this.acc -= FIXED_DT;
      steps++;
    }
    if (steps >= maxSteps) this.acc = Math.min(this.acc, FIXED_DT); // drop backlog
    return steps;
  }

  reset(): void {
    this.acc = 0;
  }
}
