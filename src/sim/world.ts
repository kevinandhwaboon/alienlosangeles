import { approach, dist, lerp, rad, turnToward, wrap, yawOf, type Vec2 } from '../core/math';
import { Rng } from '../core/rng';
import { STEP } from '../core/loop';
import type { Tuning, WeaponId } from '../data';
import { armorZone, incomingAngleDeg, type ArmorZone } from './armor';
import { rayBox, rayCircle, rayWalls, resolveCircle, type Box } from './collision';
import { ask as askBreach, begin as beginBreach, cancel as cancelBreach, go as goBreach, hang, onPlayer, reachPast, step as stepBreach } from './doors';
import { calledOff, leantOut, slide, takeCover } from './hug';
import type { DoorPlan } from '../levels/types';
import type { Blast, Bolt, Breach, Cloud, Door, Frag, MateRole, OrderRequest, PlayerCommand, Role, SimEvent, Site, SquadOrders, Stocking, ThrowKind, Unit, UnitKind, WeaponState } from './types';

export interface WorldOptions {
  boxes: Box[]; caches?: Vec2[]; tuning: Tuning; seed: number;
  /** Ground nobody should path through, though nothing stands there yet. */
  keepClear?: Box[];
  /** Low roofs and wire. Nobody gets under one standing up, or stands up under one. */
  overheads?: Box[];
}

/** All game rules. No browser, no Three.js. */
export class World {
  readonly boxes: Box[];
  readonly caches: Vec2[];
  readonly keepClear: Box[];
  readonly overheads: Box[];
  /** Who may be sent to a casualty. In missions only the corpsman is. */
  medics: 'anyone' | 'corpsman' = 'anyone';
  /** The player's one extra: more frags, or a spare ammunition pouch. */
  extra: 'frags' | 'ammo' | null = null;
  /** Scales what squadmates' rifles do, so a mission can leave the finishing to the player. Their orders and suppression are untouched. */
  squadPower = 1;
  /** Who is in the player's fire team. A mission may swap someone. */
  roster: MateRole[];
  /** What the player throws besides frags. With flashbangs, the squad leaves theirs at home and the timing to the player. */
  offhand: 'smoke' | 'flash' = 'smoke';
  readonly doors: Door[] = [];
  /** Rooms somebody has looked into. */
  readonly seen = new Set<string>();
  /** A door the squad is working on. */
  breach: Breach | null = null;
  /** The squad closes up on the player, to climb aboard something. Otherwise it spreads out. */
  muster = false;
  /** Told whenever a doorway shuts or opens, so nobody plans a way through a shut one. */
  readonly onGate: ((b: Box, shut: boolean) => void)[] = [];
  /** Told the moment a door gives way, before anything behind it is hurt or blinded. */
  onDoor: ((d: Door) => void) | null = null;
  /** Where the player can plant a demolition charge. */
  site: Site | null = null;
  /** The player pressed interact this step and nothing in the world used it. */
  called = false;
  readonly tuning: Tuning;
  readonly rng: Rng;
  units: Unit[] = [];
  /** Grenades in the air or rolling, of every kind. */
  frags: Frag[] = [];
  clouds: Cloud[] = [];
  bolts: Bolt[] = [];
  /** Whoever decides for the aliens and the squad each step. Left out, they stand still. */
  /** Crew of a vehicle. They fire through the same rules, but are not part of the fight. */
  readonly crew: Unit[] = [];
  readonly minds: ((w: World) => void)[] = [];
  orders: SquadOrders = { type: 'follow', at: null, focus: null, revive: null, number: 0 };
  player: Unit | null = null;
  time = 0;
  cheats = { noDamage: false, unlimitedAmmo: false };
  /** What happened since the last `takeEvents`. Rendering and sound feed on this. */
  private events: SimEvent[] = [];
  private nextId = 1;
  /** The move stick has been let go, so the next push into a wall takes cover. */
  private rested = false;

  constructor(o: WorldOptions) {
    this.boxes = o.boxes;
    this.caches = o.caches ?? [];
    this.keepClear = o.keepClear ?? [];
    this.overheads = o.overheads ?? [];
    this.tuning = o.tuning;
    this.roster = [...o.tuning.squad.team] as MateRole[];
    this.rng = new Rng(o.seed);
  }

  takeEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  emit(e: SimEvent): void { this.events.push(e); }

  byId(id: number): Unit | undefined { return this.units.find((u) => u.id === id) ?? this.crew.find((u) => u.id === id); }

  /* ---------- setup ---------- */

  spawn(kind: UnitKind, x: number, z: number, yaw: number, weapon?: WeaponId, role: Role | null = null): Unit {
    const s = this.tuning.units[kind];
    const p = { x, z };
    resolveCircle(p, s.radius, this.boxes);
    const u: Unit = {
      id: this.nextId++, kind, role, faction: kind === 'wader' || kind === 'target' ? 'alien' : kind,
      x: p.x, z: p.z, yaw, px: p.x, pz: p.z, pyaw: yaw, vx: 0, vz: 0,
      radius: s.radius, health: s.health, maxHealth: s.health,
      state: 'active', stateTime: 0, rising: 0, sinceDamage: Infinity,
      frozen: false, aiming: false, sighted: false, steady: false, sprinting: false, tucked: null, hug: null, travel: 0,
      weapon: weapon ? this.freshWeapon(weapon) : null,
      pouch: { frag: 0, smoke: 0, flash: 0 }, stun: 0,
      suppression: 0, sinceSuppressed: Infinity, pinned: false, threat: null, crouched: false, brain: null, mate: null, throwing: null,
      bleed: 0, revive: 0, tendedBy: null, tending: null, stocking: null, skill: null, dragging: null, slung: null, riding: null, waved: false, ally: false, serving: false, outfit: null, spared: false, work: null, boss: false, friendly: false,
    };
    this.units.push(u);
    this.restock(u);
    return u;
  }

  spawnPlayer(x: number, z: number, yaw: number, weapon: WeaponId): Unit {
    this.player = this.spawn('marine', x, z, yaw, weapon, 'leader');
    this.player.aiming = true;
    return this.player;
  }

  spawnMate(role: MateRole, x: number, z: number, yaw: number): Unit {
    const u = this.spawn('marine', x, z, yaw, this.tuning.squad.roles[role].weapon as WeaponId, role);
    u.aiming = true;
    u.skill = { uses: 0, wait: 0, task: null };
    this.restock(u);
    return u;
  }

  /** Puts the whole squad in a wedge behind a point. */
  spawnSquad(at: Vec2, yaw: number, roles = this.roster): Unit[] {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    return roles.map((role, i) => {
      const o = this.tuning.squad.wedge[i]!;
      return this.spawnMate(role, at.x + o.x * c + o.z * s, at.z - o.x * s + o.z * c, yaw);
    });
  }

  /** Puts a shut door in a gap. Call it once whoever plans paths is there to hear of it. */
  addDoor(plan: DoorPlan): Door { return hang(this, plan); }

