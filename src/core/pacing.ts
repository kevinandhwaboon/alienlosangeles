export interface PacingTuning {
  /** How often to look back at the frames just drawn. */ checkSeconds: number;
  /** A frame this much longer than it should be counts as late. */ lateBy: number;
  /** Share of late frames that means it cannot keep up, and that means it easily can. */ tooMany: number; few: number;
  step: number; min: number;
  /** A screen quicker than this can be halved and still look smooth. */ halveAboveHz: number;
  /** Good running before trying for more, and the most that wait can grow to. */ retrySeconds: number; longestRetry: number;
  /** Frames this long are a stall, not a speed. */ ignoreMs: number;
}

/**
 * Keeps frames evenly spaced. A steady 60 looks smoother than anything uneven above it, so when a
 * fast screen cannot be fed every refresh, every second one is used instead. If that is still too
 * much, the 3D picture is drawn smaller.
 */
export class Pacing {
  /** Share of full resolution to draw, up to 1. */
  resolution = 1;
  /** Draw on every refresh, or on every second one. */
  every = 1;
  /** Best guess at the time between screen refreshes, in milliseconds. */
  refresh = 0;
  private readonly gaps: number[] = [];
  private since = 0;
  private time = 0;
  private late = 0;
  private count = 0;
  private calm = 0;
  private wait: number;
  private sinceClimb = Infinity;

  constructor(private readonly t: PacingTuning) { this.wait = t.retrySeconds; }

  /** Call on every screen refresh. False means let this one pass without drawing. */
  tick(ms: number): boolean {
    if (ms > 0 && ms < this.t.ignoreMs) { this.gaps.push(ms); if (this.gaps.length > 120) this.gaps.shift(); }
    this.since += ms;
    if (this.every > 1 && this.refresh > 0 && this.since < this.refresh * (this.every - 0.5)) return false;
    this.since = 0;
    return true;
  }

  /** Call after drawing, with the time since the frame before. */
  drew(ms: number): void {
    const t = this.t;
    if (ms <= 0 || ms > t.ignoreMs) return;
    if (this.refresh > 0 && ms > this.refresh * this.every * (1 + t.lateBy)) this.late++;
    this.count++;
    this.time += ms / 1000;
    if (this.time < t.checkSeconds) return;
    const share = this.late / this.count, seconds = this.time, known = this.refresh > 0;
    this.time = this.late = this.count = 0;
    // The shortest gaps show how often the screen can take a picture. A single odd one does not count.
    const sorted = [...this.gaps].sort((a, b) => a - b);
    this.refresh = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
    this.sinceClimb += seconds;
    if (!known) return;
    if (share > t.tooMany || this.refresh * this.every > 1000 / 50) this.drop();
    else if (share < t.few && (this.resolution < 1 || this.every > 1)) { this.calm += seconds; if (this.calm >= this.wait) this.climb(); }
    else this.calm = 0;
  }

  private drop(): void {
    const t = this.t;
    // Asking for more did not work out, so wait longer before the next try.
    if (this.sinceClimb < t.checkSeconds * 4) this.wait = Math.min(t.longestRetry, this.wait * 2);
    this.calm = 0;
    this.sinceClimb = Infinity;
    if (this.every === 1 && this.refresh < 1000 / t.halveAboveHz) this.every = 2;
    else this.resolution = Math.max(t.min, Math.round((this.resolution - t.step) * 100) / 100);
  }

  private climb(): void {
    this.calm = 0;
    this.sinceClimb = 0;
    if (this.resolution < 1) this.resolution = Math.min(1, Math.round((this.resolution + this.t.step) * 100) / 100);
    else this.every = 1;
  }
}
