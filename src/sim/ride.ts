import { STEP } from '../core/loop';
import { clamp, lerp, type Vec2 } from '../core/math';
import { places } from '../levels/lastStop';
import type { Box } from './collision';
import type { Unit } from './types';
import type { World } from './world';

/** Where a rider is at a moment of getting out: across, along and above the vehicle, and how far down they sit. */
interface Key { t: number; side: number; fwd: number; y: number; sit: number }
interface Rider { unit: Unit; keys: Key[]; starts: number; faces: number; out: boolean }

/** Straight up a road, toward the north. */
export interface Route { from: Vec2; stop: Vec2; yaw: number }

/** The Humvee that brings the squad in, lets them out and backs away. No idea of the screen. */
export class Ride {
  x: number; z: number;
  px: number; pz: number;
  readonly yaw: number;
  phase: 'in' | 'unload' | 'out' | 'parked' | 'gone' = 'in';
  /** Metres per second, negative in reverse. */
  speed: number;
  /** 0 shut, 1 open. */
  door = 0;
  gate = 0;
  /** Seconds since it stopped. */
  time = 0;
  private readonly riders: Rider[];
  private box: Box | null = null;

  /** `stays` leaves it standing where it stopped. */
  constructor(private readonly w: World, private readonly route: Route = places.ride, private readonly stays = false) {
    this.x = this.px = route.from.x; this.z = this.pz = route.from.z;
    this.yaw = route.yaw;
    const t = w.tuning.mission.ride, all = [w.player!, ...w.squad];
    this.speed = t.speed;
    this.riders = all.map((unit, i) => {
      unit.riding = { y: 0, py: 0, sit: 1 };
      if (i === 0) {
        const { side, fwd, y } = t.cab, s = Math.sign(side);
        return { unit, starts: t.cabAt, faces: 0, out: false, keys: [
          { t: 0, side, fwd, y, sit: 1 }, { t: 0.32, side: s * 1.2, fwd, y: y * 0.8, sit: 0.25 }, { t: 0.6, side: s * t.cabExit, fwd: fwd - 0.1, y: 0, sit: 0 },
        ] };
      }
      // Whoever sits nearest the tailgate goes first.
      const seat = t.bed[(i - 1) % t.bed.length]!, queue = [...t.bed].sort((a, b) => a.fwd - b.fwd).indexOf(seat), aisle = seat.side * 0.35;
      const walk = Math.abs(t.edge - seat.fwd) / t.bedWalk, up = 0.28;
      return { unit, starts: t.bedAt + queue * t.bedEvery, faces: -Math.sign(seat.side) * (Math.PI / 2), out: false, keys: [
        { t: 0, side: seat.side, fwd: seat.fwd, y: t.bedSeat, sit: 1 }, { t: up, side: aisle, fwd: seat.fwd, y: t.bedFloor, sit: 0 },
        { t: up + walk, side: aisle, fwd: t.edge, y: t.bedFloor, sit: 0 }, { t: up + walk + t.hop, side: Math.sign(seat.side) * t.bedExit, fwd: t.edge - t.hopLength, y: 0, sit: 0 },
      ] };
    });
    this.seat();
    for (const { unit: u } of this.riders) { u.px = u.x; u.pz = u.z; u.pyaw = u.yaw; u.riding!.py = u.riding!.y; }
  }

  /** The player is still in it. */
  get carrying(): boolean { return this.riders[0]!.unit.riding !== null; }
  get moving(): boolean { return this.phase === 'in' || this.phase === 'out'; }

