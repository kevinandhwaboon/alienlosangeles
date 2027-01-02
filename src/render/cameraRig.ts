import * as T from 'three';
import { clamp, lerp, rad, type Vec2 } from '../core/math';
import type { Tuning } from '../data';

/** The angled follow camera. It never rotates. */
export class CameraRig {
  readonly focus = new T.Vector3();
  private readonly ahead = { x: 0, z: 0 };
  /** Where the followed unit last was. The camera stays there once it is gone. */
  private last: Vec2 = { x: 0, z: 0 };
  private shake = 0;
  /** How far the camera has backed off to fit a long throw, 0 to 1. */
  private back = 0;
  shakeEnabled = true;
  /** Its distance against the usual one: nearer on a vehicle ride, further off as the helicopters leave. */
  private zoom = 1;

  /** Somewhere to look instead of at the player, for the story. */
  shot: { x: number; z: number; distance: number; pitchDeg: number; haze?: number } | null = null;
  /** How far it has swung over to that, 0 to 1, and the last place it was shown. */
  lean = 0;
  private held: NonNullable<CameraRig['shot']> | null = null;

  /** How much further than usual it sees through the haze. */
  get clear(): number { return 1 + this.lean * (this.held?.haze ?? this.tuning.camera.shotHaze); }

  constructor(private readonly camera: T.PerspectiveCamera, private readonly tuning: Tuning) {}

  addShake(amount: number): void { this.shake = Math.min(1, this.shake + amount); }

  /** `look` is the aim direction with length 0 to 1. `throwAt` is where a held grenade would land, which has to stay in view. */
  update(dt: number, target: Vec2 | null, look: Vec2, focusAim: boolean, snap = false, throwAt: Vec2 | null = null, zoom = 1): void {
    this.zoom += (zoom - this.zoom) * (snap ? 1 : 1 - Math.exp((-3 * dt) / this.tuning.camera.rideSeconds));
    if (target) this.last = { x: target.x, z: target.z };
    else { target = this.last; look = { x: 0, z: 0 }; }
    const c = this.tuning.camera, reach = focusAim ? c.focusLookAhead : c.lookAhead;
    const k = snap ? 1 : 1 - Math.exp((-3 * dt) / c.smoothSeconds);
    const len = Math.hypot(look.x, look.z), n = (len > 1 ? 1 / len : 1) * reach;
    let x = look.x * n, z = look.z * n;
    if (throwAt) {
      const tx = (throwAt.x - target.x) * c.throwLookAhead, tz = (throwAt.z - target.z) * c.throwLookAhead;
      if (Math.hypot(tx, tz) > Math.hypot(x, z)) { x = tx; z = tz; }
    }
    const far = throwAt ? clamp(Math.hypot(throwAt.x - target.x, throwAt.z - target.z) / this.tuning.units.throwing.maxThrow, 0, 1) : 0;
    this.back += (far - this.back) * k;
    this.ahead.x += (x - this.ahead.x) * k;
    this.ahead.z += (z - this.ahead.z) * k;
    this.focus.set(target.x + this.ahead.x, 0, target.z + this.ahead.z);

    this.shake *= Math.exp(-c.shakeDecay * dt);
    const s = this.shakeEnabled ? this.shake * this.shake : 0, t = performance.now() / 1000;
    if (this.shot) this.held = { ...this.shot };
    const swing = (snap && this.shot ? 1 : 0) || (1 - Math.exp((-3 * dt) / c.shotSeconds));
    this.lean += ((this.shot ? 1 : 0) - this.lean) * swing;
    if (!this.shot && this.lean < 0.002) this.lean = 0;
    const g = this.held, q = g ? this.lean : 0;
    if (g) this.focus.set(lerp(this.focus.x, g.x, q), 0, lerp(this.focus.z, g.z, q));
    const pitch = lerp(rad(clamp(c.pitchDeg, 20, 89)), rad(g?.pitchDeg ?? 0), q), cam = this.camera, away = lerp(c.distance * (1 + c.throwPullBack * this.back) * this.zoom, g?.distance ?? 0, q);
    cam.position.set(this.focus.x, away * Math.sin(pitch), this.focus.z + away * Math.cos(pitch));
    cam.lookAt(this.focus);
    cam.position.x += Math.sin(t * 71) * s * 0.6;
    cam.position.y += Math.sin(t * 83 + 1) * s * 0.6;
    if (cam.fov !== c.fovDeg) { cam.fov = c.fovDeg; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
