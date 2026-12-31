import * as T from 'three';
import { assistAim } from '../core/aim';
import type { Input } from '../core/input';
import { clamp, dist, lerp, lerpAngle, yawOf, type Vec2 } from '../core/math';
import { rayCircle, rayWalls } from '../sim/collision';
import type { PlayerCommand } from '../sim/types';
import type { World } from '../sim/world';

/** Turns device input into the player's intent. Mouse and stick end up as the same aimed point. */
export class PlayerControl {
  /** The aimed spot on the ground or on a target. */
  readonly aim: Vec2 = { x: 0, z: 0 };
  /** Aim direction for the camera, length 0 to 1. */
  readonly look: Vec2 = { x: 0, z: 0 };
  onTarget = false;
  private yaw = Math.PI;
  private readonly ray = new T.Raycaster();
  private readonly ndc = new T.Vector2();
  private readonly tmp = new T.Vector3();

  constructor(private readonly input: Input, private readonly camera: T.PerspectiveCamera) {}

  reset(yaw: number): void { this.yaw = yaw; }

  /** Call once per drawn frame, before the simulation steps. */
  update(dt: number, world: World): void {
    const p = world.player;
    if (!p) return;
    if (this.input.device === 'gamepad') this.fromStick(dt, world, p);
    else this.fromMouse(world, p);
  }

  private fromMouse(world: World, p: Vec2): void {
    const { pointer } = this.input;
    this.ray.setFromCamera(this.ndc.set(pointer.x, pointer.y), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const point = (y: number) => this.tmp.copy(o).addScaledVector(d, (y - o.y) / d.y);
    point(0);
    this.aim.x = this.tmp.x; this.aim.z = this.tmp.z;
    this.onTarget = false;
    // Pointing anywhere on an alien's body aims at the alien, not at the ground behind it.
    const flat = Math.hypot(d.x, d.z);
    let nearest = Infinity;
    for (const u of world.units) {
      if (u.state !== 'active' || !world.player || !world.hostile(world.player, u)) continue;
      const along = ((u.x - o.x) * d.x + (u.z - o.z) * d.z) / (flat * flat), y = o.y + d.y * along;
      if (y < -0.2 || y > world.tuning.units[u.kind].height) continue;
      const x = o.x + d.x * along, z = o.z + d.z * along, off = Math.hypot(x - u.x, z - u.z);
      if (off < u.radius * 1.15 && along < nearest) { nearest = along; this.aim.x = x; this.aim.z = z; this.onTarget = true; }
    }
    this.yaw = yawOf(this.aim.x - p.x, this.aim.z - p.z);
    // Screen position rather than world position, or the camera would chase its own movement.
    const len = Math.hypot(pointer.x, pointer.y), k = len > 0.85 ? 1 / len : 1 / 0.85;
    this.look.x = pointer.x * k; this.look.z = -pointer.y * k;
  }

  private fromStick(dt: number, world: World, p: Vec2): void {
    const t = world.tuning.input, { aim, move } = this.input;
    const targets = world.units.filter((u) => u.state === 'active' && world.player && world.hostile(world.player, u) && this.visible(world, p, u));
    const mag = clamp(aim.mag, 0, 1);
    const pre = assistAim(p, this.yaw, targets, t.assist);
    if (mag > 0) {
      const rate = t.assist.aimRate * (pre.onTarget ? 1 - t.assist.slowdown * t.assist.strength : 1);
      this.yaw = lerpAngle(this.yaw, yawOf(aim.x, aim.y), 1 - Math.exp(-rate * dt));
    } else if (move.mag > 0.2 && !this.input.isHeld('fire') && !this.input.isHeld('focus')) {
      this.yaw = lerpAngle(this.yaw, yawOf(move.x, move.y), 1 - Math.exp(-10 * dt));
    }
    const a = assistAim(p, this.yaw, targets, t.assist), dx = Math.sin(a.yaw), dz = Math.cos(a.yaw);
    let reach = rayWalls(p.x, p.z, dx, dz, world.boxes, world.tuning.units.muzzleHeight, lerp(t.stickAimMin, t.stickAimMax, mag || 0.5));
    this.onTarget = false;
    let best = Infinity;
    for (const u of targets) {
      const d = rayCircle(p.x, p.z, dx, dz, u, u.radius);
      if (d < best) { best = d; reach = dist(p, u); this.onTarget = true; }
    }
    this.aim.x = p.x + dx * reach; this.aim.z = p.z + dz * reach;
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
    return {
      moveX: i.move.x, moveZ: i.move.y, aim: { x: this.aim.x, z: this.aim.z },
      fire, focus: i.isHeld('focus'), sprint: i.isHeld('sprint'),
      reload: i.take('reload'), frag: i.take('frag'), interact: i.take('interact'),
    };
  }
}
