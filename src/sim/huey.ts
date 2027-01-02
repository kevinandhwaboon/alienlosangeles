import { STEP } from '../core/loop';
import { clamp, dist, lerp, lerpAngle, rad, turnToward, wrap, yawOf, type Vec2 } from '../core/math';
import type { Unit } from './types';
import type { World } from './world';

/** Where someone is on the way in: across, along and above the helicopter, which way they face, and how far down they sit. */
interface Key { t: number; side: number; fwd: number; y: number; sit: number; yaw: number }
interface Rider { unit: Unit; keys: Key[]; time: number }
export interface Gunner { unit: Unit; side: number; fwd: number; burst: number; pause: number }

/** One helicopter: how it flies, who climbs in and where they sit, and the two gunners at its doors. No idea of the screen. */
export class Huey {
  x = 0; y = 0; z = 0; yaw = 0;
  px = 0; py = 0; pz = 0; pyaw = 0;
  phase: 'away' | 'in' | 'down' | 'out' = 'away';
  /** Seconds into the approach or the way out. Starts below zero for the one that waits its turn. */
  time = 0;
  readonly gunners: Gunner[];
  private readonly riders: Rider[] = [];
  private gap = 0;

  constructor(private readonly w: World, readonly pad: Vec2 & { yaw: number }) {
    this.gunners = [-1, 1].map((s) => {
      const { side, fwd } = w.tuning.mission.huey.gunner;
      return { unit: w.addCrew('lmg'), side: s * side, fwd, burst: 0, pause: 0 };
    });
  }

