import { STEP } from '../core/loop';
import { dist, lerpAngle, rad, turnToward, wrap, yawOf, type Vec2 } from '../core/math';
import { armorZone, incomingAngleDeg } from '../sim/armor';
import type { Frag, MateBrain, MateRole, SquadOrders, Stocking, Unit } from '../sim/types';
import type { World } from '../sim/world';
import { perform } from './abilities';
import { breachPost, breachWork } from './breach';
import { Nav } from './nav';

const freshMate = (): MateBrain => ({
  path: [], goal: null, cover: null, target: null, patient: null, flashWait: 0, flanking: null, dugIn: 0, burst: 0, pause: 0, think: 0, seen: 0, stuck: 0, order: -1, arrived: true, crate: null, crateWait: 0,
});

/** Another fire team, with a mind of its own. */
export interface OtherTeam {
  orders: SquadOrders;
  /** Which way it keeps watch while nothing is happening. */
  watch: number;
  /** A post for each, to be held whatever comes. Without them the team picks its own cover around where it holds. */
  posts?: readonly (Vec2 & { yaw: number })[];
}

/** Runs the player's squadmates: where to stand, what to shoot, and who needs help. */
export class SquadAI {
  readonly nav: Nav;
  frozen = false;
  private heading: number | null = null;
  private sinceBark = Infinity;
  /** How long each one has been left far behind. */
  private readonly behind = new Map<number, number>();

  /** Another fire team runs on the same mind, with orders of its own. */
  constructor(world: World, half?: Vec2, private readonly other: (OtherTeam & { nav: Nav }) | null = null) {
    const u = world.tuning.units;
    this.nav = other?.nav ?? new Nav([...world.boxes, ...world.keepClear], u.marine.radius, { minHeight: u.cover.minHeight, maxHeight: u.muzzleHeight }, half);
    if (!other) world.onGate.push((b, shut) => this.nav.gate(b, shut));
    world.minds.push((w) => this.think(w));
  }

  private orders(w: World): SquadOrders { return this.other?.orders ?? w.orders; }

  private think(w: World): void {
    const squad = this.other ? w.units.filter((u) => u.ally) : w.squad, p = w.player;
    this.sinceBark += STEP;
    if (p) {
      // The wedge points the way the player walks, and swings slowly so nobody runs circles.
      this.heading ??= p.yaw;
      if (Math.hypot(p.vx, p.vz) > 1) this.heading = lerpAngle(this.heading, yawOf(p.vx, p.vz), 1 - Math.exp(-2 * STEP));
    }
    squad.forEach((u, i) => {
      const stocking = u.stocking;
      u.stocking = null;
      if (u.state !== 'active' || u.riding) { u.mate = null; return; }
      const b = (u.mate ??= freshMate());
      if (this.frozen || u.frozen || u.waved) { w.move(u, 0, 0, w.tuning.squad.acceleration); return; }
      this.one(w, u, b, i, stocking);
    });
  }

  /** Left far behind while following: turns up again at the player's back, as if they had kept pace. */
  private catchUp(w: World, u: Unit, b: MateBrain): void {
    const t = w.tuning.squad, p = w.player, far = p !== null && this.orders(w).type === 'follow' && b.patient === null && b.crate === null && !w.breach && dist(u, p) > t.catchUpOver;
    const time = far ? (this.behind.get(u.id) ?? 0) + STEP : 0;
    this.behind.set(u.id, time);
    if (!p || time < t.catchUpAfter) return;
    const a = (this.heading ?? p.yaw) + Math.PI;
    for (const r of [15, 13, 11]) for (const turn of [0, 0.3, -0.3, 0.6, -0.6]) {
      const at = { x: p.x + Math.sin(a + turn) * r, z: p.z + Math.cos(a + turn) * r };
      if (!this.nav.open(at) || !this.nav.path(at, p).length || this.nearestFoe(w, at, 14) || w.units.some((o) => o !== u && dist(o, at) < 1)) continue;
      u.x = u.px = at.x; u.z = u.pz = at.z; u.vx = u.vz = 0;
      b.goal = b.cover = null; b.path = [];
      this.behind.set(u.id, 0);
      return;
    }
  }

