import { STEP } from '../core/loop';
import { dist, lerp, rad, turnToward, yawOf, type Vec2 } from '../core/math';
import { freshBrain } from './brain';
import type { Unit } from './types';
import type { World } from './world';

/**
 * A rooted gun worked by two aliens, which throws slow shells in a high arc onto ground it cannot see.
 * The anchor holds it down. The feeder keeps it firing. Everyone can see where each shell will land.
 */
export class Mortar {
  phase: 'root' | 'fire' | 'down' | 'dead' = 'root';
  /** Seconds left of taking root, or until the next shell. */
  wait: number;
  yaw: number;
  /** Seconds since the last shell left. */
  since = 9;
  /** How far it has grown out of the ground, 0 to 1. */
  grown = 0;
  /** It has fired at least once. */
  heard = false;
  readonly anchor: Unit;
  readonly feeder: Unit;
  private left: number;
  private salvos = 0;
  private target: Unit | null = null;

  constructor(private readonly w: World, readonly x: number, readonly z: number, yaw: number) {
    const t = w.tuning.units.mortar;
    this.yaw = yaw;
    this.wait = t.rootSeconds;
    this.left = t.salvo;
    const crew = (o: { side: number; fwd: number }) => {
      const at = this.at(o.side, o.fwd), u = w.spawn('wader', at.x, at.z, yaw);
      u.serving = true;
      u.brain = freshBrain();
      return u;
    };
    this.anchor = crew(t.anchor);
    this.feeder = crew(t.feeder);
    this.anchor.crouched = true;
  }

  at(side: number, fwd: number): Vec2 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: this.x + side * c + fwd * s, z: this.z - side * s + fwd * c };
  }
  get alive(): boolean { return this.phase !== 'dead'; }
  get crew(): Unit[] { return [this.anchor, this.feeder].filter((u) => u.state === 'active'); }

  /** Call after the world has stepped. */
  step(): void {
    const { w } = this, t = w.tuning.units.mortar, crew = this.crew;
    this.since += STEP;
    if (this.phase === 'dead') { this.grown = Math.max(0, this.grown - STEP / 2); return; }
    if (!crew.length) { this.phase = 'dead'; return; }
    // Without its anchor it falls over, and whoever is left has to root it again.
    if (this.anchor.state !== 'active' && this.phase !== 'down' && !this.rerooted) { this.phase = 'down'; this.wait = t.rerootSeconds; }
    this.grown = this.phase === 'fire' ? 1 : this.phase === 'down' ? 0.45 : 1 - Math.max(0, this.wait) / t.rootSeconds;
    this.pose(crew);
    // Nobody works a gun with rounds cracking past, or blind.
    if (crew.some((u) => u.pinned || u.stun > 0)) return;
    this.wait -= STEP;
    if (this.wait > 0) return;
    if (this.phase !== 'fire') { if (this.phase === 'down') this.rerooted = true; this.phase = 'fire'; this.wait = t.shotEvery; return; }
    this.fire(crew.length < 2);
  }
  private rerooted = false;

  private pose(crew: Unit[]): void {
    const { w } = this, t = w.tuning.units.mortar;
    if (this.target?.state === 'active') this.yaw = turnToward(this.yaw, yawOf(this.target.x - this.x, this.target.z - this.z), rad(t.turnDegPerSecond) * STEP);
    for (const u of crew) {
      // The last one alive works it from the feeder's side.
      const o = u === this.anchor && crew.length > 1 ? t.anchor : t.feeder, to = this.at(o.side, o.fwd), d = dist(u, to), v = Math.min(1.6, d * 6) / Math.max(d, 1e-3);
      w.move(u, d < 0.05 ? 0 : (to.x - u.x) * v, d < 0.05 ? 0 : (to.z - u.z) * v, 14);
      u.yaw = turnToward(u.yaw, this.yaw, rad(w.tuning.units.wader.turnDegPerSecond) * STEP);
      u.crouched = u === this.anchor || u.pinned;
      const b = u.brain!;
      b.state = u.pinned ? 'pinned' : 'ready';
      b.cycle = 0;
    }
  }

  private fire(alone: boolean): void {
    const { w } = this, t = w.tuning.units.mortar, slow = alone ? 1 / t.loneRate : 1;
    const near = (u: Unit) => { const d = dist(u, this); return d > t.minRange && d < t.range; };
    const all = w.units.filter((u) => u.kind === 'marine' && u.state === 'active' && !u.riding && near(u)), p = w.player;
    if (!all.length) { this.wait = t.shotEvery; return; }
    // One spot per salvo. It keeps walking the shells toward it.
    if (this.left === t.salvo || this.target?.state !== 'active' || !near(this.target)) this.target = p && all.includes(p) && w.rng.next() < t.playerShare ? p : w.rng.pick(all);
    const at = this.target, off = lerp(t.scatter, t.scatterLast, Math.min(1, this.salvos / t.settleSalvos)), a = w.rng.range(0, Math.PI * 2), r = off * Math.sqrt(w.rng.next());
    const to = { x: at.x + at.vx * t.leadSeconds + Math.sin(a) * r, z: at.z + at.vz * t.leadSeconds + Math.cos(a) * r };
    w.lob('shell', this, t.muzzle, to, t.flight, t.arcHeight, this.feeder.id);
    w.emit({ type: 'lob', x: this.x, z: this.z });
    this.since = 0;
    this.heard = true;
    if (--this.left > 0) { this.wait = t.shotEvery * slow; return; }
    this.left = t.salvo;
    this.salvos++;
    this.wait = t.salvoEvery * slow;
  }
}
