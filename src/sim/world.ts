import { approach, dist, lerp, rad, turnToward, yawOf, type Vec2 } from '../core/math';
import { Rng } from '../core/rng';
import { STEP } from '../core/loop';
import type { Tuning, WeaponId } from '../data';
import { armorZone, incomingAngleDeg, type ArmorZone } from './armor';
import { rayBox, rayCircle, rayWalls, resolveCircle, type Box } from './collision';
import type { Bolt, Frag, PlayerCommand, SimEvent, Unit, UnitKind, WeaponState } from './types';

export interface WorldOptions { boxes: Box[]; caches?: Vec2[]; tuning: Tuning; seed: number }

/** All game rules. No browser, no Three.js. */
export class World {
  readonly boxes: Box[];
  readonly caches: Vec2[];
  readonly tuning: Tuning;
  readonly rng: Rng;
  units: Unit[] = [];
  frags: Frag[] = [];
  bolts: Bolt[] = [];
  /** Decides what the aliens do each step. Left out, they stand still. */
  think: ((w: World) => void) | null = null;
  player: Unit | null = null;
  time = 0;
  cheats = { noDamage: false, unlimitedAmmo: false };
  /** What happened since the last `takeEvents`. Rendering and sound feed on this. */
  private events: SimEvent[] = [];
  private nextId = 1;

  constructor(o: WorldOptions) {
    this.boxes = o.boxes;
    this.caches = o.caches ?? [];
    this.tuning = o.tuning;
    this.rng = new Rng(o.seed);
  }

  takeEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  emit(e: SimEvent): void { this.events.push(e); }

  byId(id: number): Unit | undefined { return this.units.find((u) => u.id === id); }

  /* ---------- setup ---------- */

  spawn(kind: UnitKind, x: number, z: number, yaw: number, weapon?: WeaponId): Unit {
    const s = this.tuning.units[kind];
    const p = { x, z };
    resolveCircle(p, s.radius, this.boxes);
    const u: Unit = {
      id: this.nextId++, kind, faction: kind === 'marine' ? 'marine' : 'alien',
      x: p.x, z: p.z, yaw, px: p.x, pz: p.z, pyaw: yaw, vx: 0, vz: 0,
      radius: s.radius, health: s.health, maxHealth: s.health,
      state: 'active', stateTime: 0, sinceDamage: Infinity,
      frozen: false, aiming: false, sprinting: false, travel: 0,
      weapon: weapon ? this.freshWeapon(weapon) : null,
      frags: kind === 'marine' ? this.tuning.units.frag.count : 0,
      suppression: 0, sinceSuppressed: Infinity, pinned: false, threat: null, crouched: false, brain: null, throwing: null,
    };
    this.units.push(u);
    return u;
  }

  spawnPlayer(x: number, z: number, yaw: number, weapon: WeaponId): Unit {
    this.player = this.spawn('marine', x, z, yaw, weapon);
    this.player.aiming = true;
    return this.player;
  }

  freshWeapon(id: WeaponId): WeaponState {
    const w = this.tuning.weapons[id];
    return { id, ammo: w.magazine, reserve: w.magazine * w.spareMagazines, cooldown: 0, reload: 0, bloomDeg: 0, shots: 0, sinceShot: Infinity };
  }

  remove(u: Unit): void {
    this.units = this.units.filter((o) => o !== u);
    if (this.player === u) this.player = null;
  }

  /* ---------- one step ---------- */

  step(cmd: PlayerCommand): void {
    this.time += STEP;
    for (const u of this.units) {
      u.px = u.x; u.pz = u.z; u.pyaw = u.yaw;
      u.stateTime += STEP; u.sinceDamage += STEP;
      if (u.weapon) this.tickWeapon(u.weapon, u);
      if (u.throwing) this.tickThrow(u);
      this.calm(u);
    }
    if (this.player) this.stepPlayer(this.player, cmd);
    this.think?.(this);
    this.separate();
    this.stepBolts();
    this.stepFrags();
    const keep = this.tuning.units.wader.removeBodyAfter;
    if (this.units.some((u) => u.state === 'dead' && u.stateTime > keep)) {
      this.units = this.units.filter((u) => u.state !== 'dead' || u.stateTime <= keep);
    }
  }

