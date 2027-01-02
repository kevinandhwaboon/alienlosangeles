import { STEP } from '../core/loop';
import { clamp, dist, lerp, rad, turnToward, yawOf, type Vec2 } from '../core/math';
import type { Box } from './collision';
import type { Unit } from './types';
import type { World } from './world';

/**
 * The heavy vehicle that hauls itself out of the sea. Nothing the squad carries gets through it.
 * It wipes out the other fire team, then follows the player up the beach, one marked strike at a time.
 */
export class Breakwater {
  x: number; z: number; y: number;
  px: number; pz: number; py: number;
  yaw = Math.PI / 2; pyaw = Math.PI / 2;
  phase: 'rise' | 'crawl' | 'aim' | 'strike' | 'hunt' = 'rise';
  /** How bright the slit glows, 0 to 1. */
  charge = 0;
  /** Seconds since it last let go. */
  since = 9;
  /** Metres walked, for the legs. */
  travel = 0;
  time = 0;
  /** The line of the first strike while it aims. */
  mark: { from: Vec2; to: Vec2 } | null = null;
  private box: Box | null = null;
  private hits = 0;
  private next: number;

  constructor(private readonly w: World, private readonly way: { from: Vec2; shore: Vec2; halt: Vec2; end: Vec2 }, private readonly victims: Unit[], alone = false) {
    const t = w.tuning.hightide.breakwater;
    this.next = t.lanceEvery;
    const at = alone ? way.halt : way.from;
    this.x = this.px = at.x; this.z = this.pz = at.z;
    this.y = this.py = alone ? 0 : -t.depth;
    if (alone) { this.phase = 'hunt'; this.land(); }
  }

  /** The other team is gone and it has turned to the player. */
  get done(): boolean { return this.phase === 'hunt'; }

  private land(): void {
    const t = this.w.tuning.hightide.breakwater;
    this.w.boxes.push((this.box = { x: this.x, z: this.z, w: t.length, d: t.width, h: t.height }));
  }
  private go(to: Vec2, speed: number): boolean {
    const d = dist(this, to), v = Math.min(d, speed * STEP);
    if (d < 0.05) return true;
    this.x += ((to.x - this.x) / d) * v; this.z += ((to.z - this.z) / d) * v;
    this.travel += v;
    if (this.box) { this.box.x = this.x; this.box.z = this.z; }
    return false;
  }

  /** Call after the world has stepped. */
  step(): void {
    const { w, way } = this, t = w.tuning.hightide.breakwater;
    this.px = this.x; this.pz = this.z; this.py = this.y; this.pyaw = this.yaw;
    this.time += STEP; this.since += STEP;
    if (this.phase === 'rise') {
      const k = clamp(this.time / t.riseSeconds, 0, 1);
      this.x = lerp(way.from.x, way.shore.x, k); this.z = lerp(way.from.z, way.shore.z, k);
      this.y = -t.depth * (1 - k) ** 1.4;
      this.travel += (dist(way.from, way.shore) / t.riseSeconds) * STEP;
      if (Math.floor(this.time * 9) !== Math.floor((this.time - STEP) * 9) && k < 0.95) { const a = w.rng.range(-1, 1); w.emit({ type: 'splash', x: this.x + a * t.length * 0.5, z: this.z + w.rng.range(-0.5, 0.5) * t.width }); }
      if (k < 1) return;
      this.land();
      this.phase = 'crawl'; this.time = 0;
      return;
    }
    if (this.phase === 'crawl') {
      if (!this.go(way.halt, t.crawl)) return;
      this.phase = 'aim'; this.time = 0;
      const alive = this.victims.filter((u) => u.state !== 'dead'), c = alive.length ? { x: alive.reduce((s, u) => s + u.x, 0) / alive.length, z: alive.reduce((s, u) => s + u.z, 0) / alive.length } : way.end;
      // A line across where they stand, as wide as they are spread.
      const a = yawOf(c.x - this.x, c.z - this.z) + Math.PI / 2, half = ((t.blasts - 1) / 2) * t.spacing;
      this.mark = { from: { x: c.x - Math.sin(a) * half, z: c.z - Math.cos(a) * half }, to: { x: c.x + Math.sin(a) * half, z: c.z + Math.cos(a) * half } };
      w.emit({ type: 'lanceCharge', seconds: t.chargeSeconds });
      return;
    }
    if (this.phase === 'aim') {
      this.face(this.mark!.from);
      this.charge = clamp(this.time / t.chargeSeconds, 0, 1);
      if (this.time >= t.chargeSeconds) { this.phase = 'strike'; this.time = 0; }
      return;
    }
    if (this.phase === 'strike') {
      if (this.time < this.hits * t.blastGap) return;
      const k = this.hits / (t.blasts - 1), at = { x: lerp(this.mark!.from.x, this.mark!.to.x, k), z: lerp(this.mark!.from.z, this.mark!.to.z, k) };
      this.beam(at);
      w.explode(at.x, at.z, 'lance');
      for (const u of this.victims) if (u.state !== 'dead' && dist(u, at) < w.tuning.units.lance.radius) w.kill(u);
      if (++this.hits < t.blasts) return;
      for (const u of this.victims) if (u.state !== 'dead') w.kill(u);
      this.phase = 'hunt'; this.time = 0; this.charge = 0; this.mark = null;
      return;
    }
    this.hunt();
  }

  private face(at: Vec2): void { this.yaw = turnToward(this.yaw, yawOf(at.x - this.x, at.z - this.z), rad(this.w.tuning.hightide.breakwater.turnDegPerSecond) * STEP); }
  /** Where the light leaves it. */
  get emitter(): Vec2 { const t = this.w.tuning.hightide.breakwater; return { x: this.x + Math.sin(this.yaw) * t.length * 0.5, z: this.z + Math.cos(this.yaw) * t.length * 0.5 }; }
  private beam(to: Vec2): void {
    const e = this.emitter;
    this.since = 0;
    this.w.emit({ type: 'lance', x: e.x, y: this.w.tuning.hightide.breakwater.emitter, z: e.z, toX: to.x, toZ: to.z });
  }

  private strike: { at: Vec2; left: number } | null = null;
  /** Creeps after the squad and strikes a marked circle near the player every few seconds. */
  private hunt(): void {
    const { w } = this, t = w.tuning.hightide.breakwater, p = w.player;
    if (this.time > 2) this.go(this.way.end, t.creep);
    if (this.strike) {
      this.charge = 1 - this.strike.left / t.lanceWarning;
      this.strike.left -= STEP;
      if (this.strike.left > 0) return;
      this.beam(this.strike.at);
      this.strike = null;
      this.charge = 0;
      return;
    }
    if (!p || p.state !== 'active' || p.riding) return;
    this.face(p);
    this.next -= STEP;
    if (this.next > 0) return;
    this.next = t.lanceEvery;
    const a = w.rng.range(0, Math.PI * 2), r = t.lanceScatter * w.rng.next(), at = { x: p.x + p.vx * t.lanceLead + Math.sin(a) * r, z: p.z + p.vz * t.lanceLead + Math.cos(a) * r };
    this.strike = { at, left: t.lanceWarning };
    // The circle on the ground is the warning. Nothing flies.
    w.lob('lance', at, 0.1, at, t.lanceWarning, 0, -1);
    w.emit({ type: 'lanceCharge', seconds: t.lanceWarning });
  }
}
