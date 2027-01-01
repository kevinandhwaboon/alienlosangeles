import { STEP } from '../core/loop';
import { dist, rad, turnToward, wrap, yawOf, type Vec2 } from '../core/math';
import type { Unit, WaderBrain, WaderState } from '../sim/types';
import type { World } from '../sim/world';
import { Nav } from './nav';
import { Teams } from './teams';

export const freshBrain = (): WaderBrain => ({
  state: 'ready', time: 0, forced: null, target: null, known: null, sinceSeen: Infinity, sees: false,
  path: [], goal: null, cover: null, hold: 0, cycle: 0, boltsLeft: 0, bursts: 0, blocked: 0, stuck: 0, asleep: false, team: null, element: 0,
});

/** Runs every Wader. One instance per world, because it owns the map of the level. */
export class WaderAI {
  readonly nav: Nav;
  frozen = false;
  holdFire = false;
  /** How many may shoot at the player at once. The rest move or wait their turn. */
  maxShooters: number;
  /** Above 1 they wait less between actions. Later survival waves raise it. */
  tempo = 1;

  readonly teams = new Teams();
  /** Where the player last settled, and for how long. A squad that stays put gets flanked. */
  private camp: Vec2 | null = null;
  private camped = 0;

  constructor(world: World, half?: Vec2) {
    const u = world.tuning.units;
    this.maxShooters = u.wader.ai.maxShooters;
    this.nav = new Nav([...world.boxes, ...world.keepClear], u.wader.radius, { minHeight: u.cover.minHeight, maxHeight: u.muzzleHeight }, half);
    world.minds.push((w) => this.think(w));
  }

  /** Tells a fresh Wader where the fight is. */
  alert(u: Unit, at: Vec2): void {
    const b = (u.brain ??= freshBrain());
    b.known = { x: at.x, z: at.z };
  }

  private think(w: World): void {
    const p = w.player, a = w.tuning.units.wader.ai;
    if (p && this.camp && dist(p, this.camp) <= a.squadStillWithin) this.camped += STEP;
    else { this.camp = p && { x: p.x, z: p.z }; this.camped = p ? 0 : Infinity; }
    if (!this.frozen) this.teams.update(w);
    for (const u of w.units) {
      if (u.kind !== 'wader' || u.state !== 'active') continue;
      const b = (u.brain ??= freshBrain());
      if (this.frozen || u.frozen) { u.vx = u.vz = 0; u.crouched = false; b.cycle = 0; continue; }
      if (b.asleep && !this.wakes(w, u, b)) { this.stand(w, u); u.crouched = false; continue; }
      // Blinded: it stands swaying, out of cover, and has lost track of everyone.
      if (u.stun > 0) {
        this.stand(w, u);
        this.enter(b, 'ready');
        u.crouched = b.sees = false;
        b.target = null;
        continue;
      }
      this.one(w, u, b);
    }
  }

  /** Noticing something: a marine close enough, a shot, a flash, or one of its own already fighting. */
  private wakes(w: World, u: Unit, b: WaderBrain): boolean {
    const a = w.tuning.units.wader.ai;
    const near = w.units.some((o) => o.state === 'active' && (w.hostile(u, o)
      ? o.kind === 'marine' && dist(o, u) < a.wakeSight && w.sees(u, o)
      : o !== u && o.brain && !o.brain.asleep && o.brain.known && dist(o, u) < a.wakeOthers));
    if (!near && u.sinceSuppressed > 0.2 && u.sinceDamage > 0.2 && u.stun <= 0) return false;
    b.asleep = false;
    const p = w.player;
    if (p) b.known = { x: p.x, z: p.z };
    return true;
  }

  private enter(b: WaderBrain, state: WaderState, hold = 0): void {
    b.state = state; b.time = 0; b.hold = hold; b.cycle = 0;
    if (state !== 'advance') { b.path = []; b.goal = null; }
  }

