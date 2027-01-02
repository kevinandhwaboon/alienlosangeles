import { STEP } from '../core/loop';
import { clamp, dist, lerp, yawOf, type Vec2 } from '../core/math';
import type { Box } from './collision';
import type { Unit } from './types';
import type { World } from './world';

/** Where someone is on the way in or out: along the car and across it, from its middle. */
interface Key { t: number; fwd: number; side: number }
interface Rider { unit: Unit; spot: number; keys: Key[]; time: number; out: boolean; /** On the way to the platform. */ off: boolean }

/**
 * An E Line train of two cars, always heading east along the map with its doors on the south side.
 * The squad rides in the front car. Its floor is level with the platform, so nobody climbs.
 */
export class Train {
  /** Middle of the front car. */
  x: number; px: number;
  readonly z: number;
  phase: 'in' | 'stopped' | 'out' = 'stopped';
  speed = 0;
  /** 0 shut, 1 open. */
  doors = 0;
  /** Seconds since it stopped or set off. */
  time = 0;
  /** Only this door of the front car opens, by hand, while there is no power. */
  only: number | null = null;
  /** The roofs stay on, because the story is happening on top of them. */
  closed = false;
  /** There are aliens in the second car. */
  broken = false;
  private wanted = false;
  private gap = 0;
  private readonly cruise: number;
  private readonly riders: Rider[] = [];
  private box: Box | null = null;

  constructor(private readonly w: World, readonly stop: Vec2, arriving: boolean, run: { cruise: number; runIn: number } = w.tuning.hightide.train) {
    const t = w.tuning.hightide.train;
    this.z = stop.z;
    this.x = this.px = arriving ? stop.x - run.runIn : stop.x;
    this.cruise = arriving ? run.cruise : t.cruise;
    if (arriving) { this.phase = 'in'; this.speed = this.cruise; } else this.settle();
  }

  /** The body of both cars, where the train stands. */
  static footprint(t: World['tuning']['hightide']['train'], stop: Vec2): Box {
    const { length, gap, width, height } = t.car;
    return { x: stop.x - (length + gap) / 2, z: stop.z, w: length * 2 + gap, d: width, h: height };
  }

  private settle(): void {
    this.phase = 'stopped'; this.speed = 0; this.time = 0;
    this.x = this.stop.x;
    this.w.boxes.push((this.box = Train.footprint(this.w.tuning.hightide.train, this.stop)));
  }

  open(only: number | null = null): void { this.wanted = true; this.only = only; }
  shut(): void { this.wanted = false; }
  get moving(): boolean { return this.phase !== 'stopped'; }
  /** Everyone who got on is standing where they ride. */
  get settled(): boolean { return this.riders.every((r) => r.out || r.time >= r.keys.at(-1)!.t); }
  get empty(): boolean { return this.riders.every((r) => r.out); }
  has(u: Unit): boolean { return this.riders.some((r) => r.unit === u && !r.out); }

  /** The platform beside a door of the front car. */
  doorway(i: number): Vec2 { const t = this.w.tuning.hightide.train; return { x: this.stop.x + t.doors[i]!, z: this.z + t.car.width / 2 + 0.9 }; }
  /** The door nearest to a point. */
  nearest(p: Vec2): number { return this.w.tuning.hightide.train.doors.map((_, i) => i).sort((a, b) => dist(this.doorway(a), p) - dist(this.doorway(b), p))[0]!; }

  /** Puts people aboard before it arrives. Each has a place of their own. */
  carry(units: Unit[]): void {
    units.forEach((unit, i) => {
      const s = this.spot(unit, i);
      unit.riding = { y: 0, py: 0, sit: 0 };
      unit.aiming = false;
      this.riders.push({ unit, spot: i, keys: [{ t: 0, ...s }], time: 0, out: false, off: false });
    });
    this.seat();
    for (const { unit: u } of this.riders) { u.px = u.x; u.pz = u.z; u.yaw = u.pyaw = Math.PI / 2; }
  }
  private spot(u: Unit, i: number): { fwd: number; side: number } {
    const t = this.w.tuning.hightide.train;
    return u.kind === 'civilian' ? { fwd: t.cab, side: 0 } : t.spots[i % t.spots.length]!;
  }

  /** Skips the rest of the run in. */
  hurry(): void { if (this.phase === 'in') this.settle(); }