  /** A spot on the vehicle, in the world. */
  at(side: number, fwd: number): Vec2 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: this.x + side * c + fwd * s, z: this.z - side * s + fwd * c };
  }

  /** Straight to standing beside it. */
  skip(): void {
    if (this.phase === 'in') this.stop();
    if (this.phase !== 'unload') return;
    this.time = Math.max(this.time, ...this.riders.map((r) => r.starts + r.keys.at(-1)!.t));
    this.seat();
  }

  /** Call after the world has stepped. */
  step(): void {
    const t = this.w.tuning.mission.ride;
    this.px = this.x; this.pz = this.z;
    if (this.phase === 'gone' || this.phase === 'parked') return;
    if (this.phase === 'in') {
      const left = this.z - this.route.stop.z;
      // As fast as it can still stop from.
      this.speed = Math.min(t.speed, Math.sqrt(2 * t.brake * Math.max(0, left)));
      this.z -= Math.max(this.speed, 0.15) * STEP;
      if (this.z <= this.route.stop.z + 0.02) this.stop();
      this.seat();
      return;
    }
    this.time += STEP;
    this.seat();
    const done = Math.max(...this.riders.map((r) => r.starts + r.keys.at(-1)!.t)), shut = clamp((this.time - done - t.shutAfter) / t.doorSeconds, 0, 1);
    this.door = clamp((this.time - t.doorAt) / t.doorSeconds, 0, 1) - shut;
    this.gate = clamp((this.time - t.gateAt) / t.doorSeconds, 0, 1) - shut;
    if (this.phase === 'unload' && this.time >= done + t.shutAfter + t.doorSeconds) this.phase = this.stays ? 'parked' : 'out';
    if (this.phase === 'out') this.leave();
  }

  private stop(): void {
    const t = this.w.tuning.mission.ride;
    this.phase = 'unload';
    this.x = this.route.stop.x; this.z = this.route.stop.z;
    this.speed = 0;
    this.w.boxes.push((this.box = { x: this.x, z: this.z, ...t.size }));
  }

  /** Backs out the way it came. Anyone behind it is waved aside, and it waits for them. */
  private leave(): void {
    const t = this.w.tuning.mission.ride, rear = this.z + t.size.d / 2, half = t.size.w / 2;
    let blocked = false;
    for (const u of this.w.units) {
      u.waved = false;
      if (u.state === 'dead' || Math.abs(u.x - this.x) > half + u.radius + t.berth || u.z < rear - 0.3 || u.z > rear + t.lookBack) continue;
      u.waved = true;
      if (u.state === 'active') u.x += (u.x < this.x ? -1 : 1) * t.waveAside * STEP;
      // Waved a little wider than it needs, so a squadmate drifting back to their spot doesn't hold it up.
      if (u.z < rear + t.keepBack && Math.abs(u.x - this.x) < half + u.radius) blocked = true;
    }
    this.speed = blocked ? Math.min(0, this.speed + t.brake * STEP) : Math.max(-t.reverse, this.speed - t.pull * STEP);
    this.z -= this.speed * STEP;
    this.box!.z = this.z;
    if (this.z < this.route.from.z) return;
    this.phase = 'gone';
    for (const u of this.w.units) u.waved = false;
    this.w.boxes.splice(this.w.boxes.indexOf(this.box!), 1);
  }

  /** Puts everyone still aboard where they are now, and lets go of those who have landed. */
  private seat(): void {
    for (const r of this.riders) {
      if (r.out) continue;
      const u = r.unit, { keys } = r, last = keys.at(-1)!, k = this.phase === 'in' ? 0 : clamp(this.time - r.starts, 0, last.t);
      let i = 0;
      while (i < keys.length - 2 && k > keys[i + 1]!.t) i++;
      const a = keys[i]!, b = keys[i + 1]!, q = (k - a.t) / (b.t - a.t), at = this.at(lerp(a.side, b.side, q), lerp(a.fwd, b.fwd, q)), drop = b === last;
      u.vx = u.vz = 0;
      if (k > 0) {
        // The legs move for as long as there is floor under them.
        const dx = at.x - u.x, dz = at.z - u.z, d = Math.hypot(dx, dz);
        if (!drop && d < 0.2) { u.vx = dx / STEP; u.vz = dz / STEP; u.travel += d; }
      }
      u.x = at.x; u.z = at.z;
      const ride = u.riding!, turn = clamp(k / keys[1]!.t, 0, 1);
      ride.py = ride.y;
      ride.y = lerp(a.y, b.y, drop ? q * q : q) + (drop ? 0.5 * q * (1 - q) : 0);
      ride.sit = lerp(a.sit, b.sit, q);
      // They turn from the bench to the way out.
      u.yaw = this.yaw + (r.faces === 0 ? Math.sign(keys[0]!.side) * turn * (Math.PI / 2) : r.faces + Math.sign(r.faces) * turn * (Math.PI / 2));
      u.aiming = u.sprinting = false;
      if (k < last.t) continue;
      r.out = true;
      u.riding = null; u.aiming = true;
      u.vx = u.vz = 0;
    }
  }
}
