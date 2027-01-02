import { STEP } from '../core/loop';
import { clamp, lerp, yawOf } from '../core/math';
import type { Train } from './train';
import type { Unit } from './types';
import type { World } from './world';

/** A place on the train: along it from the middle of the front car, across it, and the height of the feet. */
interface Spot { fwd: number; side: number; y: number }
interface Boarder { unit: Unit; at: Spot; way: Spot[]; door: number; wait: number }

/**
 * Aliens that catch the train from behind, smash the back of the second car in and run through it.
 * The cars are not joined inside, so they only reach the squad once the doors open. Until they are off nothing can hit them.
 */
export class Breach {
  time = 0;
  /** The back is open. */
  broken = false;
  private slams = 0;
  private out = false;
  private readonly list: Boarder[];
  private readonly tail: number;
  private readonly rear: number;

  constructor(private readonly w: World, private readonly train: Train, units: readonly Unit[]) {
    const t = w.tuning.hightide, { length, gap } = t.train.car, b = t.breach;
    this.rear = -(length + gap);
    this.tail = this.rear - length / 2;
    this.list = units.map((unit, i) => {
      const at = { fwd: this.tail - b.startBehind - i * b.spacing, side: (i % 2 ? 1 : -1) * b.abreast, y: -b.railDepth }, pair = i < 2;
      unit.riding = { y: at.y, py: at.y, sit: 0 };
      if (unit.brain) unit.brain.state = 'advance';
      // The first two jump up and hang on the back. The others run along behind until there is a way in.
      const way = pair ? [{ ...at, fwd: this.tail - 1.3 }, { ...at, fwd: this.tail - b.hang, y: 0 }] : [{ ...at, fwd: this.tail - 1.3 - Math.floor(i / 2) * b.spacing }];
      return { unit, at, way, door: b.doors[i % b.doors.length]!, wait: 0 };
    });
    this.seat(true);
  }

  /** Nobody is left on it. */
  get empty(): boolean { return this.list.every((b) => !b.unit.riding); }

  private smash(): void {
    const { w, train } = this, t = w.tuning.hightide;
    this.broken = train.broken = true;
    w.emit({ type: 'breach', x: train.x + this.tail, z: train.z });
    this.list.forEach((b, i) => {
      b.wait = i * t.breach.every;
      // Through the hole, up the aisle, and to a door each.
      if (i >= 2) b.way = [{ fwd: this.tail - t.breach.hang, side: 0, y: 0 }]; else b.way = [];
      b.way.push({ fwd: this.tail + 1.6, side: 0, y: 0 }, { fwd: this.rear + t.train.doors[b.door]! + (i % 2 ? -0.5 : 0.5), side: 0.35, y: 0 });
    });
  }

  /** Skips to the end of the ride. */
  finish(): void {
    if (!this.broken) this.smash();
    for (const b of this.list) { b.at = b.way.at(-1) ?? b.at; b.way = []; b.wait = 0; }
    this.seat(true);
  }

  /** The doors are open: out they come. */
  letOut(): void {
    if (this.out) return;
    this.out = true;
    const t = this.w.tuning.hightide, step = t.train.car.width / 2;
    this.list.forEach((b, i) => {
      const fwd = this.rear + t.train.doors[b.door]!;
      b.wait = t.breach.outAfter + i * t.breach.outEvery;
      b.way.push({ fwd, side: 0, y: 0 }, { fwd, side: step + 0.7, y: 0 }, { fwd: fwd + 0.6, side: step + 1.6, y: 0 });
    });
  }

  /** Call after the world and the train have stepped. */
  step(): void {
    const { w, train } = this, t = w.tuning.hightide.breach;
    this.time += STEP;
    if (!this.broken) {
      // Two bodies thrown against the back of the car, again and again, until it gives.
      const due = Math.floor((this.time - t.firstSlam) / t.slamEvery) + 1;
      if (this.time >= t.firstSlam && due > this.slams) {
        this.slams = due;
        if (due > t.slams) this.smash(); else w.emit({ type: 'slam', x: train.x + this.tail, z: train.z + (due % 2 ? -1 : 1) * t.abreast });
      }
    }
    for (const b of this.list) {
      if (!b.unit.riding || (b.wait -= STEP) > 0) continue;
      let left = (this.broken ? t.runSpeed : t.chaseSpeed) * STEP;
      for (let to = b.way[0]; to; to = b.way[0]) {
        const d = Math.hypot(to.fwd - b.at.fwd, to.side - b.at.side);
        if (d <= left) { b.at = to; b.way.shift(); left -= d; continue; }
        const k = left / d;
        b.at = { fwd: lerp(b.at.fwd, to.fwd, k), side: lerp(b.at.side, to.side, k), y: lerp(b.at.y, to.y, k) };
        break;
      }
    }
    this.seat(false);
  }

  private seat(first: boolean): void {
    const { w, train } = this, t = w.tuning.hightide.breach;
    for (const [i, b] of this.list.entries()) {
      const { unit: u, at } = b, ride = u.riding;
      if (!ride || u.state !== 'active') continue;
      // Drawn back, then thrown forward.
      const beat = ((this.time - t.firstSlam) / t.slamEvery + i * 0.5) % 1, hanging = !this.broken && i < 2 && !b.way.length;
      const fwd = at.fwd - (hanging ? t.heave * clamp(beat < 0.8 ? beat / 0.8 : (1 - beat) / 0.2, 0, 1) : 0), x = train.x + fwd, z = train.z + at.side;
      const onRails = at.y < -0.3 && train.moving, dx = x - u.x - (onRails ? 0 : train.x - train.px), dz = z - u.z, moved = first ? 0 : Math.hypot(dx, dz);
      u.vx = first || hanging ? 0 : dx / STEP; u.vz = first || hanging ? 0 : dz / STEP;
      if (!hanging) u.travel += moved;
      if (moved > 1e-3 && !hanging) u.yaw = yawOf(dx, dz); else if (!b.way.length) u.yaw = this.broken ? 0 : Math.PI / 2;
      ride.py = first ? at.y : ride.y; ride.y = at.y;
      u.x = x; u.z = z;
      if (first) { u.px = x; u.pz = z; u.pyaw = u.yaw; }
      if (u.brain) u.brain.state = b.way.length ? 'advance' : 'ready';
      if (!this.out || b.way.length) continue;
      u.riding = null;
      u.vx = u.vz = 0;
      if (u.brain) { u.brain.state = 'ready'; u.brain.time = 0; }
    }
  }
}
