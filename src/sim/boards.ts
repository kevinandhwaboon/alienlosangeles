import { STEP } from '../core/loop';
import { approach, dist, type Vec2 } from '../core/math';
import type { BoardPlan } from '../levels/types';
import { freshBrain } from './brain';
import type { Unit } from './types';
import type { World } from './world';

/** A board on the range. While it is up, a unit stands there to be aimed at. */
export class Board implements Vec2 {
  x: number; z: number; px: number; pz: number;
  /** 0 lying flat, 1 standing. */
  rise = 0; was = 0;
  unit: Unit | null = null;
  /** It took a round since it last came up. */
  hit = false;
  /** Seconds since that round. */
  since = 0;
  private along = 0;
  private way = 1;

  constructor(readonly plan: BoardPlan) { this.x = this.px = plan.x; this.z = this.pz = plan.z; }

  get up(): boolean { return this.unit !== null; }

  raise(w: World): void {
    if (this.unit) return;
    this.hit = false; this.since = 0;
    const u = (this.unit = w.spawn('target', this.x, this.z, this.plan.yaw));
    // Squadmates leave anything asleep alone until they are told to shoot it.
    u.brain = freshBrain();
    u.brain.asleep = true;
    u.frozen = true;
    u.friendly = this.plan.friendly ?? false;
    w.emit({ type: 'popup', x: this.x, z: this.z });
  }

  lower(w: World): void { if (this.unit) { w.remove(this.unit); this.unit = null; } }

  /** True on the step a round puts it down. Call after the world has moved on. */
  step(w: World): boolean {
    const t = w.tuning.training.board, u = this.unit, to = this.plan.to;
    this.was = this.rise; this.px = this.x; this.pz = this.z;
    this.since += STEP;
    this.rise = approach(this.rise, u ? 1 : 0, STEP / (u ? t.riseSeconds : t.fallSeconds));
    if (!u) return false;
    if (u.state !== 'active') {
      this.hit = true; this.since = 0;
      this.lower(w);
      return true;
    }
    if (to) {
      this.along += (this.way * t.railSpeed * STEP) / dist(this.plan, to);
      if (this.along >= 1 || this.along <= 0) { this.way = this.along >= 1 ? -1 : 1; this.along = Math.min(1, Math.max(0, this.along)); }
      this.x = this.plan.x + (to.x - this.plan.x) * this.along;
      this.z = this.plan.z + (to.z - this.plan.z) * this.along;
    }
    u.x = this.x; u.z = this.z;
    return false;
  }
}
