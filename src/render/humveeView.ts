import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../assets/humvee.glb?url';
import { lerp } from '../core/math';
import { STEP } from '../core/loop';
import type { Ride } from '../sim/ride';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

/** Its own shadow material. The shared one would only notice the Humvee's texture once play had started. */
const SHADOW = new T.MeshDepthMaterial();
const WHEEL = 0.47, TRACK = 0.92, AXLE = 1.65;

/** Draws the Humvee made in Blender (art/humvee.py) and works its wheels, doors and springs. */
/** Two boxes that fit inside a parked one and cast its shadow. Nobody can tell, and its real parts would cost as much again as the vehicle. */
function standIn(): T.Group {
  const g = new T.Group(), unseen = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const [w, h, d, y, z] of [[1.9, 0.75, 4.3, 0.85, 0], [1.75, 0.75, 1.5, 1.45, 0.2]] as const) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d).translate(0, y, z), unseen);
    m.castShadow = true; m.name = 'shade';
    g.add(m);
  }
  return g;
}

export class HumveeView {
  readonly root = new T.Group();
  /** Everything on the springs. The wheels stay on the road. */
  private readonly sprung = new T.Group();
  private readonly wheels: { node: T.Object3D; rest: T.Quaternion }[] = [];
  private door: T.Object3D | null = null;
  private gate: T.Object3D | null = null;
  private readonly spin = new T.Quaternion();
  private readonly across = new T.Vector3(1, 0, 0);
  private rolled = 0;
  private speed = 0;
  private pitch = 0;
  private dive = 0;

  constructor() { this.root.visible = false; this.root.add(this.sprung); }

  async load(): Promise<void> {
    const model = (await new GLTFLoader().loadAsync(url)).scene;
    model.updateMatrixWorld(true);
    model.traverse((o) => { if (o instanceof T.Mesh) { o.castShadow = o.name !== 'glass'; o.receiveShadow = true; o.customDepthMaterial = SHADOW; } });
    const part = (name: string) => { const o = model.getObjectByName(name); if (!o) throw new Error(`The Humvee has no ${name}`); return o; };
    for (const name of ['body', 'glass', 'door_l', 'door_r', 'tailgate']) this.sprung.add(part(name));
    for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) { const node = part(name); this.root.add(node); this.wheels.push({ node, rest: node.quaternion.clone() }); }
    this.door = this.sprung.getObjectByName('door_r')!; this.gate = this.sprung.getObjectByName('tailgate')!;
    this.park(this.posts);
  }

  /** More of them, standing still with the doors shut. Call once it has loaded, or again to move them. */
  park(at: readonly { x: number; z: number; yaw: number }[]): void {
    this.posts = at;
    if (!this.gate) return;
    // Always one, even if it stays hidden, so the graphics card has met it before play.
    while (this.stood.length < Math.max(1, at.length)) { const o = new T.Group(); o.add(...this.root.children.map((c) => c.clone()), standIn()); o.traverse((c) => { if (c.name !== 'shade') c.castShadow = false; }); this.stood.push(o); this.yard.add(o); }
    this.stood.forEach((o, i) => { const p = at[i]; o.visible = p !== undefined; if (p) { o.position.set(p.x, 0, p.z); o.rotation.y = p.yaw; } });
  }
  /** The ones that stand still. */
  readonly yard = new T.Group();
  private posts: readonly { x: number; z: number; yaw: number }[] = [];
  private readonly stood: T.Group[] = [];

  update(r: Ride | null, alpha: number, simDt: number, fx: Effects, rig: CameraRig): void {
    this.root.visible = r !== null && r.phase !== 'gone' && this.gate !== null;
    if (!r || !this.root.visible) { this.speed = this.pitch = this.dive = 0; return; }
    const x = lerp(r.px, r.x, alpha), z = lerp(r.pz, r.z, alpha);
    this.root.position.set(x, 0, z);
    this.root.rotation.y = r.yaw;
    if (simDt > 0) {
      const v = r.moving ? r.speed : 0, pull = Math.max(-9, Math.min(9, (v - this.speed) / simDt));
      this.speed = v;
      this.rolled += (v * simDt) / WHEEL;
      // Braking dips the nose, and it rocks back once it has stopped.
      for (let left = Math.min(simDt, 0.1); left > 0; left -= STEP) {
        this.dive += (-pull * 0.35 - this.pitch * 95 - this.dive * 8) * STEP;
        this.pitch += this.dive * STEP;
      }
      const pace = Math.abs(v) / 10;
      if (pace > 0.1) for (const s of [-1, 1]) fx.roadDust(x + s * TRACK, z + AXLE * Math.sign(v), pace, simDt);
      if (pace > 0.1) rig.addShake(pace * simDt * 0.5);
    }
    const bump = Math.sin(this.rolled * 1.7) * 0.008 * Math.min(1, Math.abs(this.speed) / 5);
    this.sprung.rotation.x = -this.pitch;
    this.sprung.position.y = bump;
    this.spin.setFromAxisAngle(this.across, this.rolled);
    for (const w of this.wheels) w.node.quaternion.copy(this.spin).multiply(w.rest);
    this.door!.rotation.y = r.door * 1.15;
    this.gate!.rotation.x = -r.gate * 1.75;
  }
}