  /** Lets the Marines out one after another, each to a spot of their own on the platform. At the end of the line the operator gets off too. */
  letOut(everyone = false): void {
    const t = this.w.tuning.hightide.train, out = this.riders.filter((r) => !r.out && (everyone || r.unit.kind === 'marine'));
    out.forEach((r, i) => {
      const a = r.keys.at(-1)!, door = t.doors[r.unit.kind === 'civilian' ? 3 : i % 2 ? 1 : 2]!, step = t.car.width / 2;
      const turn = 0.25 * (i % 3) - 0.25;
      r.keys = [{ t: 0, fwd: a.fwd, side: a.side }];
      r.time = -i * t.every;
      r.off = true;
      this.walk(r, door, 0); this.walk(r, door, step + 0.7); this.walk(r, door + turn * 6 + (i % 2 ? -1 : 1), step + 1.5 + (i % 2) * 0.8);
    });
  }
  private walk(r: Rider, fwd: number, side: number): void {
    const a = r.keys.at(-1)!;
    r.keys.push({ t: a.t + Math.max(0.05, Math.hypot(fwd - a.fwd, side - a.side) / this.w.tuning.hightide.train.walk), fwd, side });
  }

  /** True once there is room in the doorway for the next one. */
  get ready(): boolean { return this.phase === 'stopped' && this.doors >= 1 && this.gap <= 0; }
  /** Sends someone in through the nearest door. */
  board(u: Unit): void {
    const t = this.w.tuning.hightide.train, mine = this.riders.filter((r) => !r.out && r.unit.kind === u.kind).length, s = this.spot(u, mine), door = t.doors[this.nearest(u)]!;
    const r: Rider = { unit: u, spot: mine, time: 0, out: false, off: false, keys: [{ t: 0, fwd: u.x - this.x, side: u.z - this.z }] };
    this.walk(r, door, t.car.width / 2 + 0.6); this.walk(r, door, s.side); this.walk(r, s.fwd, s.side);
    u.riding = { y: 0, py: 0, sit: 0 };
    u.crouched = u.aiming = u.sprinting = false;
    u.hug = null; u.tucked = null; u.throwing = null; u.stun = 0;
    this.riders.push(r);
    this.gap = t.every;
  }

  depart(): void {
    this.phase = 'out'; this.time = 0;
    if (this.box) this.w.boxes.splice(this.w.boxes.indexOf(this.box), 1);
    this.box = null;
  }

  /** Call after the world has stepped. */
  step(): void {
    const t = this.w.tuning.hightide.train;
    this.px = this.x;
    this.time += STEP;
    this.gap = Math.max(0, this.gap - STEP);
    this.doors = clamp(this.doors + (this.wanted && this.phase === 'stopped' ? 1 : -1) * (STEP / t.doorSeconds), 0, 1);
    if (this.phase === 'in') {
      const left = this.stop.x - this.x;
      // As fast as it can still stop from.
      this.speed = Math.min(this.cruise, Math.sqrt(2 * t.brake * Math.max(0, left)));
      this.x += Math.max(this.speed, 0.15) * STEP;
      if (this.stop.x - this.x < 0.02) this.settle();
    } else if (this.phase === 'out') {
      this.speed = Math.min(t.cruise, this.speed + t.accelerate * STEP);
      this.x += this.speed * STEP;
    }
    this.seat();
  }

  private seat(): void {
    for (const r of this.riders) {
      if (r.out) continue;
      const u = r.unit, last = r.keys.at(-1)!;
      r.time = Math.min(last.t, r.time + (this.phase === 'stopped' ? STEP : 0));
      const k = Math.max(0, r.time);
      let i = 0;
      while (i < r.keys.length - 2 && k > r.keys[i + 1]!.t) i++;
      const a = r.keys[i]!, b = r.keys[i + 1] ?? a, q = b === a ? 0 : clamp((k - a.t) / (b.t - a.t), 0, 1);
      const x = this.x + lerp(a.fwd, b.fwd, q), z = this.z + lerp(a.side, b.side, q), walking = k > 0 && k < last.t;
      const dx = x - u.x, dz = z - u.z;
      u.vx = walking ? dx / STEP : 0; u.vz = walking ? dz / STEP : 0;
      if (walking) { u.travel += Math.hypot(dx, dz); if (Math.hypot(dx, dz) > 1e-4) u.yaw = yawOf(dx, dz); }
      // Standing, they look ahead or out of the windows.
      else if (k >= last.t && !r.off) u.yaw = r.unit.kind === 'civilian' || r.spot % 2 === 0 ? Math.PI / 2 : 0.5;
      u.riding!.work = r.unit.kind === 'civilian' && k >= last.t && !r.off;
      u.x = x; u.z = z;
      if (!r.off || k < last.t) continue;
      r.out = true;
      u.riding = null; u.aiming = u.kind === 'marine';
      u.vx = u.vz = 0;
    }
  }
}