  private stepPlayer(p: Unit, c: PlayerCommand): void {
    const t = this.tuning.units.marine;
    if (p.state !== 'active') { p.vx = p.vz = 0; p.sprinting = false; return; }

    const len = Math.hypot(c.moveX, c.moveZ), k = len > 1 ? 1 / len : 1;
    const mx = c.moveX * k, mz = c.moveZ * k, moving = len > 0.01;
    // Firing always beats sprinting, so the trigger never feels dead.
    p.sprinting = c.sprint && moving && !c.fire && !c.focus && !c.crouch && !p.throwing;
    const speed = p.sprinting ? t.sprintSpeed : c.focus ? t.focusSpeed : c.crouch ? t.crouchSpeed : t.walkSpeed;
    this.move(p, mx * speed, mz * speed, t.acceleration);

    // The body stays turned to the throw until the grenade has left the hand.
    const at = p.throwing && !p.throwing.released ? p.throwing.aim : c.aim;
    const ax = at.x - p.x, az = at.z - p.z;
    const want = p.sprinting ? yawOf(mx, mz) : Math.hypot(ax, az) > 0.2 ? yawOf(ax, az) : p.yaw;
    p.yaw = turnToward(p.yaw, want, rad(t.turnDegPerSecond) * STEP);
    p.aiming = !p.sprinting;

    if (c.reload) this.startReload(p);
    if (c.frag) this.throwFrag(p, c.aim);
    if (c.interact) this.resupply(p);
    if (c.fire) this.fire(p, c.focus, Math.hypot(ax, az) > 0.2 ? want : p.yaw);

    // The player chooses to crouch. Shooting still means standing up, as it does for everyone else.
    p.crouched = c.crouch && !p.sprinting && !p.throwing && (p.weapon?.sinceShot ?? 9) > this.tuning.units.cover.standAfterShot;

    if (p.sinceDamage > t.regenDelay && p.health < t.regenTo) p.health = approach(p.health, t.regenTo, t.regenPerSecond * STEP);
  }

  /** Pushes a unit toward a velocity and slides it along whatever it touches. */
  move(u: Unit, vx: number, vz: number, acceleration: number): void {
    const dvx = vx - u.vx, dvz = vz - u.vz, dv = Math.hypot(dvx, dvz), most = acceleration * STEP, q = dv > most ? most / dv : 1;
    u.vx += dvx * q; u.vz += dvz * q;
    u.x += u.vx * STEP; u.z += u.vz * STEP;
    resolveCircle(u, u.radius, this.boxes);
    // What the walls allowed, so the legs stop when the unit does.
    u.vx = (u.x - u.px) / STEP; u.vz = (u.z - u.pz) / STEP;
    u.travel += Math.hypot(u.vx, u.vz) * STEP;
  }

  /* ---------- cover and suppression ---------- */

  private isLow(b: Box): boolean { return b.h >= this.tuning.units.cover.minHeight && b.h <= this.tuning.units.muzzleHeight; }

  besideCover(u: Unit): boolean {
    const reach = u.radius + this.tuning.units.cover.crouchWithin;
    return this.boxes.some((b) => this.isLow(b) && Math.hypot(Math.max(0, Math.abs(u.x - b.x) - b.w / 2), Math.max(0, Math.abs(u.z - b.z) - b.d / 2)) <= reach);
  }

  /** Distance from the shot's origin to the low cover that would save a crouched unit, or Infinity. */
  shieldedAt(at: Vec2, radius: number, ox: number, oz: number): number {
    const d = Math.hypot(at.x - ox, at.z - oz);
    if (d < 0.01) return Infinity;
    const dx = (at.x - ox) / d, dz = (at.z - oz) / d, near = radius + this.tuning.units.cover.shieldWithin;
    let best = Infinity;
    for (const b of this.boxes) {
      if (!this.isLow(b)) continue;
      // Only cover the unit is tucked against helps. Cover beside the shooter is shot over.
      if (Math.hypot(Math.max(0, Math.abs(at.x - b.x) - b.w / 2), Math.max(0, Math.abs(at.z - b.z) - b.d / 2)) > near) continue;
      const t = rayBox(ox, oz, dx, dz, b);
      if (t < d) best = Math.min(best, t);
    }
    return best;
  }