  private bark(w: World, u: Unit, text: string): void {
    if (this.other || this.sinceBark < w.tuning.squad.barkGap) return;
    this.sinceBark = 0;
    w.emit({ type: 'bark', unit: u.id, text });
  }

  private one(w: World, u: Unit, b: MateBrain, index: number, stocking: Stocking | null): void {
    const t = w.tuning.squad;
    u.sighted = false;
    b.think -= STEP;
    b.flashWait = Math.max(0, b.flashWait - STEP);
    b.crateWait = Math.max(0, b.crateWait - STEP);
    if (u.stun > 0 || u.rising > 0) { w.move(u, 0, 0, t.acceleration); u.sprinting = u.aiming = u.crouched = false; b.target = null; b.seen = 0; return; }
    if (u.throwing) {
      // Feet planted, body turned to the throw.
      w.move(u, 0, 0, t.acceleration);
      u.sprinting = u.crouched = false;
      u.yaw = turnToward(u.yaw, u.throwing.yaw, rad(t.turnDegPerSecond) * STEP);
      return;
    }
    if (u.skill?.task) {
      b.goal = b.cover = null; b.path = []; b.target = null;
      if (perform(w, this.nav, u)) return;
    }
    if (!this.other && breachWork(w, this.nav, u)) { b.goal = b.cover = b.crate = null; b.path = []; b.target = null; b.seen = 0; return; }
    this.catchUp(w, u, b);
    const fresh = b.order !== this.orders(w).number, blast = this.blast(w, u);
    const thought = fresh || blast !== null || b.think <= 0;
    if (thought) {
      b.order = this.orders(w).number;
      b.think = t.thinkSeconds * w.rng.range(0.8, 1.2);
      this.choose(w, u, b, index, fresh, blast);
    }

    const patient = b.patient === null ? undefined : w.byId(b.patient);
    if (patient && !blast && dist(u, patient) <= t.reviveRange * 0.8) {
      // Work on them, whatever is flying past.
      w.kneelBy(u, patient);
      u.sprinting = u.aiming = false;
      u.crouched = true;
      w.tend(u, patient, u.role === 'corpsman' ? t.corpsmanSeconds : t.marineSeconds);
      return;
    }

    if (b.crate && !blast && b.patient === null && dist(u, b.crate) <= w.tuning.units.interactRange * 0.85) {
      if (w.stock(u, stocking)) { u.crouched = false; return; }
      // The pouches are full. Then a fresh magazine for the gun, one more from the crate, and back to where they were.
      if (w.topUp(u)) { w.startReload(u); w.move(u, 0, 0, t.acceleration); u.sprinting = false; return; }
      b.crate = null; b.goal = null; b.think = 0;
    }

    if (thought && u.pouch.flash > 0 && b.flashWait <= 0 && !u.pinned && this.flash(w, u, b)) return;
    const moving = this.walk(w, u, b, blast !== null);
    this.shoot(w, u, b);
    u.crouched = !moving && !(!this.other && w.breach) && (u.pinned || (w.besideCover(u) && (b.target !== null || u.sinceSuppressed < 3)));
  }

  /* ---------- where to stand ---------- */

  /** The spot of a live grenade this one has to get away from. */
  private blast(w: World, u: Unit): Frag | null {
    return w.frags.find((g) => g.kind !== 'smoke' && (g.kind !== 'flash' || w.clear(g.to, u)) && dist(g.to, u) < this.reach(w, g) + w.tuning.squad.fragMargin) ?? null;
  }

  private reach(w: World, g: Frag): number { return w.tuning.units[g.blast === 'shell' || g.blast === 'lance' ? g.blast : g.kind].radius; }

