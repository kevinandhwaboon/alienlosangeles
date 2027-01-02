import * as T from 'three';
import { assistAim } from '../core/aim';
import { SKILLS, type Input, type Skill } from '../core/input';
import { clamp, dist, lerp, lerpAngle, rad, wrap, yawOf, type Vec2 } from '../core/math';
import { rayCircle, rayWalls } from '../sim/collision';
import { from, refusal } from '../sim/doors';
import type { Door, Entry, MateRole, OrderRequest, PlayerCommand, ThrowKind, Unit } from '../sim/types';
import type { World } from '../sim/world';

/** Specialists round the wheel, clockwise from the top. A breacher takes the machine gunner's place. */
export const WHEEL: MateRole[] = ['gunner', 'rifleman', 'corpsman'];
export const wheelFor = (world: World): MateRole[] => WHEEL.map((r) => (r === 'gunner' && world.roster.includes('breacher') ? 'breacher' : r));
/** The same buttons order the squad about. Looking at a door, they pick how to get through it. */
const WAYS: [Entry, pad: 'squadSupply' | 'holdHere' | 'sendHelp', key: Skill][] = [['charge', 'squadSupply', 'skill1'], ['kick', 'holdHere', 'skill2'], ['hammer', 'sendHelp', 'skill3']];

/** Turns device input into the player's intent. Mouse and stick end up as the same aimed point. */
export class PlayerControl {
  /** The aimed spot on the ground or on a target. */
  readonly aim: Vec2 = { x: 0, z: 0 };
  /** Aim direction for the camera, length 0 to 1. */
  readonly look: Vec2 = { x: 0, z: 0 };
  /** True when a straight shot would hit an enemy. */
  onTarget = false;
  /** The ammo crate the player is pointing at, if the squad could be sent there. */
  crate: Vec2 | null = null;
  /** The shut door the player is looking at, while the squad could open it. */
  door: Door | null = null;
  private entry: PlayerCommand['breach'] = null;
  /** The aimed spot on the ground, for orders. */
  readonly ground: Vec2 = { x: 0, z: 0 };
  /** Direction of the aim line. */
  heading = Math.PI;
  /** Set while something is being placed on the ground, so the pointer picks a spot rather than a line. */
  placing = false;
  /** Crouch is a switch: press for down, press again or sprint for up. */
  crouch = false;
  /** The grenade whose button is down. Letting go throws it. */
  private grip: ThrowKind | null = null;
  private began = false;
  private putAway = false;
  /** The ability wheel, while its button is held. */
  readonly wheel: { open: boolean; pick: MateRole | null } = { open: false, pick: null };
  private ability: PlayerCommand['ability'] = null;
  private request: OrderRequest | null = null;
  private yaw = Math.PI;
  private readonly ray = new T.Raycaster();
  private readonly ndc = new T.Vector2();
  private readonly tmp = new T.Vector3();

  constructor(private readonly input: Input, private readonly camera: T.PerspectiveCamera) {}

  reset(yaw: number): void { this.yaw = yaw; this.closeWheel(); this.ability = null; this.entry = null; this.door = null; this.crouch = false; this.request = null; this.grip = null; this.began = this.putAway = false; }
  /** Puts a held grenade away without throwing it. */
  dropThrow(): void { this.grip = null; this.putAway = true; }

  closeWheel(): void { this.wheel.open = false; this.wheel.pick = null; }

  /** Where a specialist should do their job: the alien nearest the aim line, or the aimed ground. */
  spot(world: World): Vec2 {
    const p = world.player, t = world.tuning.input.wheel;
    if (!p || this.input.device !== 'gamepad') return { x: this.ground.x, z: this.ground.z };
    let best: Unit | null = null, least = rad(t.coneDeg);
    for (const u of world.units) {
      if (u.state !== 'active' || !world.hostile(p, u) || dist(p, u) > t.range || !this.visible(world, p, u)) continue;
      const off = Math.abs(wrap(yawOf(u.x - p.x, u.z - p.z) - this.heading));
      if (off < least) { least = off; best = u; }
    }
    return best ? { x: best.x, z: best.z } : { x: this.ground.x, z: this.ground.z };
  }

  /** Hold the button, push the left stick toward a specialist, let go. Letting go in the middle calls it off. */
  private readWheel(world: World): void {
    const i = this.input, w = this.wheel, able = world.player?.state === 'active';
    for (const key of Object.keys(SKILLS) as Skill[]) if (i.take(key) && able) this.ability = { role: wheelFor(world)[WHEEL.indexOf(SKILLS[key])]!, at: this.spot(world) };
    if (i.take('ability') && able && world.squad.some((u) => u.skill)) w.open = true;
    if (!w.open) return;
    if (!able) return this.closeWheel();
    if (i.isHeld('ability')) {
      w.pick = i.move.mag > world.tuning.input.wheel.stick ? wheelFor(world)[Math.round((Math.atan2(i.move.x, -i.move.y) / (Math.PI * 2)) * WHEEL.length + WHEEL.length) % WHEEL.length]! : null;
      return;
    }
    if (w.pick) this.ability = { role: w.pick, at: this.spot(world) };
    this.closeWheel();
  }

