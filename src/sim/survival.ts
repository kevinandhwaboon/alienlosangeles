import { STEP } from '../core/loop';
import { dist, yawOf, type Vec2 } from '../core/math';
import type { Unit } from './types';
import type { World } from './world';

/** What survival needs from whoever runs the aliens. */
export interface Horde { maxShooters: number; tempo: number; alert(u: Unit, at: Vec2): void }

/** Endless waves. Each is bigger, better coordinated and quicker than the last. */
export class Survival {
  phase: 'break' | 'fight' | 'over' = 'break';
  /** The wave under way, or the last one finished during a break. 0 before the first. */
  wave = 0;
  /** Seconds left in the break. */
  timer: number;
  /** Seconds since the run ended. */
  since = 0;
  kills = 0;
  private waiting = 0;
  private next = 0;
  private readonly counted = new Set<number>();

  constructor(private readonly w: World, private readonly horde: Horde, private readonly entries: readonly Vec2[]) { this.timer = w.tuning.survival.firstBreak; }

  static size(n: number, t: World['tuning']['survival']): number { return Math.floor(t.count + t.countPerWave * (n - 1) + t.countGrowth * (n - 1) ** 2); }

  private get living(): Unit[] { return this.w.units.filter((u) => u.kind === 'wader' && u.state === 'active'); }
  /** Aliens still to deal with, including those not here yet. */
  get left(): number { return this.waiting + this.living.length; }

  /** Call after every world step. */
  step(): void {
    const { w } = this, t = w.tuning.survival, p = w.player;
    for (const u of w.units) if (u.kind === 'wader' && u.state === 'dead' && !this.counted.has(u.id)) { this.counted.add(u.id); this.kills++; }
    if (this.phase === 'over') { this.since += STEP; return; }
    // Nobody is left who could get the player up again.
    if (!p || p.state === 'dead' || (p.state === 'down' && !w.squad.some((u) => u.state === 'active'))) {
      this.phase = 'over';
      w.emit({ type: 'over' });
      return;
    }
    if (this.phase === 'break') {
      this.timer -= STEP;
      if (this.timer > 0) return;
      this.begin(this.wave + 1);
    }
    this.next -= STEP;
    if (this.waiting > 0 && this.next <= 0) this.arrive(p);
    if (this.left > 0) return;
    this.phase = 'break';
    this.timer = t.breakSeconds;
    // Everyone standing patches up. The rifleman gets new flashbangs, and the player goes to the crate.
    for (const u of w.squad) if (u.state === 'active') { u.health = u.maxHealth; w.restock(u); }
    if (p.state === 'active') p.health = p.maxHealth;
    w.emit({ type: 'waveClear', wave: this.wave });
  }

  private begin(n: number): void {
    const t = this.w.tuning.survival;
    this.phase = 'fight';
    this.wave = n;
    this.timer = this.next = 0;
    this.waiting = Survival.size(n, t);
    this.horde.maxShooters = Math.min(t.shootersMax, Math.floor(t.shooters + t.shootersPerWave * (n - 1)));
    this.horde.tempo = Math.min(t.tempoMax, 1 + t.tempoPerWave * (n - 1));
    this.w.emit({ type: 'wave', wave: n });
  }

  /** A few more walk in together, from somewhere the squad is not. */
  private arrive(p: Unit): void {
    const { w } = this, t = w.tuning.survival, n = this.wave - 1;
    const room = Math.floor(Math.min(t.aliveMax, t.alive + t.alivePerWave * n)) - this.living.length;
    const count = Math.min(room, this.waiting, Math.min(t.groupMax, Math.floor(t.group + t.groupPerWave * n)));
    if (count <= 0) return;
    this.next = t.groupEvery;
    const marines = w.units.filter((u) => u.kind === 'marine' && u.state === 'active');
    const gap = (e: Vec2) => Math.min(...marines.map((m) => dist(m, e)));
    const far = this.entries.filter((e) => gap(e) >= t.entryDistance);
    const at = far.length ? w.rng.pick(far) : [...this.entries].sort((a, b) => gap(b) - gap(a))[0]!;
    for (let i = 0; i < count; i++) {
      const inward = yawOf(-at.x, -at.z), side = (i - (count - 1) / 2) * 1.2;
      const u = w.spawn('wader', at.x + Math.cos(inward) * side, at.z - Math.sin(inward) * side, yawOf(p.x - at.x, p.z - at.z));
      this.horde.alert(u, p);
      this.waiting--;
    }
  }
}