  /** Throws a flashbang at a knot of aliens, if no Marine is near enough to be caught by it. */
  private flash(w: World, u: Unit, b: MateBrain): boolean {
    const t = w.tuning.squad, awake = w.units.filter((o) => o.faction === 'alien' && o.state === 'active' && o.stun <= 0 && !o.brain?.asleep);
    const near = (at: Vec2) => awake.filter((o) => dist(o, at) <= t.flashSpread).length;
    const spots = awake.filter((o) => { const d = dist(o, u); return d >= t.flashNear && d <= t.flashFar && w.clear(u, o); }).sort((a, c) => near(c) - near(a));
    const at = spots.find((o) => near(o) >= t.flashCluster && !w.units.some((m) => m.faction !== 'alien' && m.state === 'active' && dist(m, o) < w.tuning.units.flash.radius + t.fragMargin));
    if (!at || !w.throwAt(u, 'flash', at)) return false;
    b.flashWait = t.flashCooldown;
    w.emit({ type: 'bark', unit: u.id, text: 'Flash out!' });
    return true;
  }

  private choose(w: World, u: Unit, b: MateBrain, index: number, fresh: boolean, live: Frag | null): void {
    const t = w.tuning.squad, p = w.player;
    if (live) {
      const blast = live.to, out = this.reach(w, live) + t.fragMargin, away = yawOf(u.x - blast.x, u.z - blast.z);
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const spot = { x: blast.x + Math.sin(away + turn) * (out + 0.5), z: blast.z + Math.cos(away + turn) * (out + 0.5) };
        if (this.nav.open(spot) && this.nav.straight(u, spot)) { this.go(u, b, spot, null); break; }
      }
      return;
    }
    // Only on the player's order. Left to themselves they would run into the same fire.
    const rescue = this.orders(w).revive, sent = rescue?.helper === u.id ? w.byId(rescue.patient) : undefined;
    b.patient = sent?.id ?? null;
    if (sent) { if (!b.goal || dist(b.goal, sent) > 0.5 || !b.path.length) this.go(u, b, sent, null); return; }
    const door = this.other ? null : breachPost(w, u);
    if (door) { b.cover = b.crate = null; if (!b.goal || dist(b.goal, door) > 0.2 || (!b.path.length && dist(u, door) > 0.5)) this.go(u, b, door, null); return; }
    if (!p || (!this.other && this.resupply(w, u, b, index))) return;
    const post = this.other?.posts?.[index];
    if (post) { if (!b.goal || (dist(b.goal, post) > 0.1)) this.go(u, b, post, post); return; }
    if (u.role === 'rifleman' && this.flank(w, u, b, p)) return;