  private one(w: World, u: Unit, b: WaderBrain): void {
    const t = w.tuning.units.wader, a = t.ai, target = this.look(w, u, b);
    b.time += STEP;

    if (b.forced) { if (b.state !== b.forced) this.enter(b, b.forced); }
    else if (u.pinned && b.state !== 'pinned' && b.state !== 'cut') this.enter(b, 'pinned');
    else if (!u.pinned && b.state === 'pinned') this.enter(b, 'ready', (a.holdSeconds * 0.5) / this.tempo);

    switch (b.state) {
      case 'ready': this.ready(w, u, b, target); break;
      case 'advance': this.advance(w, u, b, target); break;
      case 'fire': this.fire(w, u, b, target); break;
      case 'pinned':
        this.stand(w, u);
        this.shoot(w, u, b, target, t.gun.pinnedInterval);
        break;
      case 'cut': {
        // No orders: it drifts, turns slowly and does not shoot.
        const drift = Math.sin(b.time * 0.9 + u.id) * 1.6;
        u.yaw = wrap(u.yaw + drift * STEP * 0.6);
        w.move(u, Math.sin(u.yaw) * t.walkSpeed * 0.35, Math.cos(u.yaw) * t.walkSpeed * 0.35, t.acceleration);
        if (!b.forced && b.time > a.cutOffSeconds) this.enter(b, 'ready');
        break;
      }
    }
    u.crouched = (b.state === 'ready' || b.state === 'pinned') && w.besideCover(u);
    if (b.state !== 'cut' && (b.state !== 'advance' || b.sees) && b.known) {
      const at = b.state === 'pinned' && u.threat ? u.threat : b.known;
      const rate = rad(b.state === 'pinned' ? t.pinnedTurnDegPerSecond : t.turnDegPerSecond) * STEP;
      u.yaw = turnToward(u.yaw, yawOf(at.x - u.x, at.z - u.z), rate);
    }
  }

  /** Keeps track of the nearest marine it can see, and where it last saw one. */
  private look(w: World, u: Unit, b: WaderBrain): Unit | null {
    const a = w.tuning.units.wader.ai;
    let best: Unit | null = null, bestD = a.sight;
    // Marines first. Civilians only when there is nobody else to shoot at.
    for (const kind of ['marine', 'civilian'] as const) if (!best) for (const o of w.units) {
      if (o.state !== 'active' || o.kind !== kind) continue;
      const d = dist(u, o);
      if (d < bestD && w.sees(u, o)) { best = o; bestD = d; }
    }
    b.sees = !!best;
    if (best) { b.target = best.id; b.known = { x: best.x, z: best.z }; b.sinceSeen = 0; }
    else {
      b.sinceSeen += STEP;
      // Nobody left standing: hold where it is instead of crowding a casualty.
      if (!w.units.some((o) => o.state === 'active' && w.hostile(u, o))) { b.known = null; return null; }
      // Being shot at gives the shooter away, even out of sight.
      if (u.sinceSuppressed < 0.1 && u.threat) b.known = { ...u.threat };
      // A search that finds nothing does not end the fight. After a while it senses roughly where to go.
      else if (!b.known && b.sinceSeen > a.senseSeconds && b.sinceSeen < Infinity) {
        const near = w.units.filter((o) => o.state === 'active' && w.hostile(u, o)).sort((x, y) => Number(y.kind === 'marine') - Number(x.kind === 'marine') || dist(x, u) - dist(y, u))[0];
        if (near) b.known = { x: near.x, z: near.z };
      }
    }
    return best;
  }

  private stand(w: World, u: Unit): void { w.move(u, 0, 0, w.tuning.units.wader.acceleration); }

  private ready(w: World, u: Unit, b: WaderBrain, target: Unit | null): void {
    const a = w.tuning.units.wader.ai;
    this.stand(w, u);
    if (b.forced || !b.known) return;
    if (b.time < Math.max(b.hold, a.reactSeconds)) return;
    // Lost sight a moment ago: stay behind cover and watch the spot.
    if (!target && b.sinceSeen < a.forgetSeconds) return;
    // Too many are shooting already, at the player or in all.
    const firing = w.units.filter((o) => o !== u && o.state === 'active' && o.brain?.state === 'fire');
    const crowded = target !== null && (firing.length >= this.maxShooters + a.extraShooters || (target === w.player && firing.filter((o) => o.brain!.target === target.id).length >= this.maxShooters));
    if (crowded) { if (!this.pickMove(w, u, b)) this.enter(b, 'ready', a.holdSeconds / this.tempo); return; }
    const safe = target && w.shieldedAt(u, u.radius, target.x, target.z) < Infinity;
    // Keep its head down while rounds are still landing on the cover.
    if (safe && u.suppression >= a.duckAt) return;
    const d = dist(u, b.known), role = this.teams.role(b);
    // Its half of the team is on the move: closer cover, or round the side of a squad that has dug in.
    if (role === 'move') {
      if (target && this.camped > a.squadStillSeconds && this.flank(w, u, b, target)) return;
      if (d > a.preferred && this.pickMove(w, u, b)) return;
    }
    // Its half gives covering fire from where it is.
    if (role === 'fire' && target && d <= a.farthest) return this.startFire(w, b);
    if (target && d <= a.farthest && (safe || b.bursts === 0 && b.cover === null && d <= a.nearest)) return this.startFire(w, b);
    if (this.pickMove(w, u, b)) return;
    if (target && d <= w.tuning.units.wader.gun.range) this.startFire(w, b);
  }

