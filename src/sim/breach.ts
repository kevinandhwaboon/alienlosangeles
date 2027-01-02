import { STEP } from '../core/loop';
import { clamp, lerp } from '../core/math';
import type { Train } from './train';
import type { Unit } from './types';
import type { World } from './world';

/** A place inside the train: along it from the middle of the front car, and across it. */
interface Spot { fwd: number; side: number }
interface Boarder {
  unit: Unit;
  /** Seconds on its own clock. Below zero it is still out of sight. */
  time: number;
  /** Where it comes down, and how high the roof is there. */
  fwd: number; side: number; top: number;
  landed: boolean; smashed: boolean;
  /** Once inside: where it is, and where it still has to go. */
  at: Spot | null; way: Spot[]; wait: number;
}

/**
 * Aliens that drop out of the sky onto the roof of the second car, walk to its edge and swing in through the windows.
 * The cars are not joined inside, so they only reach the squad once the doors open. Until they are off nothing can hit them.
 */
export class Breach {
  time = 0;
  private out = false;
  private readonly list: Boarder[];
  private readonly rear: number;

  constructor(private readonly w: World, private readonly train: Train, units: readonly Unit[]) {
    const t = w.tuning.hightide, { length, gap } = t.train.car, b = t.breach;
    this.rear = -(length + gap);
    train.closed = true;
    this.list = units.map((unit, i) => {
      const s = b.landings[i % b.landings.length]!;
      unit.riding = { y: b.fall.height, py: b.fall.height, sit: 0 };
      unit.yaw = unit.pyaw = 0;
      if (unit.brain) unit.brain.state = 'ready';
      return { unit, time: -(b.fall.first + i * b.fall.every), fwd: this.rear + s.fwd, side: s.side, top: b.roof + (s.up ?? 0), landed: false, smashed: false, at: null, way: [], wait: 0 };
    });
    this.seat(true);
  }

  /** They are all inside, and the roof can go. */
  get inside(): boolean { return this.list.every((b) => b.at); }
  /** Nobody is left on it. */
  get empty(): boolean { return this.list.every((b) => !b.unit.riding); }
  /** Seconds since the last of them swung in. */
  since = 0;

  /** Its feet are on the floor. It makes for a door, and leaves room for the others there. */
  private enter(b: Boarder, i: number): void {
    const t = this.w.tuning.hightide, n = t.breach.doors.length;
    b.at = { fwd: b.fwd, side: -t.breach.swing.land };
    b.way = [{ fwd: this.rear + this.door(i) + (Math.floor(i / n) - 1) * t.breach.spacing, side: i % 2 ? 0.35 : -0.35 }];
  }
  private door(i: number): number { const t = this.w.tuning.hightide, d = t.breach.doors; return t.train.doors[d[i % d.length]!]!; }

  /** Skips to the end of the ride. */
  finish(): void {
    this.list.forEach((b, i) => { b.landed = b.smashed = true; if (!b.at) this.enter(b, i); b.at = b.way.at(-1) ?? b.at; b.way = []; });
    this.train.closed = false;
    this.train.broken = true;
    this.seat(true);
  }

  /** The doors are open: out they come. */
  letOut(): void {
    if (this.out) return;
    if (!this.inside) this.finish();
    this.out = true;
    const t = this.w.tuning.hightide, step = t.train.car.width / 2;
    this.list.forEach((b, i) => {
      const fwd = this.rear + this.door(i);
      b.wait = t.breach.outAfter + i * t.breach.outEvery;
      b.way.push({ fwd, side: 0 }, { fwd, side: step + 0.7 }, { fwd: fwd + 0.6, side: step + 1.6 });
    });
  }

  /** Call after the world and the train have stepped. */
  step(): void {
    const { w, train } = this, t = w.tuning.hightide.breach;
    this.time += STEP;
    this.list.forEach((b, i) => {
      if (!b.unit.riding) return;
      if (!b.at) {
        b.time += STEP;
        if (!b.landed && b.time >= t.fall.seconds) { b.landed = true; w.emit({ type: 'slam', x: train.x + b.fwd, y: b.top, z: train.z + b.side }); }
        const swing = b.time - t.fall.seconds - t.crouch - t.walk - t.turn;
        if (!b.smashed && swing >= t.swing.seconds * t.swing.glass) { b.smashed = true; w.emit({ type: 'breach', x: train.x + b.fwd, y: 1.3, z: train.z + w.tuning.hightide.train.car.width / 2 }); }
        if (swing >= t.swing.seconds) this.enter(b, i);
        return;
      }
      if ((b.wait -= STEP) > 0) return;
      let left = t.runSpeed * STEP;
      for (let to = b.way[0]; to; to = b.way[0]) {
        const d = Math.hypot(to.fwd - b.at.fwd, to.side - b.at.side);
        if (d <= left) { b.at = to; b.way.shift(); left -= d; continue; }
        b.at = { fwd: lerp(b.at.fwd, to.fwd, left / d), side: lerp(b.at.side, to.side, left / d) };
        break;
      }
    });
    if (this.inside) {
      this.since += STEP;
      if (this.since > t.roofAfter) { train.closed = false; train.broken = true; }
    }
    this.seat(false);
  }