    const holding = this.orders(w).type === 'hold' && this.orders(w).at, anchor = holding ? holding : this.slot(w, p, index);
    const reach = holding ? t.holdRadius : t.coverSearch, foe = this.nearestFoe(w, holding ? anchor : p, t.sight + 4);
    // Settled squadmates stay put until the order changes or the player has moved on.
    if (!fresh && b.goal) {
      const covered = !foe || (b.cover !== null && w.shieldedAt(b.goal, u.radius, foe.x, foe.z) < Infinity);
      const near = dist(b.goal, anchor) <= (b.cover ? reach : holding ? reach : t.leash);
      if (near && covered && !(foe && !b.path.length && this.inLane(w, p, b.goal))) return;
    }
    const spot = foe ? this.bestCover(w, u, p, anchor, reach, foe) : null;
    if (spot) { if (!b.goal || dist(spot, b.goal) > 0.3) this.go(u, b, spot, spot); return; }
    const open = holding ? this.around(anchor, index) : this.clearSpot(p, anchor);
    if (!b.goal || b.cover || dist(b.goal, open) > (holding ? 0.5 : t.leash)) this.go(u, b, open, null);
  }

  /** Sends one who is running low to a crate, or keeps them going there. True while that is what they are doing. */
  private resupply(w: World, u: Unit, b: MateBrain, index: number): boolean {
    const t = w.tuning.squad;
    if (!b.crate && b.crateWait <= 0 && w.runningLow(u)) {
      b.crateWait = t.crateRetry;
      // Nobody walks up to a crate with aliens round it unless told to.
      const safe = w.caches.filter((c) => dist(c, u) <= t.resupplyWithin && !w.units.some((o) => o.faction === 'alien' && o.state === 'active' && dist(o, c) < t.crateSafe));
      b.crate = safe.sort((a, c) => dist(a, u) - dist(c, u)).find((c) => this.beside(w, u, c, index)) ?? null;
      if (b.crate) { b.goal = null; this.bark(w, u, 'Low on ammo, resupplying'); }
      else this.share(w, u);
    }
    if (!b.crate) return false;
    if (b.goal && dist(b.goal, b.crate) <= w.tuning.units.interactRange) return true;
    const spot = this.beside(w, u, b.crate, index);
    if (!spot) { b.crate = null; b.crateWait = t.crateRetry; return false; }
    this.go(u, b, spot, null);
    return true;
  }

  /** A free place next to a crate that can be walked to. Each takes another side, so they do not stand in each other. */
  private beside(w: World, u: Unit, crate: Vec2, index: number): Vec2 | null {
    for (let k = 0; k < 10; k++) {
      const a = (((index * 2 + k) % 10) / 10) * Math.PI * 2, r = w.tuning.squad.crateStand, q = { x: crate.x + Math.sin(a) * r, z: crate.z + Math.cos(a) * r };
      if (this.nav.open(q) && !w.units.some((o) => o !== u && o.mate?.goal && o.mate.crate && dist(o.mate.goal, q) < 0.6) && this.nav.path(u, q).length) return q;
    }
    return null;
  }

  /** No crate to go to: whoever is near and has plenty hands over a magazine. */
  private share(w: World, u: Unit): void {
    const t = w.tuning.squad, gun = u.weapon!;
    if (w.supplies(u).ammo >= t.resupplyBelow) return;
    const giver = w.squad.filter((o) => o !== u && o.state === 'active' && o.weapon && dist(o, u) <= t.shareWithin && w.supplies(o).ammo >= t.shareAbove).sort((a, c) => w.supplies(c).ammo - w.supplies(a).ammo)[0];
    if (!giver) return;
    giver.weapon!.reserve = Math.max(0, giver.weapon!.reserve - w.tuning.weapons[giver.weapon!.id].magazine);
    gun.reserve += w.tuning.weapons[gun.id].magazine;
    this.bark(w, giver, 'Take one of mine');
  }

  /** The rifleman breaks a stalemate: when an alien stays dug in, they go round it. Only while following, so a hold order is kept. */
  private flank(w: World, u: Unit, b: MateBrain, p: Unit): boolean {
    const t = w.tuning.squad, foe = this.orders(w).type === 'follow' ? this.nearestFoe(w, p, t.flankRange) : null;
    const dug = foe !== null && foe.crouched && w.shieldedAt(foe, foe.radius, p.x, p.z) < Infinity;
    b.dugIn = dug ? b.dugIn + t.thinkSeconds : 0;
    // On the way, or in place with a clear shot.
    if (b.flanking !== null && foe?.id === b.flanking && b.goal && (b.path.length || w.exposedFrom(foe, u))) return true;
    b.flanking = null;
    if (!foe || b.dugIn < t.flankAfter) return false;
    let best: Vec2 | null = null, near = Infinity;
    for (const r of [t.flankNear, t.flankFar]) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, c = { x: foe.x + Math.sin(a) * r, z: foe.z + Math.cos(a) * r };
      if (armorZone(incomingAngleDeg(foe.yaw, -Math.sin(a), -Math.cos(a)), w.tuning.units.wader.armor) === 'front') continue;
      if (!this.nav.open(c) || !w.exposedFrom(foe, c)) continue;
      if (dist(c, u) < near) { near = dist(c, u); best = c; }
    }
    if (!best) return false;
    b.dugIn = 0;
    this.go(u, b, best, null);
    if (!b.path.length) return false;
    b.flanking = foe.id;
    this.bark(w, u, 'Going around');
    return true;
  }

  /** A place in the wedge behind the player. */
  private slot(w: World, p: Unit, index: number): Vec2 {
    const o = w.tuning.squad.wedge[index % w.tuning.squad.wedge.length]!, a = this.heading ?? p.yaw, s = Math.sin(a), c = Math.cos(a);
    return { x: p.x + o.x * c + o.z * s, z: p.z - o.x * s + o.z * c };
  }

  /** Pulls a wedge place that lands in a wall back toward the player. */
  private clearSpot(p: Vec2, at: Vec2): Vec2 {
    for (const k of [1, 0.75, 0.5, 0.3]) {
      const q = { x: p.x + (at.x - p.x) * k, z: p.z + (at.z - p.z) * k };
      if (this.nav.open(q) && this.nav.straight(p, q)) return q;
    }
    return { x: p.x, z: p.z };
  }

  private around(at: Vec2, index: number): Vec2 {
    for (let k = 0; k < 8; k++) {
      const a = ((index + k * 0.5) / 5) * Math.PI * 2, q = { x: at.x + Math.sin(a) * 1.6, z: at.z + Math.cos(a) * 1.6 };
      if (this.nav.open(q)) return q;
    }
    return at;
  }

  private nearestFoe(w: World, at: Vec2, within: number): Unit | null {
    let best: Unit | null = null, near = within;
    for (const o of w.units) if (o.state === 'active' && o.faction === 'alien' && !o.brain?.asleep && dist(o, at) < near) { near = dist(o, at); best = o; }
    return best;
  }

  /** Is this spot where the player is shooting? */
  private inLane(w: World, p: Unit, at: Vec2): boolean {
    if (this.other) return false;
    const dx = at.x - p.x, dz = at.z - p.z, s = Math.sin(p.yaw), c = Math.cos(p.yaw), along = dx * s + dz * c;
    return along > 0.3 && along < 12 && Math.abs(dx * c - dz * s) < w.tuning.squad.laneWidth;
  }

  private bestCover(w: World, u: Unit, p: Unit, anchor: Vec2, reach: number, foe: Unit): Vec2 | null {
    const taken = w.units.filter((o) => o !== u && o.mate?.cover).map((o) => o.mate!.cover!);
    taken.push(p);
    let best: Vec2 | null = null, bestScore = -Infinity;
    for (const c of this.nav.covers) {
      const off = dist(c, anchor);
      if (off > reach || taken.some((o) => dist(o, c) < 0.9)) continue;
      if (w.shieldedAt(c, u.radius, foe.x, foe.z) === Infinity || !w.clear(c, foe)) continue;
      const score = -off - dist(c, u) * 0.4 - (this.inLane(w, p, c) ? 5 : 0) - (dist(c, foe) < 5 ? 6 : 0);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  private go(u: Unit, b: MateBrain, to: Vec2, cover: Vec2 | null): void {
    b.goal = { x: to.x, z: to.z };
    b.cover = cover;
    b.path = this.nav.path(u, to);
    b.stuck = 0;
    b.arrived = false;
  }

  /** Follows the path. True while on the move. */
  private walk(w: World, u: Unit, b: MateBrain, flee: boolean): boolean {
    const t = w.tuning.squad;
    let next = b.path[0];
    while (next && dist(u, next) < (b.path.length > 1 ? 0.35 : 0.12)) { b.path.shift(); next = b.path[0]; }
    if (!next || (u.pinned && !flee && b.patient === null)) {
      w.move(u, 0, 0, t.acceleration);
      u.sprinting = false;
      if (!next && !b.arrived) { b.arrived = true; if (this.orders(w).type === 'hold' && b.patient === null) this.bark(w, u, 'Set'); }
      return false;
    }
    let left = dist(u, next);
    for (let i = 1; i < b.path.length; i++) left += dist(b.path[i - 1]!, b.path[i]!);
    // Run to catch up, to reach cover and to reach the wounded. Otherwise walk with the gun up.
    const run = flee || b.patient !== null || left > t.runOver, d = dist(u, next);
    const speed = Math.min(run ? t.runSpeed : t.walkSpeed, Math.max(0.8, left * 6));
    w.move(u, ((next.x - u.x) / d) * speed, ((next.z - u.z) / d) * speed, t.acceleration);
    u.sprinting = run && left > 1;
    if (u.sprinting) u.yaw = turnToward(u.yaw, yawOf(next.x - u.x, next.z - u.z), rad(t.turnDegPerSecond) * STEP);
    b.stuck = Math.hypot(u.vx, u.vz) < 0.3 ? b.stuck + STEP : 0;
    if (b.stuck > t.stuckSeconds) { b.stuck = 0; b.goal = b.cover = null; b.path = []; }
    return true;
  }

  /* ---------- shooting ---------- */

  private pickTarget(w: World, u: Unit): Unit | null {
    const t = w.tuning.squad, marked = this.orders(w).focus, focus = marked && w.byId(marked.target);
    if (focus && focus.state === 'active' && dist(focus, u) < t.sight * 1.3 && w.clear(u, focus)) return focus;
    let best: Unit | null = null, bestScore = Infinity;
    for (const o of w.units) {
      // They leave an alien that has noticed nothing to the player.
      if (o.state !== 'active' || !w.hostile(u, o) || o.brain?.asleep) continue;
      const d = dist(u, o);
      if (d > Math.min(t.sight, w.tuning.weapons[u.weapon!.id].range) || !w.clear(u, o)) continue;
      const zone = armorZone(incomingAngleDeg(o.yaw, (o.x - u.x) / d, (o.z - u.z) / d), w.tuning.units.wader.armor);
      const score = d + (o.crouched && w.shieldedAt(o, o.radius, u.x, u.z) < Infinity ? 8 : 0) - (zone === 'core' ? 8 : zone === 'flank' ? 4 : 0) - (o.id === u.mate?.target ? 3 : 0);
      if (score < bestScore) { bestScore = score; best = o; }
    }
    return best;
  }

  /** Another team watches its own ground: each sweeps a part of it, and turns to the nearest alien about. The player's aim means nothing to it. */
  private lookout(w: World, u: Unit): number {
    const t = w.tuning.squad, i = w.units.filter((o) => o.ally).indexOf(u), foe = this.nearestFoe(w, u, t.sight);
    if (foe) return yawOf(foe.x - u.x, foe.z - u.z);
    return (this.other!.posts?.[i]?.yaw ?? this.other!.watch) + ((i % 4) - 1.5) * t.watchSpread + Math.sin(w.time * t.watchPace + i * 2.1) * t.watchSweep;
  }

  private shoot(w: World, u: Unit, b: MateBrain): void {
    const t = w.tuning.squad, gun = t.roles[u.role === 'leader' ? 'rifleman' : u.role as MateRole], wpn = u.weapon;
    if (!wpn || !gun) return;
    u.aiming = !u.sprinting;
    b.pause = Math.max(0, b.pause - STEP);
    if (u.sprinting) { b.target = null; b.seen = 0; return; }
    const old = b.target, target = b.think > 0 && old !== null && w.byId(old)?.state === 'active' && w.clear(u, w.byId(old)!) && !this.orders(w).focus ? w.byId(old)! : this.pickTarget(w, u);
    b.target = target?.id ?? null;
    if (!target) {
      b.seen = 0;
      if (wpn.ammo < w.tuning.weapons[wpn.id].magazine * 0.5) w.startReload(u);
      const p = w.player, door = this.other ? null : w.breach?.door, look = door ? (w.breach!.phase === 'enter' ? yawOf(door.nx, door.nz) : yawOf(door.x - u.x, door.z - u.z)) : u.sinceSuppressed < 2 && u.threat ? yawOf(u.threat.x - u.x, u.threat.z - u.z) : this.other ? this.lookout(w, u) : p ? p.yaw : u.yaw;
      u.yaw = turnToward(u.yaw, look, rad(t.turnDegPerSecond) * 0.4 * STEP);
      return;
    }
    const still = Math.hypot(u.vx, u.vz) < 0.5;
    u.sighted = still;
    b.seen = target.id === old ? b.seen + STEP : 0;
    const want = yawOf(target.x - u.x, target.z - u.z);
    u.yaw = turnToward(u.yaw, want, rad(t.turnDegPerSecond) * STEP);
    if (b.seen < t.reactSeconds || b.pause > 0 || wpn.reload > 0 || Math.abs(wrap(want - u.yaw)) > rad(t.fireWithinDeg)) return;
    if (b.burst <= 0) b.burst = Math.max(1, Math.round(gun.burst * w.rng.range(0.7, 1.3)));
    if (!w.fire(u, still, u.yaw)) return;
    if (--b.burst <= 0) b.pause = gun.pause * w.rng.range(0.7, 1.3) * (this.orders(w).focus ? 0.5 : 1);
  }
}