  private startFire(w: World, b: WaderBrain): void {
    const a = w.tuning.units.wader.ai;
    this.enter(b, 'fire');
    b.boltsLeft = Math.floor(w.rng.range(a.burstMin, a.burstMax + 1));
  }

  private fire(w: World, u: Unit, b: WaderBrain, target: Unit | null): void {
    const a = w.tuning.units.wader.ai;
    this.stand(w, u);
    if (b.forced) { this.shoot(w, u, b, target, w.tuning.units.wader.gun.interval); return; }
    // Past the halfway point of the glow it is committed and takes the shot.
    const g = w.tuning.units.wader.gun, committed = b.cycle > g.interval - g.warning * (1 - a.commitAt);
    const covered = target && w.shieldedAt(u, u.radius, target.x, target.z) < Infinity;
    // It gives up the shot and ducks when the cover it has is worth ducking behind.
    if (covered && !committed && u.suppression >= a.duckAt) return this.enter(b, 'ready', a.duckSeconds / this.tempo);
    if (!target && b.sinceSeen > a.reactSeconds) return this.enter(b, 'ready', a.reactSeconds);
    this.shoot(w, u, b, target, w.tuning.units.wader.gun.interval);
    if (b.boltsLeft > 0) return;
    b.bursts++;
    // Shooting at cover gets nowhere, so after a while it walks round it.
    b.blocked = target && w.ducked(target) && w.shieldedAt(target, target.radius, u.x, u.z) < Infinity ? b.blocked + 1 : 0;
    if (target && b.blocked >= a.flankAfter && this.camped > a.squadStillSeconds && this.flank(w, u, b, target)) return;
    const covering = this.teams.role(b) === 'fire';
    const far = b.known && dist(u, b.known) > a.preferred;
    if (!covering && (!covered || (far && b.bursts % 2 === 0)) && this.pickMove(w, u, b)) return;
    this.enter(b, 'ready', (a.holdSeconds * w.rng.range(0.7, 1.3)) / this.tempo);
  }

  /** The shot cycle: a pause, then the muzzle swells for the full warning time, then the bolt. */
  private shoot(w: World, u: Unit, b: WaderBrain, target: Unit | null, interval: number): void {
    const g = w.tuning.units.wader.gun, before = b.cycle, warnAt = interval - g.warning;
    const at = target ?? b.known, off = at ? Math.abs(wrap(yawOf(at.x - u.x, at.z - u.z) - u.yaw)) : Infinity;
    // It will not start a shot it cannot point. Once the glow has begun, it goes through with it.
    if (before <= warnAt && (this.holdFire || !target || off > rad(g.fireArcDeg))) { b.cycle = Math.min(b.cycle + STEP, warnAt); return; }
    // Smoke has rolled in since. It will not shoot into what it cannot see.
    if (!target && b.known && w.smoked(u, b.known)) { b.cycle = 0; return; }
    b.cycle += STEP;
    if (before <= warnAt && b.cycle > warnAt) w.emit({ type: 'charge', unit: u.id });
    if (b.cycle < interval) return;
    b.cycle = 0;
    b.boltsLeft--;
    let yaw = u.yaw;
    if (at && off <= rad(g.fireArcDeg)) {
      const lead = (dist(u, at) / g.speed) * w.rng.range(0, g.maxLead);
      yaw = yawOf(at.x + (target?.vx ?? 0) * lead - u.x, at.z + (target?.vz ?? 0) * lead - u.z);
    }
    w.fireBolt(u, yaw);
  }

  /* ---------- moving ---------- */