  /** True when nothing tall stands between two points. */
  clear(a: Vec2, b: Vec2): boolean {
    const d = dist(a, b);
    return d < 0.01 || rayWalls(a.x, a.z, (b.x - a.x) / d, (b.z - a.z) / d, this.boxes, this.tuning.units.muzzleHeight, d) >= d;
  }

  suppress(u: Unit, amount: number, from?: Vec2): void {
    if (u.state !== 'active') return;
    const s = this.tuning.units.suppression;
    u.suppression = Math.min(s.max, u.suppression + amount);
    u.sinceSuppressed = 0;
    if (from) u.threat = { x: from.x, z: from.z };
    if (u !== this.player && !u.pinned && u.suppression >= s.pinAt) { u.pinned = true; this.events.push({ type: 'pinned', unit: u.id }); }
  }

  private calm(u: Unit): void {
    const s = this.tuning.units.suppression;
    u.sinceSuppressed += STEP;
    if (u.sinceSuppressed > s.holdSeconds) u.suppression = Math.max(0, u.suppression - s.drainPerSecond * STEP);
    if (u.pinned && (u.suppression < s.recoverBelow || u.state !== 'active')) u.pinned = false;
  }

  /** How close a stretch of a shot came to a unit's body. */
  private missDistance(u: Unit, ox: number, oz: number, dx: number, dz: number, length: number): number {
    const along = Math.min(length, Math.max(0, (u.x - ox) * dx + (u.z - oz) * dz));
    return Math.hypot(u.x - ox - dx * along, u.z - oz - dz * along) - u.radius;
  }