  /** Someone who mans a weapon on a vehicle: they shoot, but nobody can hit, order or follow them. */
  addCrew(weapon: WeaponId): Unit {
    const u = this.spawn('marine', 0, 0, 0, weapon);
    this.remove(u);
    u.weapon!.reserve = Infinity;
    this.crew.push(u);
    return u;
  }
  get squad(): Unit[] { return this.units.filter((u) => u.kind === 'marine' && u !== this.player && !u.ally); }

  /** A Marine of another team, with their own ammunition and their own orders. */
  spawnAlly(role: Role, x: number, z: number, yaw: number): Unit {
    const u = this.spawn('marine', x, z, yaw, role === 'leader' ? 'carbine' : this.tuning.squad.roles[role].weapon as WeaponId, role);
    u.ally = u.aiming = true;
    u.weapon!.reserve = Infinity;
    return u;
  }

  /** One of the people the squad has come for. */
  spawnCivilian(x: number, z: number, yaw: number): Unit { return this.spawn('civilian', x, z, yaw); }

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
    this.called = false;
    for (const u of this.units) {
      u.px = u.x; u.pz = u.z; u.pyaw = u.yaw;
      u.stateTime += STEP; u.sinceDamage += STEP; u.rising = Math.max(0, u.rising - STEP);
      if (u.weapon) this.tickWeapon(u.weapon, u);
      u.tending = null; u.work = null;
      u.stun = Math.max(0, u.stun - STEP);
      if (u.skill) { u.skill.wait = Math.max(0, u.skill.wait - STEP); if (u.state !== 'active') u.skill.task = null; }
      if (u.throwing) this.tickThrow(u);
      this.calm(u);
      this.mend(u);
    }
    for (const u of this.crew) this.tickWeapon(u.weapon!, u);
    if (this.player) this.stepPlayer(this.player, cmd);
    this.tickOrders();
    for (const mind of this.minds) mind(this);
    stepBreach(this);
    this.bleedOut();
    this.separate();
    for (const u of this.units) if (u.kind === 'marine') u.tucked = this.tuck(u);
    this.stepBolts();
    this.stepFrags();
    this.stepClouds();
    const t = this.tuning.units, old = (u: Unit) => u.state === 'dead' && u !== this.player && u.stateTime > (u.kind === 'civilian' ? t.civilian : t.wader).removeBodyAfter;
    if (this.units.some(old)) this.units = this.units.filter((u) => !old(u));
  }

  private stepPlayer(p: Unit, c: PlayerCommand): void {
    p.sighted = p.steady = false;
    const hug = p.hug, rested = this.rested, stocking = p.stocking;
    p.stocking = null;
    p.hug = null;
    this.rested = false;
    // A passenger can only ask to get on with it.
    if (p.riding) { this.called = c.interact || c.fire; return; }
    if (this.under(p)) c = { ...c, crouch: true, sprint: false };
    const t = this.tuning.units.marine;
    const load = this.dragLoad(p, c);
    if (p.dragging !== null && !load) this.letGo(p);
    if (p.state !== 'active') {
      p.vx = p.vz = 0; p.sprinting = false;
      // Down, but still able to shout.
      if (p.state === 'down' && (c.interact || c.order?.type === 'revive') && this.orders.revive?.patient !== p.id) this.order(p, { type: 'revive', at: p });
      return;
    }
    if (c.order) this.order(p, c.order);
    if (c.breach) { const d = this.doors.find((o) => o.id === c.breach!.door); if (d) beginBreach(this, d, c.breach.way); }
    if (c.ability) this.ask(p, c.ability.role, c.ability.at);
    if (p.rising > 0) { p.vx = p.vz = 0; p.sprinting = p.aiming = p.crouched = false; return; }
    if (load) return this.drag(p, load, c);
    if (p.stun > 0) c = { ...c, fire: false, focus: false, sprint: false, hold: p.throwing?.letGo === false ? c.hold : null, tend: false, reload: false };

    // With nobody left to do it, the player opens the door.
    if (this.breach?.by === p.id && onPlayer(this, p, Math.hypot(c.moveX, c.moveZ))) return;

    // Both hands are busy on a casualty: no walking and no shooting until the button is let go.
    const casualty = c.tend ? this.casualtyNear(p) : null;
    if (casualty) {
      this.kneelBy(p, casualty);
      p.sprinting = p.aiming = false;
      p.crouched = true;
      this.tend(p, casualty, this.tuning.squad.marineSeconds);
      return;
    }

    // Explosives go on while the button is held. Letting go keeps what is done.
    const site = this.site;
    if (c.tend && site && site.done < 1 && !p.throwing && dist(p, site) <= site.reach) {
      const d = Math.max(0.01, dist(p, site)), k = site.stand / d;
      this.shuffle(p, { x: site.x + (p.x - site.x) * k, z: site.z + (p.z - site.z) * k }, this.tuning.squad.kneelSpeed);
      p.yaw = turnToward(p.yaw, yawOf(site.x - p.x, site.z - p.z), rad(t.turnDegPerSecond) * 0.5 * STEP);
      p.sprinting = p.aiming = false; p.crouched = true;
      site.done = Math.min(1, site.done + STEP / site.seconds);
      p.work = { kind: 'c4', k: site.done };
      return;
    }

    // Supplies come out of a crate one at a time. Letting go keeps what is already in the pouches.
    if ((c.tend || c.interact) && !p.throwing && this.stock(p, stocking)) return;

    const len = Math.hypot(c.moveX, c.moveZ), k = len > 1 ? 1 / len : 1;
    const mx = c.moveX * k, mz = c.moveZ * k, moving = len > 0.01;
    const ax = c.aim.x - p.x, az = c.aim.z - p.z, pointing = Math.hypot(ax, az) > 0.2;
    // Letting go, then pushing into a wall again, takes cover against it.
    this.rested = len < 0.15 || (rested && len < 0.5);
    p.hug = hug ?? (rested && len >= 0.5 && !p.stun ? takeCover(p, mx, mz, this.boxes, this.tuning) : null);
    if (p.hug && calledOff(p.hug, len, this.tuning)) { p.hug = null; this.rested = false; }
    if (p.hug) {
      const h = p.hug, aim = pointing ? yawOf(ax, az) : p.yaw, busy = c.fire || c.focus || p.throwing !== null, hold = this.tuning.units.cover;
      // Leant out, the aim alone keeps them there, so letting it go brings them straight back. A single shot holds a little longer.
      const stay = !busy ? 0 : !h.lean ? hold.engageSeconds : c.fire || p.throwing ? hold.shotSeconds : hold.peekSeconds;
      h.engaged = stay || Math.max(0, Math.min(h.engaged, h.lean && !busy ? hold.shotSeconds : Infinity) - STEP);
      const into = -(Math.sin(aim) * h.nx + Math.cos(aim) * h.nz) > 0.1;
      const v = slide(p, h, mx, mz, c.sprint && !busy, { past: h.engaged > 0 && into, peek: c.point && into, x: Math.sin(aim), z: Math.cos(aim) }, this.boxes, this.tuning);
      if (h.lean && c.point) h.engaged = Math.max(h.engaged, this.tuning.units.cover.peekSeconds);
      if (v) this.move(p, v.x, v.z, v.back ? hold.returnAcceleration : t.acceleration); else p.hug = null;
    }
    const h = p.hug;
    // Firing always beats sprinting, so the trigger never feels dead.
    p.sprinting = !h && c.sprint && moving && !c.fire && !c.focus && !c.crouch && !p.throwing;
    const speed = p.stun > 0 ? this.tuning.units.flash.stunnedSpeed : p.sprinting ? t.sprintSpeed : p.throwing ? this.tuning.units.throwing.walkSpeed : c.focus ? t.focusSpeed : c.crouch ? t.crouchSpeed : t.walkSpeed;
    if (!h) this.move(p, mx * speed, mz * speed, t.acceleration);

    // In cover the back goes to the wall, until there is something to shoot and a way to shoot it.
    const aim = pointing ? yawOf(ax, az) : p.yaw, faced = !h || (h.engaged > 0 && (h.low || h.lean !== 0 || Math.sin(aim) * h.nx + Math.cos(aim) * h.nz > -0.1));
    const want = p.sprinting ? yawOf(mx, mz) : faced ? aim : yawOf(h.nx, h.nz);
    p.yaw = turnToward(p.yaw, want, rad(faced ? t.turnDegPerSecond : this.tuning.units.cover.returnTurnDegPerSecond) * STEP);
    p.aiming = !p.sprinting && faced;
    p.sighted = c.focus && faced && !p.throwing;
    p.steady = (c.crouch || h?.low === true) && !p.sprinting && !p.throwing;

    if (c.reload) this.startReload(p);
    if (c.putAway && p.throwing && !p.throwing.letGo) p.throwing = null;
    if (c.hold && !p.throwing) this.startThrow(p, c.hold);
    const throwing = p.throwing;
    if (throwing && throwing.swing < 0) {
      throwing.yaw = Math.hypot(ax, az) > 0.2 ? yawOf(ax, az) : p.yaw;
      if (!throwing.letGo) { throwing.held += STEP; throwing.letGo = c.hold !== throwing.kind; }
    }
    // With full pouches a crate has no use for the button.
    if (c.interact && !this.casualtyNear(p) && !(this.nearCache(p) && this.missing(p))) this.called = !goBreach(this);
    // Coming out of cover, the weapon has to come round first.
    const ready = !h || (faced && Math.abs(wrap(want - p.yaw)) < 0.5 && (!h.lean || leantOut(p, h)));
    if (c.fire && ready) this.fire(p, c.focus, want);

    // The player chooses to crouch, and stays down to shoot.
    p.crouched = p.steady;
  }

  /** Beneath something too low to stand up under. */
  under(u: Vec2): boolean { return this.overheads.some((b) => Math.abs(u.x - b.x) < b.w / 2 && Math.abs(u.z - b.z) < b.d / 2); }

  /** Pushes a unit toward a velocity and slides it along whatever it touches. */
  move(u: Unit, vx: number, vz: number, acceleration: number): void {
    const dvx = vx - u.vx, dvz = vz - u.vz, dv = Math.hypot(dvx, dvz), most = acceleration * STEP, q = dv > most ? most / dv : 1;
    u.vx += dvx * q; u.vz += dvz * q;
    u.x += u.vx * STEP; u.z += u.vz * STEP;
    resolveCircle(u, u.radius, this.boxes);
    if (this.overheads.length && !u.crouched && !this.under({ x: u.px, z: u.pz })) resolveCircle(u, u.radius, this.overheads);
    // What the walls allowed, so the legs stop when the unit does.
    const meant = Math.hypot(u.vx, u.vz);
    u.vx = (u.x - u.px) / STEP; u.vz = (u.z - u.pz) / STEP;
    // Being pushed out of something moves a unit, but must not throw it.
    const got = Math.hypot(u.vx, u.vz);
    if (got > meant) { const k = got > 0 ? meant / got : 0; u.vx *= k; u.vz *= k; }
    u.travel += Math.hypot(u.vx, u.vz) * STEP;
  }

  /* ---------- casualties and orders ---------- */

  /** The nearest Marine who is down and within reach. */
  casualtyNear(u: Unit): Unit | null {
    let best: Unit | null = null, near = this.tuning.squad.reviveRange;
    for (const o of this.units) if (o.state === 'down' && o !== u && dist(o, u) <= near) { near = dist(o, u); best = o; }
    return best;
  }

  /** Shuffles a helper round to the casualty's side, where there is room to work, and turns them to face it. */
  kneelBy(u: Unit, casualty: Unit): void {
    const s = this.tuning.squad, sx = Math.cos(casualty.yaw), sz = -Math.sin(casualty.yaw), side = (u.x - casualty.x) * sx + (u.z - casualty.z) * sz >= 0 ? 1 : -1;
    this.shuffle(u, { x: casualty.x + sx * side * s.kneelAt, z: casualty.z + sz * side * s.kneelAt }, s.kneelSpeed);
    u.yaw = turnToward(u.yaw, yawOf(casualty.x - u.x, casualty.z - u.z), rad(this.tuning.units.marine.turnDegPerSecond) * 0.4 * STEP);
  }

  private shuffle(u: Unit, to: Vec2, speed: number): void {
    const d = dist(u, to), v = d < 0.03 ? 0 : Math.min(speed, d * 10) / d;
    this.move(u, (to.x - u.x) * v, (to.z - u.z) * v, this.tuning.units.marine.acceleration);
  }

  /** One step of work on a casualty. */
  tend(helper: Unit, casualty: Unit, seconds: number): void {
    if (helper.state !== 'active' || casualty.state !== 'down' || dist(helper, casualty) > this.tuning.squad.reviveRange) return;
    // Two people do not go faster than the better one.
    if (casualty.tendedBy !== null) return;
    casualty.tendedBy = helper.id;
    helper.tending = casualty.id;
    casualty.revive += STEP / seconds;
    if (casualty.revive < 1 - 1e-9) return;
    this.heal(casualty);
    casualty.health = this.tuning.squad.reviveHealth;
    this.events.push({ type: 'revived', unit: casualty.id });
  }

  private bleedOut(): void {
    for (const u of this.units) {
      if (u.state !== 'down' || this.player?.dragging === u.id) continue;
      if (u.tendedBy !== null) { u.tendedBy = null; continue; }
      u.revive = Math.max(0, u.revive - this.tuning.squad.reviveDecay * STEP);
      u.bleed -= STEP;
      if (u.bleed > 1e-9) continue;
      u.bleed = 0; u.state = 'dead'; u.stateTime = 0;
      this.events.push({ type: 'lost', unit: u.id });
    }
  }

  private order(p: Unit, o: OrderRequest): void {
    const s = this.orders, squad = this.squad.filter((u) => u.state === 'active').sort((a, b) => dist(a, p) - dist(b, p)), first = squad[0];
    if (!first) return;
    let text = 'On you';
    if (o.type === 'revive') return this.sendHelp(p, o.at);
    if (o.type === 'supply') return this.sendToCrate(o.at);
    // Any other place to be calls off a rescue.
    if (o.type !== 'focus') { s.revive = null; cancelBreach(this); }
    // So does it call back anyone on the way to a crate. Those who are low soon go again.
    if (o.type !== 'focus') for (const u of squad) if (u.mate) u.mate.crate = null;
    if (o.type === 'follow') { s.type = 'follow'; s.at = null; s.focus = null; }
    else if (o.type === 'hold') { s.type = 'hold'; s.at = { x: o.at.x, z: o.at.z }; s.focus = null; text = 'Moving'; }
    else {
      const target = this.targetAt(p, o.at);
      if (target) s.focus = { target: target.id, left: this.tuning.squad.focusSeconds };
      text = target ? 'On target' : 'No target there';
    }
    s.number++;
    this.events.push({ type: 'bark', unit: first.id, text });
  }

  /** Everyone who is short of anything goes to the crate and fills up, however much they have left. */
  private sendToCrate(at: Vec2): void {
    const crate = this.caches.find((c) => dist(c, at) < 0.5), up = this.squad.filter((u) => u.state === 'active');
    if (!crate || !up[0]) return;
    const go = up.filter((u) => u.mate && (this.missing(u) || this.topUp(u)));
    for (const u of go) { u.mate!.crate = { x: crate.x, z: crate.z }; u.mate!.think = 0; u.mate!.goal = null; }
    this.events.push({ type: 'bark', unit: (go[0] ?? up[0]).id, text: go.length ? 'Filling up' : 'We are full' });
  }
  /** Rounds are missing from the gun itself. */
  topUp(u: Unit): boolean { return u.weapon !== null && u.weapon.ammo < this.tuning.weapons[u.weapon.id].magazine; }

  /** The alien the player means: the one on the aim line, or the closest to the aimed spot. */
  private targetAt(p: Unit, at: Vec2): Unit | null {
    return this.trace(p, yawOf(at.x - p.x, at.z - p.z), this.tuning.squad.sight).target
      ?? this.units.filter((u) => u.state === 'active' && this.hostile(p, u) && dist(u, at) < this.tuning.squad.focusPick).sort((a, b) => dist(a, at) - dist(b, at))[0] ?? null;
  }

  /* ---------- specialists ---------- */

  /** Asks a specialist to do their job. They say yes or why not at once. */
  private ask(p: Unit, role: MateRole, at: Vec2): void {
    const u = this.squad.find((o) => o.role === role), able = u?.state === 'active' && u.skill ? u : null, a = this.tuning.squad.abilities[role];
    const say = (who: Unit | undefined, text: string) => { if (who) this.events.push({ type: 'bark', unit: who.id, text }); };
    if (!able) return say(this.squad.filter((o) => o.state === 'active').sort((x, y) => dist(x, p) - dist(y, p))[0], `No ${this.tuning.squad.roles[role].name.toLowerCase()}`);
    const s = able.skill!;
    if (s.task || able.throwing || able.stun > 0 || able.rising > 0) return say(able, 'Busy!');
    if (s.uses <= 0 && role !== 'breacher') return say(able, "I'm out!");
    if (role === 'gunner' && able.weapon!.ammo + able.weapon!.reserve <= 0) return say(able, "I'm out!");
    if (role === 'breacher') { askBreach(this, at); return; }
    if (s.wait > 0) return say(able, `${Math.ceil(s.wait)} seconds!`);
    if (a.minRange > 0 && this.dangerClose(at, 'rocket')) return say(able, 'Friendlies too close!');
    s.task = { at: { x: at.x, z: at.z }, spot: null, path: [], time: 0, lined: 0, left: a.seconds };
  }

  /** True when a blast here would catch a Marine or a civilian. */
  dangerClose(at: Vec2, blast: Blast): boolean {
    const r = this.tuning.units[blast].radius + this.tuning.squad.dangerMargin;
    return this.units.some((u) => u.faction !== 'alien' && u.state !== 'dead' && dist(u, at) - u.radius < r);
  }

  /** The job is done: count it and start the wait. */
  spend(u: Unit): void {
    const s = u.skill!;
    s.task = null;
    s.wait = this.tuning.squad.abilities[u.role as MateRole].cooldown;
    if (!this.cheats.unlimitedAmmo) s.uses--;
  }

  /** A rocket, straight to the spot or to the first thing it meets. */
  launch(u: Unit, at: Vec2): void {
    const t = this.tuning.units, yaw = yawOf(at.x - u.x, at.z - u.z), sx = Math.sin(yaw), sz = Math.cos(yaw), y = t.muzzleHeight;
    let reach = Math.min(dist(u, at), rayWalls(u.x, u.z, sx, sz, this.boxes, y, Infinity) - 0.2);
    for (const o of this.units) if (o.state === 'active' && this.hostile(u, o)) reach = Math.min(reach, rayCircle(u.x, u.z, sx, sz, o, o.radius));
    const to = { x: u.x + sx * reach, z: u.z + sz * reach };
    this.frags.push({
      kind: 'frag', blast: 'rocket', flat: true, fuse: 0, ownerId: u.id, from: { x: u.x, z: u.z }, land: to, to, floor: 0,
      x: u.x, y, z: u.z, px: u.x, py: y, pz: u.z, age: 0, flight: Math.max(STEP, reach / t.rocket.speed),
    });
    this.events.push({ type: 'launch', unit: u.id });
  }

  /* ---------- dragging ---------- */

  /** The casualty the player is pulling: interact held near one, and walking. */
  private dragLoad(p: Unit, c: PlayerCommand): Unit | null {
    if (!c.tend || p.state !== 'active' || p.stun > 0 || p.rising > 0) return null;
    if (p.dragging !== null) { const u = this.byId(p.dragging); return u?.state === 'down' ? u : null; }
    return Math.hypot(c.moveX, c.moveZ) >= this.tuning.squad.dragFromStick ? this.casualtyNear(p) : null;
  }

  /** One hand on the casualty and one on the sidearm. */
  private drag(p: Unit, load: Unit, c: PlayerCommand): void {
    const t = this.tuning.units.marine, s = this.tuning.squad;
    if (p.dragging === null) {
      p.dragging = load.id;
      p.slung = p.weapon;
      if (p.slung) p.slung.reload = 0;
      p.weapon = this.freshWeapon('sidearm');
    }
    p.sprinting = p.crouched = false;
    p.throwing = null;
    p.aiming = true;
    const len = Math.hypot(c.moveX, c.moveZ), speed = (t.walkSpeed * s.dragSpeed) / Math.max(1, len);
    this.move(p, c.moveX * speed, c.moveZ * speed, t.acceleration);
    const ax = c.aim.x - p.x, az = c.aim.z - p.z, want = Math.hypot(ax, az) > 0.2 ? yawOf(ax, az) : p.yaw;
    p.yaw = turnToward(p.yaw, want, rad(t.turnDegPerSecond) * STEP);
    const d = dist(load, p);
    if (d > s.dragReach) {
      const k = (d - s.dragReach) / d;
      load.x += (p.x - load.x) * k; load.z += (p.z - load.z) * k;
      resolveCircle(load, load.radius, this.boxes);
    }
    // Pulled by the shoulders, boots trailing.
    if (d > 0.05) load.yaw = turnToward(load.yaw, yawOf(load.x - p.x, load.z - p.z), rad(t.turnDegPerSecond) * 0.5 * STEP);
    // Snagged on a corner: the grip slips.
    if (dist(load, p) > s.reviveRange) return this.letGo(p);
    if (c.reload) this.startReload(p);
    if (c.fire) this.fire(p, c.focus, want);
  }

  private letGo(p: Unit): void {
    p.dragging = null;
    if (p.slung) p.weapon = p.slung;
    p.slung = null;
  }

  /** Sends one squadmate to the casualty nearest the aimed spot, or calls them off if they are already going. */
  private sendHelp(p: Unit, at: Vec2): void {
    const s = this.orders, down = this.units.filter((u) => u.state === 'down' && !u.ally);
    const patient = p.state === 'down' ? p : down.sort((a, b) => dist(a, at) - dist(b, at))[0];
    const able = this.squad.filter((u) => u.state === 'active'), say = (u: Unit | undefined, text: string) => { if (u) this.events.push({ type: 'bark', unit: u.id, text }); };
    if (!patient) return say(able.sort((a, b) => dist(a, p) - dist(b, p))[0], 'Nobody is down');
    // The corpsman works twice as fast. Without one, whoever is closest goes.
    const medic = able.find((u) => u.role === 'corpsman');
    if (!medic && this.medics === 'corpsman') return say(able.sort((a, b) => dist(a, p) - dist(b, p))[0], 'No corpsman!');
    const helper = medic ?? able.sort((a, b) => dist(a, patient) - dist(b, patient))[0];
    if (!helper) return;
    s.number++;
    if (s.revive?.patient === patient.id) { s.revive = null; return say(helper, 'Staying back'); }
    s.revive = { helper: helper.id, patient: patient.id };
    say(helper, patient === p ? 'Coming to you' : 'On my way');
  }

  private tickOrders(): void {
    const r = this.orders.revive;
    if (r && (this.byId(r.helper)?.state !== 'active' || this.byId(r.patient)?.state !== 'down')) this.orders.revive = null;
    const f = this.orders.focus;
    if (!f) return;
    f.left -= STEP;
    if (f.left <= 0 || this.byId(f.target)?.state !== 'active') this.orders.focus = null;
  }

  /* ---------- cover and suppression ---------- */

  private isLow(b: Box): boolean { return b.h >= this.tuning.units.cover.minHeight && b.h <= this.tuning.units.muzzleHeight; }

  besideCover(u: Unit): boolean {
    const reach = u.radius + this.tuning.units.cover.crouchWithin;
    return this.boxes.some((b) => this.isLow(b) && Math.hypot(Math.max(0, Math.abs(u.x - b.x) - b.w / 2), Math.max(0, Math.abs(u.z - b.z) - b.d / 2)) <= reach);
  }

  /** Tucked down behind whatever is there. Shooting over it shows enough to be hit, until a moment after the last round. */
  ducked(u: Unit): boolean { return u.crouched && (u.weapon?.sinceShot ?? 9) > this.tuning.units.cover.exposedAfterShot; }

  /** How far the line of the weapon runs before it meets something it cannot be held over, up to `length`. It sits at the right shoulder, so it is not quite the line of the shot. */
  muzzleRoom(u: Unit, yaw: number, length: number): number {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), c = this.tuning.units.cover, high = this.tuning.units.muzzleHeight, low = this.ducked(u) && !u.sighted;
    let room = length;
    for (const off of [0, c.weaponSide]) {
      const x = u.x - dz * off, z = u.z + dx * off;
      // Down behind low cover, the weapon would poke into that too.
      for (const b of this.boxes) if (b.h > high || (low && this.isLow(b))) room = Math.min(room, rayBox(x, z, dx, dz, b));
    }
    return room;
  }

  /** A wall stands closer than the muzzle would reach, and nobody hostile is in front of it. */
  private cramped(u: Unit, yaw: number, length: number): boolean {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), d = rayWalls(u.x, u.z, dx, dz, this.boxes, this.tuning.units.muzzleHeight, length);
    return d < length && !this.facing(u, yaw, d);
  }
  private facing(u: Unit, yaw: number, within: number): boolean {
    return this.units.some((o) => o.state === 'active' && this.hostile(u, o) && rayCircle(u.x, u.z, Math.sin(yaw), Math.cos(yaw), o, o.radius) < within);
  }

  /** Short weapons point up when there is no room, long ones down. */
  tuckWay(u: Unit): 'up' | 'down' { return u.weapon && this.tuning.weapons[u.weapon.id].tuck === 'down' && !u.crouched ? 'down' : 'up'; }

  /** Which way a Marine points the weapon when it does not fit in front of them. */
  private tuck(u: Unit): 'up' | 'down' | null {
    const w = u.weapon;
    if (!w || u.state !== 'active' || u.rising > 0 || u.throwing || u.riding || u.dragging !== null) return null;
    if (u.hug && !u.aiming) return 'up';
    const reach = this.tuning.weapons[w.id].length + (u.tucked && w.sinceShot > 0.2 ? this.tuning.units.cover.tuckSlack : 0), room = this.muzzleRoom(u, u.yaw, reach);
    return room < reach && !this.facing(u, u.yaw, room) && !(w.sinceShot < 0.2 && !this.cramped(u, u.yaw, reach)) ? this.tuckWay(u) : null;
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

  /** True when a spot sees past a crouched unit's cover with room to spare, not just grazing its edge. */
  exposedFrom(u: Unit, from: Vec2): boolean {
    const d = Math.max(0.01, dist(u, from)), room = this.tuning.units.cover.shieldWithin, sx = ((u.z - from.z) / d) * room, sz = ((from.x - u.x) / d) * room;
    return this.clear(from, u) && [0, 1, -1].every((k) => this.shieldedAt(u, u.radius, from.x + sx * k, from.z + sz * k) === Infinity);
  }

  /** True when nothing tall stands between two points. */
  clear(a: Vec2, b: Vec2): boolean {
    const d = dist(a, b);
    return d < 0.01 || rayWalls(a.x, a.z, (b.x - a.x) / d, (b.z - a.z) / d, this.boxes, this.tuning.units.muzzleHeight, d) >= d;
  }

  /** How far a cloud reaches right now. */
  cloudRadius(c: Cloud): number {
    const s = this.tuning.units.smoke;
    return s.radius * Math.min(1, c.age / s.growSeconds, Math.max(0, (s.growSeconds + s.seconds + s.fadeSeconds - c.age) / s.fadeSeconds));
  }

  /** True when smoke hides one point from another. */
  smoked(a: Vec2, b: Vec2): boolean {
    const d = dist(a, b);
    if (d <= this.tuning.units.smoke.seeWithin) return false;
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
    return this.clouds.some((c) => rayCircle(a.x, a.z, dx, dz, c, this.cloudRadius(c)) < d);
  }

  /** What an alien can see: nothing tall in the way, and no smoke. */
  sees(a: Vec2, b: Vec2): boolean { return this.clear(a, b) && !this.smoked(a, b); }

  suppress(u: Unit, amount: number, from?: Vec2): void {
    if (u.state !== 'active' || u.kind === 'target') return;
    const s = this.tuning.units.suppression;
    u.suppression = Math.min(s.max, u.suppression + amount * (u.boss ? this.tuning.units.commander.suppression : 1));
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

  /** Marines catch their breath, up to half health. */
  private mend(u: Unit): void {
    const t = this.tuning.units.marine;
    if (u.kind === 'marine' && u.state === 'active' && u.sinceDamage > t.regenDelay && u.health < t.regenTo) u.health = approach(u.health, t.regenTo, t.regenPerSecond * STEP);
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
      if (a.state !== 'active' || a.riding) continue;
      for (let j = i + 1; j < this.units.length; j++) {
        const b = this.units[j]!;
        if (b.state !== 'active' || b.riding) continue;
        const min = a.radius + b.radius, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, push = min - d;
        // Squadmates and civilians step aside for the player.
        const stays = (u: Unit) => u.frozen || (u === this.player && a.faction !== 'alien' && b.faction !== 'alien');
        const share = stays(a) === stays(b) ? 0.5 : stays(a) ? 0 : 1;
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
    return ((focus ? s.focusSpreadDeg : s.spreadDeg) + u.weapon.bloomDeg * (focus ? 0.5 : 1)) * rattled * (u.steady ? this.tuning.units.cover.crouchSpread : 1);
  }

  /** Fires once if the weapon is ready. Aims from the body so close targets are never missed by the gun's offset. */
  fire(u: Unit, focus: boolean, yaw = u.yaw): boolean {
    const w = u.weapon;
    if (!w || u.throwing || w.reload > 0 || w.cooldown > 1e-9) return false;
    const s = this.tuning.weapons[w.id];
    if (u.kind === 'marine' && this.cramped(u, yaw, s.length)) return false;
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
      this.bullet(u, yaw + off, s.damage * (u.kind === 'marine' && u !== this.player ? this.tuning.squad.damageScale * this.squadPower : 1), s.range, shaken);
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
      // Marines at a fixed post shoot down over the barrier at whoever crouches right against it. They cannot walk round.
      const over = from.ally && d < this.tuning.units.cover.overWithin, saved = this.ducked(u) && !over ? this.shieldedAt(u, u.radius, from.x, from.z) : Infinity;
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
    if (target) this.credit(from, target, x, z, () => this.hitByBullet(target, damage, dx, dz, x, z));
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
        if (u.state !== 'active' || u.faction === 'alien' || u.riding) continue;
        const d = rayCircle(b.x, b.z, b.dx, b.dz, u, u.radius + g.boltRadius);
        if (d < best) {
          stopped = true; best = d;
          const from = { x: b.x - b.dx * b.travelled, z: b.z - b.dz * b.travelled };
          target = this.ducked(u) && this.shieldedAt(u, u.radius, from.x, from.z) < Infinity ? null : u;
        }
        if (!b.missed.includes(u.id) && this.missDistance(u, b.x, b.z, b.dx, b.dz, best) <= t.suppression.nearMiss) { b.missed.push(u.id); this.suppress(u, g.suppression); }
      }
      b.x += b.dx * best; b.z += b.dz * best; b.travelled += best;
      if (stopped) {
        this.events.push({ type: 'boltHit', x: b.x, z: b.z, dirX: b.dx, dirZ: b.dz, unit: target?.id ?? null });
        // Squadmates take less from bolts, or a crowd would drop them faster than anyone could help.
        if (target) this.hurt(target, g.damage * (target.kind === 'civilian' ? t.civilian.boltScale : target !== this.player ? this.tuning.squad.boltScale : 1));
        return false;
      }
      return b.travelled < g.range * 1.6;
    });
  }

  /** Nobody fights a passenger. */
  hostile(a: Unit, b: Unit): boolean { return !a.riding && !b.riding && !a.spared && !b.spared && (a.faction === 'alien') !== (b.faction === 'alien'); }

  /** Applies one bullet, with armor by direction. Returns the zone it struck. */
  hitByBullet(u: Unit, damage: number, dirX: number, dirZ: number, x = u.x, z = u.z): ArmorZone {
    let zone: ArmorZone = 'flank', amount = damage;
    if (u.kind === 'wader') {
      const armor = this.tuning.units.wader.armor;
      zone = armorZone(incomingAngleDeg(u.yaw, dirX, dirZ), armor);
      amount *= armor[zone];
    }
    if (u.kind !== 'target') this.events.push({ type: 'hit', unit: u.id, zone, damage: amount, x, z, dirX, dirZ });
    this.hurt(u, amount);
    return zone;
  }

  /** Does the harm, and tells the player when it was theirs and landed on an enemy. */
  private credit(by: Unit | undefined, u: Unit, x: number, z: number, harm: () => ArmorZone): void {
    const before = u.state, zone = harm();
    if (by && by === this.player && before === 'active' && !u.friendly && this.hostile(by, u)) this.events.push({ type: 'mark', unit: u.id, x, z, zone, kill: u.state === 'dead' });
  }

  hurt(u: Unit, amount: number): void {
    if (u.state !== 'active' || u.riding || u.spared || (u === this.player && this.cheats.noDamage)) return;
    if (u.kind === 'target') {
      // One hit is enough, whatever it was.
      u.health = 0; u.state = 'dead'; u.stateTime = 0;
      this.events.push({ type: 'plate', x: u.x, z: u.z, friendly: u.friendly });
      return;
    }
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
    if (u.slung) this.letGo(u);
    u.stun = u.rising = 0;
    u.bleed = this.tuning.squad.bleedSeconds; u.revive = 0; u.tendedBy = null;
    this.events.push({ type: u.state === 'down' ? 'down' : 'death', unit: u.id });
  }

  /** Past saving, whoever they are. For what the story does to people, not for weapons. */
  kill(u: Unit): void {
    if (u.state === 'dead') return;
    this.hurt(u, u.maxHealth * 10);
    u.state = 'dead'; u.stateTime = 0; u.health = 0;
    if (u.kind === 'marine') this.events.push({ type: 'lost', unit: u.id });
  }

  heal(u: Unit): void {
    u.health = u.maxHealth;
    if (u.state === 'active') return;
    u.state = 'active'; u.stateTime = 0;
    u.rising = this.tuning.squad.riseSeconds;
  }

  /* ---------- frags and supplies ---------- */

  /** Fills the pouches with what this Marine carries. */
  restock(u: Unit): void {
    if (u.kind !== 'marine') return;
    const own = u.skill && u.role && u.role !== 'leader' ? this.tuning.squad.abilities[u.role].uses : null;
    if (u.skill) u.skill.uses = own ?? Infinity;
    const full = this.load(u);
    for (const k of ['frag', 'smoke', 'flash'] as const) u.pouch[k] = Math.max(u.pouch[k], full[k]);
  }

  /** The grenades a Marine sets out with. */
  private load(u: Unit): Record<ThrowKind, number> {
    const t = this.tuning.units, lead = u.role === null || u.role === 'leader';
    return {
      frag: lead ? t.frag.count + (this.extra === 'frags' && u.role === 'leader' ? t.loadout.extraFrags : 0) : 0,
      smoke: lead && this.offhand === 'smoke' ? t.smoke.count : 0,
      flash: this.offhand === 'flash' ? (u.role === 'leader' ? this.tuning.breach.flash.count : 0) : u.role === 'rifleman' ? t.flash.count : 0,
    };
  }

  /** Reaches for a grenade. It is not spent until it leaves the hand. */
  startThrow(u: Unit, kind: ThrowKind): boolean {
    if (u.pouch[kind] <= 0 || u.throwing || u.state !== 'active' || u.stun > 0 || u.rising > 0) return false;
    u.throwing = { kind, time: 0, swing: -1, held: 0, letGo: false, released: false, yaw: u.yaw, reach: null };
    return true;
  }

  /** A throw at a chosen spot, with nothing to hold. */
  throwAt(u: Unit, kind: ThrowKind, at: Vec2): boolean {
    if (!this.startThrow(u, kind)) return false;
    Object.assign(u.throwing!, { letGo: true, yaw: yawOf(at.x - u.x, at.z - u.z), reach: dist(u, at) });
    return true;
  }

  private tickThrow(u: Unit): void {
    const t = u.throwing!, f = this.tuning.units.throwing, ready = f.draw + f.pin + f.coil, before = t.time;
    t.time = Math.min(ready, t.time + STEP);
    if (before < f.draw && t.time >= f.draw) this.events.push({ type: 'pin', unit: u.id });
    if (t.swing < 0) { if (t.letGo && t.time >= ready) t.swing = 0; return; }
    t.swing += STEP;
    if (!t.released && t.swing >= f.swing) { t.released = true; this.release(u); }
    if (t.swing >= f.swing + f.follow) u.throwing = null;
  }

  /** Where the grenade in hand would come to rest if it were thrown now. */
  throwTarget(u: Unit): { to: Vec2; land: Vec2; floor: number; flight: number } {
    const f = this.tuning.units.throwing, t = u.throwing!, sx = Math.sin(t.yaw), sz = Math.cos(t.yaw);
    const want = Math.min(f.maxThrow, t.reach ?? reachPast(this, u) ?? lerp(f.minThrow, f.maxThrow, Math.min(1, t.held / f.chargeSeconds)));
    // It clears low cover but stops short of walls.
    const reach = Math.max(0, Math.min(want, rayWalls(u.x, u.z, sx, sz, this.boxes, f.arcHeight, Infinity) - 0.2));
    const to = { x: u.x + sx * reach, z: u.z + sz * reach }, floor = this.floorAt(to);
    // It touches down a little early and rolls the rest, unless something is in the way.
    let roll = Math.min(reach * f.rollShare, f.maxRoll);
    if (floor > 0 || rayWalls(to.x, to.z, -sx, -sz, this.boxes, 0.15, roll) < roll) roll = 0;
    return { to, land: { x: to.x - sx * roll, z: to.z - sz * roll }, floor, flight: Math.max(f.minFlight, reach / f.speed) };
  }

  private release(u: Unit): void {
    const f = this.tuning.units.throwing, kind = u.throwing!.kind, { to, land, floor, flight } = this.throwTarget(u);
    if (!this.cheats.unlimitedAmmo) u.pouch[kind]--;
    this.frags.push({ kind, fuse: this.tuning.units[kind].fuse, blast: 'frag', flat: false, ownerId: u.id, from: { x: u.x, z: u.z }, land, to, floor, x: u.x, y: f.releaseHeight, z: u.z, px: u.x, py: f.releaseHeight, pz: u.z, age: 0, flight });
    this.events.push({ type: 'throw', unit: u.id });
  }

  /** Top of the cover at a point, or 0 for open ground. */
  private floorAt(p: Vec2): number {
    let top = 0;
    for (const b of this.boxes) if (Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.z - b.z) <= b.d / 2) top = Math.max(top, b.h);
    return top;
  }

  private stepFrags(): void {
    const f = this.tuning.units.throwing, rest = 0.1;
    for (const g of this.frags) {
      const fuse = g.fuse;
      g.px = g.x; g.py = g.y; g.pz = g.z;
      const before = g.age;
      g.age += STEP;
      if (g.age < g.flight) {
        const k = g.age / g.flight;
        g.x = lerp(g.from.x, g.land.x, k); g.z = lerp(g.from.z, g.land.z, k);
        if (!g.flat) g.y = lerp(g.arc === undefined ? f.releaseHeight : g.from.y ?? f.releaseHeight, g.floor + rest, k) + (g.arc ?? f.arcHeight) * 4 * k * (1 - k);
      } else {
        const k = fuse > 0 ? Math.min(1, (g.age - g.flight) / fuse) : 1, slide = 1 - (1 - k) ** 2;
        g.x = lerp(g.land.x, g.to.x, slide); g.z = lerp(g.land.z, g.to.z, slide);
        // Two hops, the second a third as high, then it lies still.
        const hop = (from: number, to: number, high: number) => { const q = (k - from) / (to - from); return q > 0 && q < 1 ? high * 4 * q * (1 - q) : 0; };
        if (!g.flat) g.y = g.floor + rest + hop(0, 0.42, f.bounceHeight) + hop(0.42, 0.68, f.bounceHeight / 3);
        if (fuse > 0.2) for (const at of [0, 0.42, 0.68]) if (before < g.flight + at * fuse && g.age >= g.flight + at * fuse) this.events.push({ type: 'bounce', x: g.x, y: g.floor, z: g.z, force: 1 - at });
      }
      if (g.age >= g.flight + fuse) this.goOff(g);
    }
    this.frags = this.frags.filter((g) => g.age < g.flight + g.fuse);
  }

  /** Something heavy comes down on a spot, in full view all the way. Arc 0 means it strikes without flying. */
  lob(blast: Blast, from: Vec2, height: number, to: Vec2, flight: number, arc: number, ownerId: number): void {
    const at = { x: from.x, z: from.z, y: height }, end = { x: to.x, z: to.z };
    this.frags.push({ kind: 'frag', fuse: 0, blast, flat: false, arc, ownerId, from: at, land: end, to: end, floor: 0, x: at.x, y: height, z: at.z, px: at.x, py: height, pz: at.z, age: 0, flight });
  }

  private goOff(g: Frag): void {
    if (g.kind === 'frag') this.explode(g.to.x, g.to.z, g.blast, this.byId(g.ownerId));
    else if (g.kind === 'flash') this.flashbang(g.to.x, g.to.z);
    else { this.clouds.push({ x: g.to.x, z: g.to.z, floor: g.floor, age: 0 }); this.events.push({ type: 'smoke', x: g.to.x, z: g.to.z }); }
  }

  private stepClouds(): void {
    const s = this.tuning.units.smoke, life = s.growSeconds + s.seconds + s.fadeSeconds;
    for (const c of this.clouds) c.age += STEP;
    if (this.clouds.some((c) => c.age >= life)) this.clouds = this.clouds.filter((c) => c.age < life);
  }

  /** Stuns everyone near who has a line to it, friend or not. Closer lasts longer. */
  flashbang(x: number, z: number): void {
    const f = this.tuning.units.flash;
    this.events.push({ type: 'flash', x, z });
    if (this.breach) this.breach.flashed = this.breach.door.open;
    for (const u of this.units) {
      const d = Math.max(0, dist(u, { x, z }) - u.radius);
      if (u.state !== 'active' || d > f.radius || !this.clear({ x, z }, u)) continue;
      const full = u.kind === 'wader' ? f.alienSeconds * (u.boss ? this.tuning.units.commander.stun : 1) : u === this.player ? f.playerSeconds : f.marineSeconds;
      u.stun = Math.max(u.stun, full * lerp(1, f.edge, d / f.radius));
      u.sprinting = u.crouched = false;
      if (u.throwing && !u.throwing.letGo) u.throwing = null;
    }
  }

  /** Explosions ignore armor and hurt everyone, friendlies included. Tall walls stop them. */
  explode(x: number, z: number, blast: Blast = 'frag', by?: Unit): void {
    const f = this.tuning.units[blast], theirs = blast === 'shell' || blast === 'lance';
    this.events.push({ type: 'explosion', x, z, blast });
    for (const u of [...this.units]) {
      const d = Math.max(0, dist(u, { x, z }) - u.radius);
      if (u.state !== 'active' || d > f.radius || (theirs && u.faction === 'alien')) continue;
      if (d > 0.01) {
        const dx = (u.x - x) / (d + u.radius), dz = (u.z - z) / (d + u.radius);
        if (rayWalls(x, z, dx, dz, this.boxes, this.tuning.units.muzzleHeight, d) < d) continue;
      }
      const k = Math.max(0, (d - f.fullDamageRadius) / (f.radius - f.fullDamageRadius));
      this.credit(by, u, u.x, u.z, () => { this.hurt(u, f.damage * lerp(1, f.edgeDamage, k) * (theirs && u !== this.player ? (u.kind === 'civilian' ? this.tuning.units.civilian.boltScale : this.tuning.squad.boltScale) : 1)); return 'flank'; });
      if (u !== this.player) this.suppress(u, f.suppression);
    }
  }

  nearCache(u: Unit): boolean { return this.caches.some((c) => dist(c, u) <= this.tuning.units.interactRange); }

  private maxReserve(u: Unit): number {
    const s = this.tuning.weapons[u.weapon!.id];
    return Math.round(s.magazine * s.spareMagazines * (this.extra === 'ammo' ? this.tuning.units.loadout.extraAmmo : 1));
  }

  /** Uses of their own ability a specialist sets out with, when it is counted at all. */
  private charges(u: Unit): number { return (u.skill && u.role && u.role !== 'leader' && this.tuning.squad.abilities[u.role].uses) || 0; }

  /** What a Marine would take from a crate next: magazines, then grenades, then what their ability uses. */
  missing(u: Unit): Stocking['item'] | null {
    if (!u.weapon) return null;
    if (u.weapon.reserve < this.maxReserve(u)) return 'magazine';
    const full = this.load(u);
    for (const k of ['frag', 'smoke', 'flash'] as const) if (u.pouch[k] < full[k]) return k;
    return u.skill && u.skill.uses < this.charges(u) ? 'charge' : null;
  }

  /** How full a Marine is, 0 to 1. Grenades and ability uses are counted together. */
  supplies(u: Unit): { ammo: number; grenades: number } {
    const w = u.weapon, full = this.load(u), most = full.frag + full.smoke + full.flash + this.charges(u);
    const held = u.pouch.frag + (full.smoke ? u.pouch.smoke : 0) + u.pouch.flash + (this.charges(u) ? u.skill!.uses : 0);
    return { ammo: w ? (w.ammo + w.reserve) / (this.maxReserve(u) + this.tuning.weapons[w.id].magazine) : 1, grenades: most ? held / most : 1 };
  }
  runningLow(u: Unit): boolean { const s = this.supplies(u); return Math.min(s.ammo, s.grenades) < this.tuning.squad.resupplyBelow; }

  /** One step of filling pouches at a crate. False when there is no crate, or nothing left to take. */
  stock(u: Unit, was: Stocking | null): boolean {
    const t = this.tuning.units.stocking, crate = this.caches.filter((c) => dist(c, u) <= this.tuning.units.interactRange).sort((a, b) => dist(a, u) - dist(b, u))[0], item = this.missing(u);
    if (!crate || !item) return false;
    const d = Math.max(0.01, dist(u, crate)), k = Math.min(1, t.standOff / d);
    this.shuffle(u, { x: crate.x + (u.x - crate.x) * k, z: crate.z + (u.z - crate.z) * k }, this.tuning.squad.kneelSpeed);
    u.yaw = turnToward(u.yaw, yawOf(crate.x - u.x, crate.z - u.z), rad(this.tuning.units.marine.turnDegPerSecond) * 0.5 * STEP);
    u.sprinting = u.aiming = u.crouched = false;
    const now = (u.stocking = was?.item === item ? was : { item, time: 0, seconds: t[item], count: was?.count ?? 0 });
    now.time += STEP;
    if (now.time < now.seconds) return true;
    if (item === 'magazine') u.weapon!.reserve = Math.min(this.maxReserve(u), u.weapon!.reserve + this.tuning.weapons[u.weapon!.id].magazine);
    else if (item === 'charge') u.skill!.uses++;
    else u.pouch[item]++;
    now.time = 0; now.count++;
    this.events.push({ type: this.missing(u) ? 'stow' : 'resupply', unit: u.id });
    return true;
  }
}