  /** A mouse has to be on the crate. A stick only has to point its way. */
  private aimedCrate(world: World, p: Unit): Vec2 | null {
    if (!world.squad.some((u) => u.state === 'active')) return null;
    const t = world.tuning.input.crate, pad = this.input.device === 'gamepad';
    let best: Vec2 | null = null, least = pad ? rad(t.coneDeg) : t.pointer;
    for (const c of world.caches) {
      const d = dist(c, p);
      if (d > t.range || !this.visible(world, p, c)) continue;
      // Up close the crate fills more of the view.
      const off = pad ? Math.max(0, Math.abs(wrap(yawOf(c.x - p.x, c.z - p.z) - this.heading)) - Math.atan2(t.halfWidth, d)) : dist(c, this.ground);
      if (off < least) { least = off; best = c; }
    }
    return best;
  }

  /** Looking at a shut door from the side they will go in by. */
  private aimedDoor(world: World, p: Unit): Door | null {
    const b = world.breach;
    if (b && b.phase !== 'stack' && b.phase !== 'ready') return null;
    const t = world.tuning.breach, pad = this.input.device === 'gamepad';
    let best: Door | null = null, least = Infinity;
    for (const d of world.doors) {
      const far = dist(d, p), { through } = from(d, p);
      if (d.open || d.sealed || far > t.range || through > -0.2 || refusal(world, d)) continue;
      // The door itself is in the way of a clear line to its middle.
      if (!this.visible(world, p, { x: d.x - d.nx * 0.4, z: d.z - d.nz * 0.4 })) continue;
      // A stick only has to point its way. A mouse is on it, or on a line that goes through it.
      const turn = Math.max(0, Math.abs(wrap(yawOf(d.x - p.x, d.z - p.z) - this.heading)) - Math.atan2(t.halfWidth, far)) / rad(t.coneDeg), off = pad ? turn : Math.min(turn > 0 ? 1 : 0.5, dist(d, this.ground) / t.pointer);
      if (off < 1 && off < least) { least = off; best = d; }
    }
    return best;
  }
  private readEntry(): void {
    if (!this.door) return;
    for (const [way, pad, key] of WAYS) if (this.input.take(this.input.device === 'gamepad' ? pad : key)) this.entry = { door: this.door.id, way };
  }

  private readOrders(): void {
    const i = this.input, at = { x: this.ground.x, z: this.ground.z };
    if (i.take('holdHere')) this.request = { type: 'hold', at };
    if (i.take('follow')) this.request = { type: 'follow' };
    if (i.take('focusFire')) this.request = { type: 'focus', at };
    if (i.take('squadSupply') && this.crate) this.request = { type: 'supply', at: { x: this.crate.x, z: this.crate.z } };
    if (i.take('sendHelp')) this.request = { type: 'revive', at };
  }

  private readThrow(world: World, p: Unit): void {
    // Knocked out of the hands, by going down or by a flashbang. The button has to be pressed again.
    if (this.began && !p.throwing) this.grip = null;
    this.began = p.throwing !== null;
    for (const [button, kind] of [['frag', 'frag'], ['smoke', world.offhand]] as const) if (this.input.take(button) && p.state === 'active' && p.pouch[kind] > 0 && !p.throwing) this.grip = kind;
    // Changed your mind: the reload button puts it back.
    if (this.grip && this.input.take('reload')) this.dropThrow();
  }

  /** Call once per drawn frame, before the simulation steps. */
  update(dt: number, world: World): void {
    const p = world.player;
    if (!p) return;
    if (!this.placing) this.readThrow(world, p);
    if (this.input.device === 'gamepad') this.fromStick(dt, world, p);
    else this.fromMouse(world, p);
    this.onTarget = p.weapon !== null && world.trace(p, this.heading, world.tuning.weapons[p.weapon.id].range).target?.friendly === false;
    this.crate = this.placing || this.wheel.open || this.onTarget || p.state !== 'active' || p.riding ? null : this.aimedCrate(world, p);
    this.door = this.placing || this.wheel.open || p.state !== 'active' || p.riding ? null : this.aimedDoor(world, p);
    if (!this.placing) { this.readEntry(); this.readOrders(); this.readWheel(world); }
  }