  /** Units do not stand inside each other. Frozen ones do not budge. */
  private separate(): void {
    for (let i = 0; i < this.units.length; i++) {
      const a = this.units[i]!;
      if (a.state !== 'active') continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j]!;
        if (b.state !== 'active') continue;
        const min = a.radius + b.radius, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, push = min - d;
        const share = a.frozen === b.frozen ? 0.5 : a.frozen ? 0 : 1;
        a.x -= nx * push * share; a.z -= nz * push * share;
        b.x += nx * push * (1 - share); b.z += nz * push * (1 - share);
        resolveCircle(a, a.radius, this.boxes);
        resolveCircle(b, b.radius, this.boxes);
      }
    }
  }

  /* ---------- weapons ---------- */

  private tickWeapon(w: WeaponState, u: Unit): void {
    const s = this.tuning.weapons[w.id];
    w.cooldown = Math.max(w.cooldown - STEP, -STEP);
    w.sinceShot += STEP;
    w.bloomDeg = Math.max(0, w.bloomDeg - s.bloomRecoverDeg * STEP);
    if (w.reload > 0 && !u.throwing && u.state === 'active') {
      w.reload = Math.max(0, w.reload - STEP);
      if (w.reload === 0) {
        const n = Math.min(s.magazine - w.ammo, w.reserve);
        w.ammo += n; w.reserve -= n;
      }
    }
  }

  startReload(u: Unit): boolean {
    const w = u.weapon;
    if (!w || w.reload > 0 || w.reserve <= 0 || w.ammo >= this.tuning.weapons[w.id].magazine) return false;
    w.reload = this.tuning.weapons[w.id].reloadSeconds;
    this.events.push({ type: 'reload', unit: u.id });
    return true;
  }

  /** Current half-angle of the shot cone in degrees. */
  spreadDeg(u: Unit, focus: boolean): number {
    if (!u.weapon) return 0;
    const s = this.tuning.weapons[u.weapon.id];
    const t = this.tuning.units.suppression, rattled = u.pinned ? t.pinnedSpread : 1 + (t.playerSpread - 1) * (u.suppression / t.max);
    return ((focus ? s.focusSpreadDeg : s.spreadDeg) + u.weapon.bloomDeg * (focus ? 0.5 : 1)) * rattled;
  }

  /** Fires once if the weapon is ready. Aims from the body so close targets are never missed by the gun's offset. */
  fire(u: Unit, focus: boolean, yaw = u.yaw): boolean {
    const w = u.weapon;
    if (!w || u.throwing || w.reload > 0 || w.cooldown > 1e-9) return false;
    const s = this.tuning.weapons[w.id];
    if (w.ammo <= 0) {
      if (!this.startReload(u) && w.sinceShot > 0.4) { w.sinceShot = 0.2; this.events.push({ type: 'empty', unit: u.id }); }
      return false;
    }
    const spread = rad(this.spreadDeg(u, focus));
    // Carry the remainder so the average rate is exact at 60 steps per second.
    w.cooldown += 1 / s.roundsPerSecond;
    if (!this.cheats.unlimitedAmmo) w.ammo--;
    w.shots++; w.sinceShot = 0;
    w.bloomDeg = Math.min(s.maxBloomDeg, w.bloomDeg + s.bloomDeg);
    this.events.push({ type: 'shot', unit: u.id, weapon: w.id });
    // A shotgun blast counts as one shot, however many pellets pass by.
    const shaken = new Set<Unit>();
    for (let i = 0; i < s.pellets; i++) {
      const off = (this.rng.next() + this.rng.next() - 1) * spread;
      this.bullet(u, yaw + off, s.damage, s.range, shaken);
    }
    for (const o of shaken) this.suppress(o, s.suppression, u);
    return true;
  }

  /** What a perfectly straight shot would reach. */
  trace(from: Unit, yaw: number, range: number): { distance: number; target: Unit | null; stopped: boolean } {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const wall = rayWalls(from.x, from.z, dx, dz, this.boxes, this.tuning.units.muzzleHeight, range);
    let distance = wall, target: Unit | null = null, stopped = wall < range;
    for (const u of this.units) {
      // Bullets pass friendlies and civilians. That is a rule, not a miss.
      if (u.state !== 'active' || !this.hostile(from, u)) continue;
      const d = rayCircle(from.x, from.z, dx, dz, u, u.radius);
      if (d >= distance) continue;
      const saved = u.crouched ? this.shieldedAt(u, u.radius, from.x, from.z) : Infinity;
      if (saved < d) { distance = saved; target = null; stopped = true; } else { distance = d; target = u; }
    }
    return { distance, target, stopped };
  }

  private bullet(from: Unit, yaw: number, damage: number, range: number, shaken: Set<Unit>): void {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const { distance: best, target, stopped } = this.trace(from, yaw, range);
    const near = this.tuning.units.suppression.nearMiss;
    for (const u of this.units) if (u.state === 'active' && this.hostile(from, u) && this.missDistance(u, from.x, from.z, dx, dz, best) <= near) shaken.add(u);
    this.events.push({ type: 'tracer', unit: from.id, yaw, distance: best });
    const x = from.x + dx * best, z = from.z + dz * best;
    if (target) this.hitByBullet(target, damage, dx, dz, x, z);
    else if (stopped) this.events.push({ type: 'wall', x, z, dirX: dx, dirZ: dz });
  }

  /** An alien shot: slow, visible, and worth stepping out of the way of. */
  fireBolt(u: Unit, yaw: number): void {
    const g = this.tuning.units.wader.gun, spread = rad(g.spreadDeg * (u.pinned ? this.tuning.units.suppression.pinnedSpread : 1));
    const a = yaw + (this.rng.next() + this.rng.next() - 1) * spread, dx = Math.sin(a), dz = Math.cos(a);
    this.bolts.push({ ownerId: u.id, x: u.x, z: u.z, px: u.x, pz: u.z, dx, dz, travelled: 0, missed: [] });
    this.events.push({ type: 'bolt', unit: u.id });
  }

  private stepBolts(): void {
    if (!this.bolts.length) return;
    const g = this.tuning.units.wader.gun, t = this.tuning.units, reach = g.speed * STEP;
    this.bolts = this.bolts.filter((b) => {
      b.px = b.x; b.pz = b.z;
      let best = rayWalls(b.x, b.z, b.dx, b.dz, this.boxes, t.muzzleHeight, reach), stopped = best < reach, target: Unit | null = null;
      for (const u of this.units) {
        if (u.state !== 'active' || u.faction === 'alien') continue;
        const d = rayCircle(b.x, b.z, b.dx, b.dz, u, u.radius + g.boltRadius);
        if (d < best) {
          stopped = true; best = d;
          const from = { x: b.x - b.dx * b.travelled, z: b.z - b.dz * b.travelled };
          target = u.crouched && this.shieldedAt(u, u.radius, from.x, from.z) < Infinity ? null : u;
        }
        if (!b.missed.includes(u.id) && this.missDistance(u, b.x, b.z, b.dx, b.dz, best) <= t.suppression.nearMiss) { b.missed.push(u.id); this.suppress(u, g.suppression); }
      }
      b.x += b.dx * best; b.z += b.dz * best; b.travelled += best;
      if (stopped) {
        this.events.push({ type: 'boltHit', x: b.x, z: b.z, dirX: b.dx, dirZ: b.dz, unit: target?.id ?? null });
        if (target) this.hurt(target, g.damage);
        return false;
      }
      return b.travelled < g.range * 1.6;
    });
  }

  hostile(a: Unit, b: Unit): boolean { return (a.faction === 'alien') !== (b.faction === 'alien'); }

  /** Applies one bullet, with armor by direction. Returns the zone it struck. */
  hitByBullet(u: Unit, damage: number, dirX: number, dirZ: number, x = u.x, z = u.z): ArmorZone {
    let zone: ArmorZone = 'flank', amount = damage;
    if (u.kind === 'wader') {
      const armor = this.tuning.units.wader.armor;
      zone = armorZone(incomingAngleDeg(u.yaw, dirX, dirZ), armor);
      amount *= armor[zone];
    }
    this.events.push({ type: 'hit', unit: u.id, zone, damage: amount, x, z, dirX, dirZ });
    this.hurt(u, amount);
    return zone;
  }

  hurt(u: Unit, amount: number): void {
    if (u.state !== 'active' || (u === this.player && this.cheats.noDamage)) return;
    u.health -= amount;
    u.sinceDamage = 0;
    this.events.push({ type: 'damage', unit: u.id, amount });
    // Sums like 0.1 + 0.2 must not leave a unit standing on a sliver of nothing.
    if (u.health > 1e-6) return;
    u.health = 0;
    u.state = u.faction === 'marine' ? 'down' : 'dead';
    u.stateTime = 0;
    u.vx = u.vz = 0;
    u.crouched = u.pinned = false;
    u.suppression = 0;
    if (u.weapon) u.weapon.reload = 0;
    u.throwing = null;
    this.events.push({ type: u.state === 'down' ? 'down' : 'death', unit: u.id });
  }

  heal(u: Unit): void {
    u.health = u.maxHealth;
    if (u.state === 'active') return;
    u.state = 'active'; u.stateTime = 0;
  }

  /* ---------- frags and supplies ---------- */

  /** Starts a throw. The grenade leaves the hand after the wind-up, and is not spent until it does. */
  throwFrag(u: Unit, aim: Vec2): boolean {
    if (u.frags <= 0 || u.throwing || u.state !== 'active') return false;
    u.throwing = { time: 0, aim: { x: aim.x, z: aim.z }, released: false };
    this.events.push({ type: 'pin', unit: u.id });
    return true;
  }

  private tickThrow(u: Unit): void {
    const t = u.throwing!, f = this.tuning.units.frag;
    t.time += STEP;
    if (!t.released && t.time >= f.windUp) { t.released = true; this.releaseFrag(u, t.aim); }
    if (t.time >= f.windUp + f.followThrough) u.throwing = null;
  }

  /** Where a frag thrown at a point would come to rest. */
  fragTarget(u: Unit, aim: Vec2): { to: Vec2; floor: number; reach: number; sx: number; sz: number } {
    const f = this.tuning.units.frag;
    const dx = aim.x - u.x, dz = aim.z - u.z, want = Math.min(Math.hypot(dx, dz), f.maxThrow);
    const yaw = want > 0.01 ? yawOf(dx, dz) : u.yaw, sx = Math.sin(yaw), sz = Math.cos(yaw);
    // It clears low cover but stops short of walls.
    const reach = Math.max(0, Math.min(want, rayWalls(u.x, u.z, sx, sz, this.boxes, f.arcHeight, Infinity) - 0.2));
    const to = { x: u.x + sx * reach, z: u.z + sz * reach };
    return { to, floor: this.floorAt(to), reach, sx, sz };
  }

  private releaseFrag(u: Unit, aim: Vec2): void {
    const f = this.tuning.units.frag, { to, floor, reach, sx, sz } = this.fragTarget(u, aim);
    if (!this.cheats.unlimitedAmmo) u.frags--;
    // It touches down a little early and rolls the rest, unless something is in the way.
    let roll = Math.min(reach * f.rollShare, f.maxRoll);
    if (floor > 0 || rayWalls(to.x, to.z, -sx, -sz, this.boxes, 0.15, roll) < roll) roll = 0;
    this.frags.push({
      ownerId: u.id, from: { x: u.x, z: u.z }, land: { x: to.x - sx * roll, z: to.z - sz * roll }, to, floor,
      x: u.x, y: f.releaseHeight, z: u.z, px: u.x, py: f.releaseHeight, pz: u.z, age: 0, flight: Math.max(f.minFlight, reach / f.speed),
    });
    this.events.push({ type: 'throw', unit: u.id });
  }

  /** Top of the cover at a point, or 0 for open ground. */
  private floorAt(p: Vec2): number {
    let top = 0;
    for (const b of this.boxes) if (Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.z - b.z) <= b.d / 2) top = Math.max(top, b.h);
    return top;
  }

  private stepFrags(): void {
    const f = this.tuning.units.frag, rest = 0.1;
    for (const g of this.frags) {
      g.px = g.x; g.py = g.y; g.pz = g.z;
      const before = g.age;
      g.age += STEP;
      if (g.age < g.flight) {
        const k = g.age / g.flight;
        g.x = lerp(g.from.x, g.land.x, k); g.z = lerp(g.from.z, g.land.z, k);
        g.y = lerp(f.releaseHeight, g.floor + rest, k) + f.arcHeight * 4 * k * (1 - k);
      } else {
        const k = Math.min(1, (g.age - g.flight) / f.fuse), slide = 1 - (1 - k) ** 2;
        g.x = lerp(g.land.x, g.to.x, slide); g.z = lerp(g.land.z, g.to.z, slide);
        // Two hops, the second a third as high, then it lies still.
        const hop = (from: number, to: number, high: number) => { const q = (k - from) / (to - from); return q > 0 && q < 1 ? high * 4 * q * (1 - q) : 0; };
        g.y = g.floor + rest + hop(0, 0.42, f.bounceHeight) + hop(0.42, 0.68, f.bounceHeight / 3);
        for (const at of [0, 0.42, 0.68]) if (before < g.flight + at * f.fuse && g.age >= g.flight + at * f.fuse) this.events.push({ type: 'bounce', x: g.x, y: g.floor, z: g.z, force: 1 - at });
      }
      if (g.age >= g.flight + f.fuse) this.explode(g.to.x, g.to.z);
    }
    this.frags = this.frags.filter((g) => g.age < g.flight + f.fuse);
  }

  /** Explosions ignore armor and hurt everyone, friendlies included. Tall walls stop them. */
  explode(x: number, z: number): void {
    const f = this.tuning.units.frag;
    this.events.push({ type: 'explosion', x, z });
    for (const u of [...this.units]) {
      const d = Math.max(0, dist(u, { x, z }) - u.radius);
      if (u.state !== 'active' || d > f.radius) continue;
      if (d > 0.01) {
        const dx = (u.x - x) / (d + u.radius), dz = (u.z - z) / (d + u.radius);
        if (rayWalls(x, z, dx, dz, this.boxes, this.tuning.units.muzzleHeight, d) < d) continue;
      }
      const k = Math.max(0, (d - f.fullDamageRadius) / (f.radius - f.fullDamageRadius));
      this.hurt(u, f.damage * lerp(1, f.edgeDamage, k));
      if (u !== this.player) this.suppress(u, f.suppression);
    }
  }

  nearCache(u: Unit): boolean { return this.caches.some((c) => dist(c, u) <= this.tuning.units.interactRange); }

  private resupply(u: Unit): void {
    if (!u.weapon || !this.nearCache(u)) return;
    const s = this.tuning.weapons[u.weapon.id];
    u.weapon.reserve = s.magazine * s.spareMagazines;
    u.frags = Math.max(u.frags, this.tuning.units.frag.count);
    this.events.push({ type: 'resupply', unit: u.id });
  }
}
