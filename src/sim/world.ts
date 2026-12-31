import { approach, dist, lerp, rad, turnToward, yawOf, type Vec2 } from '../core/math';
import { Rng } from '../core/rng';
import { STEP } from '../core/loop';
import type { Tuning, WeaponId } from '../data';
import { armorZone, incomingAngleDeg, type ArmorZone } from './armor';
import { rayCircle, rayWalls, resolveCircle, type Box } from './collision';
import type { Frag, PlayerCommand, SimEvent, Unit, UnitKind, WeaponState } from './types';

export interface WorldOptions { boxes: Box[]; caches?: Vec2[]; tuning: Tuning; seed: number }

/** All game rules. No browser, no Three.js. */
export class World {
  readonly boxes: Box[];
  readonly caches: Vec2[];
  readonly tuning: Tuning;
  readonly rng: Rng;
  units: Unit[] = [];
  frags: Frag[] = [];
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
      frozen: kind === 'wader', aiming: false, sprinting: false, travel: 0,
      weapon: weapon ? this.freshWeapon(weapon) : null,
      frags: kind === 'marine' ? this.tuning.units.frag.count : 0,
      throwing: null,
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
    }
    if (this.player) this.stepPlayer(this.player, cmd);
    this.separate();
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
    p.sprinting = c.sprint && moving && !c.fire && !c.focus && !p.throwing;
    const speed = p.sprinting ? t.sprintSpeed : c.focus ? t.focusSpeed : t.walkSpeed;
    const dvx = mx * speed - p.vx, dvz = mz * speed - p.vz, dv = Math.hypot(dvx, dvz), most = t.acceleration * STEP;
    const q = dv > most ? most / dv : 1;
    p.vx += dvx * q; p.vz += dvz * q;
    p.x += p.vx * STEP; p.z += p.vz * STEP;
    resolveCircle(p, p.radius, this.boxes);
    // What the walls allowed, so the legs stop when the player does.
    p.vx = (p.x - p.px) / STEP; p.vz = (p.z - p.pz) / STEP;
    p.travel += Math.hypot(p.vx, p.vz) * STEP;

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

    if (p.sinceDamage > t.regenDelay && p.health < t.regenTo) p.health = approach(p.health, t.regenTo, t.regenPerSecond * STEP);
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
    return (focus ? s.focusSpreadDeg : s.spreadDeg) + u.weapon.bloomDeg * (focus ? 0.5 : 1);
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
    for (let i = 0; i < s.pellets; i++) {
      const off = (this.rng.next() + this.rng.next() - 1) * spread;
      this.bullet(u, yaw + off, s.damage, s.range);
    }
    return true;
  }

  private bullet(from: Unit, yaw: number, damage: number, range: number): void {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const wall = rayWalls(from.x, from.z, dx, dz, this.boxes, this.tuning.units.muzzleHeight, range);
    let best = wall, target: Unit | null = null;
    for (const u of this.units) {
      // Bullets pass friendlies and civilians. That is a rule, not a miss.
      if (u.state !== 'active' || !this.hostile(from, u)) continue;
      const d = rayCircle(from.x, from.z, dx, dz, u, u.radius);
      if (d < best) { best = d; target = u; }
    }
    this.events.push({ type: 'tracer', unit: from.id, yaw, distance: best });
    const x = from.x + dx * best, z = from.z + dz * best;
    if (target) this.hitByBullet(target, damage, dx, dz, x, z);
    else if (wall < range) this.events.push({ type: 'wall', x, z, dirX: dx, dirZ: dz });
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

  private releaseFrag(u: Unit, aim: Vec2): void {
    const f = this.tuning.units.frag;
    if (!this.cheats.unlimitedAmmo) u.frags--;
    const dx = aim.x - u.x, dz = aim.z - u.z, want = Math.min(Math.hypot(dx, dz), f.maxThrow);
    const yaw = want > 0.01 ? yawOf(dx, dz) : u.yaw, sx = Math.sin(yaw), sz = Math.cos(yaw);
    // It clears low cover but stops short of walls.
    const reach = Math.max(0, Math.min(want, rayWalls(u.x, u.z, sx, sz, this.boxes, f.arcHeight, Infinity) - 0.2));
    const to = { x: u.x + sx * reach, z: u.z + sz * reach }, floor = this.floorAt(to);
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
