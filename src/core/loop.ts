export const STEP = 1 / 60;
const MAX_STEPS = 8;

/** Fixed-step clock. Turns real frame time into whole simulation steps plus a blend factor. */
export class FixedClock {
  paused = false;
  scale = 1;
  /** A second factor, for slowing down while a choice is open. */
  slow = 1;
  /** How far the picture is between the last two steps, 0 to 1. */
  alpha = 1;
  private bank = 0;
  private queued = 0;

  /** Runs one step on the next frame, even while paused. */
  queueStep(): void { this.queued++; }

  advance(realSeconds: number, step: () => void): void {
    if (this.paused) {
      for (; this.queued > 0; this.queued--) step();
      this.bank = 0;
      this.alpha = 1;
      return;
    }
    this.queued = 0;
    this.bank += realSeconds * this.scale * this.slow;
    let n = 0;
    while (this.bank >= STEP && n < MAX_STEPS) { step(); this.bank -= STEP; n++; }
    // After a long stall, drop the backlog instead of fast-forwarding.
    if (this.bank >= STEP) this.bank = 0;
    this.alpha = this.bank / STEP;
  }
}