  /** A spot on it, in the world. Positive `side` is its left. */
  at(side: number, fwd: number): Vec2 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: this.x + side * c + fwd * s, z: this.z - side * s + fwd * c };
  }
  private local(p: Vec2): { side: number; fwd: number } {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = p.x - this.x, dz = p.z - this.z;
    return { side: dx * c - dz * s, fwd: dx * s + dz * c };
  }

  /** Beside the door that faces the shed, where civilians wait their turn. */
  get door(): Vec2 { return this.at(-this.w.tuning.mission.huey.doorStep, this.w.tuning.mission.huey.doorFwd); }
  /** Everyone who started climbing in has sat down. */
  get settled(): boolean { return this.riders.every((r) => r.time >= r.keys.at(-1)!.t); }
  /** The last one in has cleared the door. */
  get ready(): boolean { return this.phase === 'down' && this.gap <= 0; }

  come(wait: number): void { this.phase = 'in'; this.time = -wait; this.fly(); this.keep(); }
  leave(wait: number): void { this.phase = 'out'; this.time = -wait; }

  /** Sends someone in through the nearest door. From here on nothing can hit them. */
  board(u: Unit): void {
    const t = this.w.tuning.mission.huey, mine = this.riders.filter((r) => r.unit.kind === u.kind).length, from = this.local(u), s = u.kind === 'civilian' ? -1 : from.side < 0 ? -1 : 1, keys: Key[] = [];
    const add = (after: number, side: number, fwd: number, y: number, sit: number, yaw: number) => keys.push({ t: (keys.at(-1)?.t ?? 0) + after, side, fwd, y, sit, yaw });
    const walk = (side: number, fwd: number, speed: number) => {
      const a = keys.at(-1)!, d = Math.hypot(side - a.side, fwd - a.fwd), yaw = d > 0.1 ? yawOf(side - a.side, fwd - a.fwd) : a.yaw;
      a.yaw = yaw;
      add(d / speed, side, fwd, a.y, 0, yaw);
    };
    add(0, from.side, from.fwd, 0, 0, u.yaw - this.yaw);
    if (u.kind === 'civilian') {
      const seat = t.seats[mine % t.seats.length]!;
      walk(s * t.doorStep, t.doorFwd, t.runSpeed);
      // One foot on the skid, then up over the sill and across to a bench.
      const inward = yawOf(-s, 0);
      add(t.stepSeconds, s * t.sill, t.doorFwd, t.floor, 0, inward);
      walk(seat.side, seat.fwd, t.cabinSpeed);
      add(t.sitSeconds, seat.side, seat.fwd, t.floor, 1, seat.fwd < t.doorFwd ? 0 : Math.PI);
    } else {
      // Marines sit in the open doors with their boots over the skid, so they turn round and hop up backwards.
      const taken = this.riders.filter((r) => r.unit.kind === 'marine' && Math.sign(r.keys.at(-1)!.side) === s).length, fwd = t.sills[taken % t.sills.length]!;
      walk(s * t.doorStep, fwd, t.runSpeed);
      add(t.turnSeconds, s * t.doorStep, fwd, 0, 0, yawOf(s, 0));
      add(t.stepSeconds, s * t.sill, fwd, t.sillSeat, 1, yawOf(s, 0));
    }
    u.riding = { y: 0, py: 0, sit: 0 };
    u.crouched = u.aiming = u.sprinting = false;
    u.hug = null; u.tucked = null; u.throwing = null; u.stun = 0;
    this.riders.push({ unit: u, keys, time: 0 });
    this.gap = t.boardEvery;
  }

  /** Call after the world has stepped. */
  step(): void {
    this.keep();
    if (this.phase === 'away') return;
    this.gap = Math.max(0, this.gap - STEP);
    if (this.phase !== 'down') { this.time += STEP; this.fly(); }
    for (const r of this.riders) this.seat(r);
    for (const g of this.gunners) this.gun(g);
  }

  private keep(): void { this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw; }

  /** A long approach from the south, a flare, and later the way out. */
  private fly(): void {
    const t = this.w.tuning.mission.huey, { pad } = this, ease = (k: number) => k * k * (3 - 2 * k), now = Math.max(0, this.time);
    if (this.phase === 'in') {
      const k = 1 - clamp(now / t.flySeconds, 0, 1), d = k * k, drop = ease(clamp((t.flySeconds - now) / t.landSeconds, 0, 1));
      this.x = pad.x + t.from.x * d; this.z = pad.z + t.from.z * d; this.y = t.height * drop;
      this.yaw = lerp(pad.yaw, yawOf(-t.from.x, -t.from.z), ease(clamp(k * 2.4, 0, 1)));
      // The downwash walks people off the spot before the skids touch it.
      if (now > t.flySeconds - t.washSeconds) for (const u of this.w.units) {
        if (u.state === 'dead' || u.riding || Math.abs(u.z - pad.z) > t.washWidth || u.x < pad.x - t.size.tail || u.x > pad.x + t.size.nose) continue;
        u.z += (u.z < pad.z ? -1 : 1) * t.washSpeed * STEP;
      }
      if (now < t.flySeconds) return;
      this.phase = 'down';
      this.x = pad.x; this.z = pad.z; this.y = 0; this.yaw = pad.yaw;
      // Now there is something there to walk round and hide behind. Bullets pass under the tail, people do not.
      const { nose, cabin, tail, w, boom, h } = t.size;
      this.w.boxes.push({ x: pad.x + (nose - cabin) / 2, z: pad.z, w: nose + cabin, d: w, h }, { x: pad.x - (cabin + tail) / 2, z: pad.z, w: tail - cabin, d: boom, h: 0.5 });
      return;
    }
    // Straight up, then a quarter turn on the spot, then away. Both fly the same heading, so they stay as far apart as their pads.
    const { out } = t, gone = (out.speedUp * Math.max(0, now - out.goAfter) ** 2) / 2;
    this.y = out.height * ease(clamp(now / out.liftSeconds, 0, 1));
    this.yaw = lerpAngle(pad.yaw, rad(out.headingDeg), ease(clamp((now - out.turnAfter) / out.turnSeconds, 0, 1)));
    this.x = pad.x + Math.sin(rad(out.headingDeg)) * gone;
    this.z = pad.z + Math.cos(rad(out.headingDeg)) * gone;
  }

  private seat(r: Rider): void {
    const { unit: u, keys } = r, last = keys.at(-1)!;
    const moving = r.time < last.t;
    r.time = Math.min(last.t, r.time + STEP);
    let i = 0;
    while (i < keys.length - 2 && r.time > keys[i + 1]!.t) i++;
    const a = keys[i]!, b = keys[i + 1]!, span = Math.max(1e-6, b.t - a.t), q = clamp((r.time - a.t) / span, 0, 1), at = this.at(lerp(a.side, b.side, q), lerp(a.fwd, b.fwd, q)), up = b.y - a.y;
    const d = Math.hypot(at.x - u.x, at.z - u.z), walking = moving && b.sit === 0;
    u.vx = walking ? (at.x - u.x) / STEP : 0; u.vz = walking ? (at.z - u.z) / STEP : 0;
    if (walking) u.travel += d;
    u.sprinting = walking && a.y === 0 && up === 0;
    u.x = at.x; u.z = at.z;
    u.yaw = turnToward(u.yaw, this.yaw + (up > 0 ? b.yaw : lerpAngle(a.yaw, b.yaw, q)), rad(540) * STEP);
    const ride = u.riding!;
    ride.py = ride.y;
    ride.y = this.y + lerp(a.y, b.y, q) + (up > 0 ? up * 0.9 * q * (1 - q) : 0);
    ride.sit = lerp(a.sit, b.sit, q);
  }

  /** Bursts at the nearest alien on that side, and a slow look round when there is none. */
  private gun(g: Gunner): void {
    const { w } = this, t = w.tuning.mission.huey.gunner, u = g.unit, at = this.at(g.side, g.fwd), out = this.yaw + Math.sign(g.side) * (Math.PI / 2), arc = rad(t.arcDeg);
    u.px = u.x; u.pz = u.z; u.pyaw = u.yaw;
    u.x = at.x; u.z = at.z;
    g.pause = Math.max(0, g.pause - STEP);
    const foe = this.y > t.ceiling ? undefined : w.units.filter((o) => o.kind === 'wader' && o.state === 'active' && !o.brain?.asleep && dist(o, u) < t.range && Math.abs(wrap(yawOf(o.x - u.x, o.z - u.z) - out)) < arc && w.sees(u, o))
      .sort((a, b) => dist(a, u) - dist(b, u))[0];
    const want = foe ? yawOf(foe.x - u.x, foe.z - u.z) : out + Math.sin(w.time * 0.6 + g.side) * 0.5;
    u.yaw = turnToward(u.yaw, want, rad(foe ? t.turnDegPerSecond : t.turnDegPerSecond / 3) * STEP);
    if (Math.abs(wrap(u.yaw - out)) > arc + 0.1) u.yaw = out;
    if (!foe || g.pause > 0 || Math.abs(wrap(want - u.yaw)) > 0.08 || !w.fire(u, true)) return;
    if (++g.burst >= t.burst) { g.burst = 0; g.pause = t.pause; }
  }
}
