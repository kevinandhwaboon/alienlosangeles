import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../assets/humvee.glb?url';
import { lerp } from '../core/math';
import { STEP } from '../core/loop';
import type { Ride } from '../sim/ride';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

const WHEEL = 0.47, TRACK = 0.92, AXLE = 1.65;

/** Draws the Humvee made in Blender (art/humvee.py) and works its wheels, doors and springs. */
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
    model.traverse((o) => { if (o instanceof T.Mesh) { o.castShadow = o.name !== 'glass'; o.receiveShadow = true; } });
    const part = (name: string) => { const o = model.getObjectByName(name); if (!o) throw new Error(`The Humvee has no ${name}`); return o; };
    for (const name of ['body', 'glass', 'door_l', 'door_r', 'tailgate']) this.sprung.add(part(name));
    for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) { const node = part(name); this.root.add(node); this.wheels.push({ node, rest: node.quaternion.clone() }); }
    this.door = this.sprung.getObjectByName('door_r')!; this.gate = this.sprung.getObjectByName('tailgate')!;
  }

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