  /** Where it is on the way from the sky to the floor of the car. */
  private drop(b: Boarder): Spot & { y: number; yaw: number; crouch: boolean; grip: number; tilt: number; walking: boolean } {
    const t = this.w.tuning.hightide, k = t.breach, edge = t.train.car.width / 2 + k.swing.clear, south = { yaw: 0, tilt: 0, grip: 0, walking: false, fwd: b.fwd };
    let s = b.time;
    // Straight down, a little ahead of the train, faster than anything could jump.
    if (s < k.fall.seconds) { const q = clamp(s / k.fall.seconds, 0, 1); return { ...south, fwd: b.fwd + (1 - q) * k.fall.ahead, side: b.side, y: lerp(k.fall.height, b.top, q), crouch: q > 0.6 }; }
    s -= k.fall.seconds;
    if (s < k.crouch) return { ...south, side: b.side, y: b.top, crouch: s < k.crouch * 0.7 };
    s -= k.crouch;
    const lip = t.train.car.width / 2 - 0.25;
    if (s < k.walk) return { ...south, side: lerp(b.side, lip, s / k.walk), y: lerp(b.top, k.roof, s / k.walk), crouch: false, walking: true };
    s -= k.walk;
    // It turns its back on the drop and steps off, hands on the edge of the roof.
    const pivot = k.roof + 0.15, angle = (q: number) => lerp(k.swing.out, -k.swing.in, q);
    const hung = (a: number) => ({ side: edge + Math.sin(a) * k.swing.reach, y: pivot - Math.cos(a) * k.swing.reach });
    if (s < k.turn) {
      const q = s / k.turn, to = hung(k.swing.out), e = q * q * (3 - 2 * q);
      return { ...south, side: lerp(lip, to.side, Math.sqrt(e)), y: lerp(k.roof, to.y, e), yaw: Math.PI * Math.min(1, q * 1.6), crouch: q < 0.5, grip: e, tilt: k.swing.out * e };
    }
    // Then it lets its weight carry it through the glass, feet first, and lets go.
    const q = clamp((s - k.turn) / k.swing.seconds, 0, 1), go = clamp(q / k.swing.release, 0, 1), a = angle(go * go), h = hung(a), off = clamp((q - k.swing.release) / (1 - k.swing.release), 0, 1);
    return { ...south, yaw: Math.PI, crouch: off > 0, side: lerp(h.side, -k.swing.land, off), y: lerp(h.y, 0, off * off), grip: 1 - off, tilt: a * (1 - off) };
  }

  private seat(first: boolean): void {
    const { train } = this;
    for (const b of this.list) {
      const { unit: u } = b, ride = u.riding;
      if (!ride || u.state !== 'active') continue;
      const d = b.at ? null : this.drop(b), at = b.at ?? d!, x = train.x + at.fwd, z = train.z + at.side;
      const dx = x - u.x - (train.x - train.px), dz = z - u.z, moved = first ? 0 : Math.hypot(dx, dz), walking = !first && moved > 1e-3 && (!d || d.walking);
      u.vx = walking ? dx / STEP : 0; u.vz = walking ? dz / STEP : 0;
      if (walking) u.travel += moved;
      if (d) u.yaw = d.yaw; else if (walking) u.yaw = Math.atan2(dx, dz); else if (!b.way.length) u.yaw = 0;
      const y = d ? d.y : 0;
      ride.py = first ? y : ride.y; ride.y = y;
      ride.tilt = d?.tilt ?? 0; ride.grip = d?.grip ?? 0;
      u.crouched = d?.crouch ?? false;
      u.x = x; u.z = z;
      if (first) { u.px = x; u.pz = z; u.pyaw = u.yaw; }
      if (u.brain) u.brain.state = walking ? 'advance' : 'ready';
      if (!this.out || b.way.length) continue;
      u.riding = null;
      u.vx = u.vz = 0;
      if (u.brain) { u.brain.state = 'ready'; u.brain.time = 0; }
    }
  }
}
