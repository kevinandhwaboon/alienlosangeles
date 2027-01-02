import { STEP } from '../core/loop';
import { dist, lerp, yawOf, type Vec2 } from '../core/math';
import type { Unit } from './types';
import type { World } from './world';

interface Coming { unit: Unit; from: Vec2; to: Vec2; y: number; time: number; seconds: number; splash: number | null }

/** Aliens on their way up: out of the sea, or up a flight of stairs. Nothing can hit them until they are on level ground. */
export class Arrivals {
  private readonly list: Coming[] = [];
  constructor(private readonly w: World) {}

  /** Starts `unit` at `from`, `depth` metres down, and walks it to `to`. */
  add(unit: Unit, from: Vec2, to: Vec2, depth: number, speed: number, wet: boolean, wait = 0): void {
    unit.x = unit.px = from.x; unit.z = unit.pz = from.z;
    unit.yaw = unit.pyaw = yawOf(to.x - from.x, to.z - from.z);
    unit.riding = { y: -depth, py: -depth, sit: 0 };
    if (unit.brain) unit.brain.state = 'advance';
    this.list.push({ unit, from, to, y: -depth, time: -wait, seconds: dist(from, to) / speed, splash: wet ? 0 : null });
  }

  get busy(): boolean { return this.list.length > 0; }

  /** Call after the world has stepped. */
  step(): void {
    const t = this.w.tuning.hightide.emerge;
    for (const c of this.list) {
      const { unit: u } = c, ride = u.riding;
      if (!ride || u.state !== 'active') continue;
      c.time += STEP;
      const k = Math.min(1, Math.max(0, c.time / c.seconds)), x = lerp(c.from.x, c.to.x, k), z = lerp(c.from.z, c.to.z, k);
      u.travel += dist(u, { x, z });
      u.vx = (x - u.x) / STEP; u.vz = (z - u.z) / STEP;
      u.x = x; u.z = z;
      ride.py = ride.y;
      ride.y = lerp(c.y, 0, k);
      // Spray for as long as there is water to break.
      if (c.splash !== null && c.time > 0 && ride.y > -2 && ride.y < -0.3 && (c.splash -= STEP) <= 0) { c.splash = t.splashEvery; this.w.emit({ type: 'splash', x, z }); }
      if (k < 1) continue;
      u.riding = null;
      u.vx = u.vz = 0;
      if (u.brain) { u.brain.state = 'ready'; u.brain.time = 0; }
    }
    if (this.list.some((c) => !c.unit.riding)) this.list.splice(0, this.list.length, ...this.list.filter((c) => c.unit.riding));
  }
}