  /** Chooses the next spot: good cover facing the threat, or closer ground when it has lost sight. */
  private pickMove(w: World, u: Unit, b: WaderBrain): boolean {
    const a = w.tuning.units.wader.ai, k = b.known;
    if (!k) return false;
    const taken = w.units.filter((o) => o !== u && o.state === 'active' && o.brain?.cover).map((o) => o.brain!.cover!);
    const now = dist(u, k);
    let best: Vec2 | null = null, bestScore = -Infinity;
    // Once it has lost a marine for good, cover facing an empty street is no use. It goes to look.
    const lost = !b.sees && b.sinceSeen > a.forgetSeconds;
    if (!lost) for (const c of this.nav.covers) {
      const d = dist(c, k), walk = dist(c, u);
      if (walk > a.maxMove || d < a.nearest * 0.7 || d > Math.max(a.farthest, now) || taken.some((o) => dist(o, c) < 1.3)) continue;
      if (!w.clear(c, k) || w.shieldedAt(c, u.radius, k.x, k.z) === Infinity) continue;
      const score = -Math.abs(d - a.preferred) - walk * 0.55 - (walk < 1 ? 3 : 0) + w.rng.range(0, 1.5);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (best && dist(best, u) < 0.6) { b.cover = best; return false; }
    if (!best) {
      // No cover worth having. Close the distance, or go and look where the marine was last seen.
      if (b.sees && now <= a.nearest) return false;
      b.cover = null;
      best = k;
    } else b.cover = best;
    const path = this.nav.path(u, best);
    if (!path.length) return false;
    this.enter(b, 'advance');
    b.path = path;
    b.goal = best;
    b.stuck = 0;
    return true;
  }

  /** Heads for the nearest spot that can see past the cover its target is behind. */
  private flank(w: World, u: Unit, b: WaderBrain, target: Unit): boolean {
    const a = w.tuning.units.wader.ai;
    let best: Vec2 | null = null, near = Infinity;
    for (const r of [a.flankNear, (a.flankNear + a.flankFar) / 2, a.flankFar]) for (let i = 0; i < 16; i++) {
      const c = { x: target.x + Math.sin((i / 16) * Math.PI * 2) * r, z: target.z + Math.cos((i / 16) * Math.PI * 2) * r }, walk = dist(c, u) + w.rng.range(0, 2);
      if (walk >= near || dist(c, u) < 1.5 || !this.nav.open(c) || !w.exposedFrom(target, c)) continue;
      near = walk; best = c;
    }
    const path = best ? this.nav.path(u, best) : [];
    if (!path.length) return false;
    this.enter(b, 'advance');
    b.path = path; b.goal = best; b.cover = best; b.blocked = b.stuck = 0;
    return true;
  }

  private advance(w: World, u: Unit, b: WaderBrain, target: Unit | null): void {
    const t = w.tuning.units.wader, a = t.ai;
    // The half that was covering it is pinned. It stops where it is and takes over the shooting.
    if (!b.forced && target && this.teams.uncovered(b)) { b.cover = null; this.enter(b, 'ready', 0); return; }
    if (b.forced && !b.path.length && b.known) { b.path = this.nav.path(u, b.known); b.goal = b.known; }
    // Without cover to reach, stop as soon as there is something to shoot at.
    if (!b.forced && !b.cover && target && dist(u, target) <= a.nearest) { this.enter(b, 'ready'); return; }
    let next = b.path[0];
    while (next && dist(u, next) < (b.path.length > 1 ? 0.35 : 0.12)) { b.path.shift(); next = b.path[0]; }
    if (!next) {
      this.stand(w, u);
      if (!b.forced) { if (!target && b.known && dist(u, b.known) < 1.5) b.known = null; this.enter(b, 'ready', a.reactSeconds); }
      return;
    }
    let left = dist(u, next);
    for (let i = 1; i < b.path.length; i++) left += dist(b.path[i - 1]!, b.path[i]!);
    const d = dist(u, next), speed = Math.min(left > a.rushOver || u.sinceSuppressed < 1 ? t.rushSpeed : t.walkSpeed, Math.max(0.8, left * 5));
    w.move(u, ((next.x - u.x) / d) * speed, ((next.z - u.z) / d) * speed, t.acceleration);
    if (!b.sees) u.yaw = turnToward(u.yaw, yawOf(next.x - u.x, next.z - u.z), rad(t.turnDegPerSecond) * STEP);
    b.stuck = Math.hypot(u.vx, u.vz) < 0.3 ? b.stuck + STEP : 0;
    if (b.stuck > a.repathSeconds) { b.stuck = 0; b.cover = null; this.enter(b, 'ready'); }
  }
}