  private fromMouse(world: World, p: Vec2): void {
    const { pointer } = this.input;
    this.ray.setFromCamera(this.ndc.set(pointer.x, pointer.y), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    // Before the first frame the camera has not been placed and looks along the ground.
    if (d.y > -1e-6) return;
    const point = (y: number) => this.tmp.copy(o).addScaledVector(d, (y - o.y) / d.y);
    point(0);
    this.ground.x = this.tmp.x; this.ground.z = this.tmp.z;
    // Rounds fly at muzzle height, so the line has to pass under the pointer up there. A placed thing needs the ground.
    point(this.placing ? 0 : world.tuning.units.muzzleHeight);
    this.aim.x = this.tmp.x; this.aim.z = this.tmp.z;
    // Pointing anywhere on an alien's body aims at the alien, not at the ground behind it.
    const flat = Math.hypot(d.x, d.z);
    let nearest = Infinity;
    for (const u of world.units) {
      if (u.state !== 'active' || !world.player || !world.hostile(world.player, u)) continue;
      const along = ((u.x - o.x) * d.x + (u.z - o.z) * d.z) / (flat * flat), y = o.y + d.y * along;
      if (y < -0.2 || y > world.tuning.units[u.kind].height) continue;
      const x = o.x + d.x * along, z = o.z + d.z * along, off = Math.hypot(x - u.x, z - u.z);
      if (off < u.radius * 1.15 && along < nearest) { nearest = along; this.aim.x = x; this.aim.z = z; }
    }
    this.yaw = this.heading = yawOf(this.aim.x - p.x, this.aim.z - p.z);
    // Screen position rather than world position, or the camera would chase its own movement.
    const len = Math.hypot(pointer.x, pointer.y), k = len > 0.85 ? 1 / len : 1 / 0.85;
    this.look.x = pointer.x * k; this.look.z = -pointer.y * k;
  }

  private fromStick(dt: number, world: World, p: Vec2): void {
    const t = world.tuning.input, { aim, move } = this.input;
    const targets = world.units.filter((u) => u.state === 'active' && world.player && world.hostile(world.player, u) && !u.friendly && this.visible(world, p, u));
    const mag = clamp(aim.mag, 0, 1);
    const pre = assistAim(p, this.yaw, targets, t.assist);
    if (mag > 0) {
      const rate = t.assist.aimRate * (pre.onTarget ? 1 - t.assist.slowdown * t.assist.strength : 1);
      this.yaw = lerpAngle(this.yaw, yawOf(aim.x, aim.y), 1 - Math.exp(-rate * dt));
    } else if (move.mag > 0.2 && !this.wheel.open && !this.input.isHeld('fire') && !this.input.isHeld('focus')) {
      this.yaw = lerpAngle(this.yaw, yawOf(move.x, move.y), 1 - Math.exp(-10 * dt));
    }
    const a = assistAim(p, this.yaw, targets, t.assist), dx = Math.sin(a.yaw), dz = Math.cos(a.yaw);
    let reach = rayWalls(p.x, p.z, dx, dz, world.boxes, world.tuning.units.muzzleHeight, lerp(t.stickAimMin, t.stickAimMax, mag || 0.5));
    this.heading = a.yaw;
    let best = Infinity;
    for (const u of targets) {
      const d = rayCircle(p.x, p.z, dx, dz, u, u.radius);
      if (d < best) { best = d; reach = dist(p, u); }
    }
    this.aim.x = p.x + dx * reach; this.aim.z = p.z + dz * reach;
    this.ground.x = this.aim.x; this.ground.z = this.aim.z;
    const l = Math.max(0.55, mag);
    this.look.x = dx * l; this.look.z = dz * l;
  }

  private visible(world: World, a: Vec2, b: Vec2): boolean {
    const d = dist(a, b);
    return d < 0.01 || rayWalls(a.x, a.z, (b.x - a.x) / d, (b.z - a.z) / d, world.boxes, world.tuning.units.muzzleHeight, d) >= d;
  }

  /** The command for the next step. One-shot presses go to the first step that asks. */
  command(): PlayerCommand {
    const i = this.input, fire = i.isHeld('fire') || i.take('fire');
    if (fire) i.stopSprint();
    if (i.take('sprint')) this.crouch = false;
    if (i.take('crouch')) { this.crouch = !this.crouch; if (this.crouch) i.stopSprint(); }
    const hold = this.grip, putAway = this.putAway;
    // A quick tap still reaches one step, and that is enough to throw.
    if (hold && !i.isHeld(hold === 'frag' ? 'frag' : 'smoke')) this.grip = null;
    this.putAway = false;
    const order = this.request;
    this.request = null;
    const ability = this.ability, still = this.wheel.open;
    this.ability = null;
    const breach = this.entry;
    this.entry = null;
    return {
      breach,
      moveX: still ? 0 : i.move.x, moveZ: still ? 0 : i.move.y, aim: { x: this.aim.x, z: this.aim.z },
      fire, focus: i.isHeld('focus'), sprint: i.isHeld('sprint'),
      reload: i.take('reload'), hold, putAway, interact: i.take('interact'), crouch: this.crouch, point: i.isHeld('focus') || (i.device === 'gamepad' && i.aim.mag > 0.3), tend: i.isHeld('interact'), order, ability,
    };
  }
}
