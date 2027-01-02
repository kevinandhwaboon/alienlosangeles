import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../assets/huey.glb?url';
import { lerp, lerpAngle } from '../core/math';
import type { Huey } from '../sim/huey';
import { huey } from '../units/huey';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

let model: Promise<T.Object3D> | null = null;
/** Fetched once for both. Asking again after a failure tries again. */
const fetched = () => (model ??= new GLTFLoader().loadAsync(url).then((g) => g.scene, (e) => { model = null; throw e; }));

/** Draws one helicopter, its blades, its door gunners and the dust it kicks up. */
export class HueyView {
  readonly root = new T.Group();
  private model: ReturnType<typeof huey> | null = null;

  /** Has to be done before one arrives. Until then there is nothing to see, but the mission plays on. */
  async load(): Promise<void> {
    const made = huey(await fetched());
    if (this.model) return;
    this.model = made;
    this.root.rotation.order = 'YXZ';
    this.root.add(made.root);
  }

  update(h: Huey | null, alpha: number, dt: number, fx: Effects, rig: CameraRig): void {
    this.root.visible = h !== null && h.phase !== 'away' && this.model !== null;
    if (!h || !this.model || !this.root.visible) return;
    const { root } = this, { main, tail, gunners } = this.model, x = lerp(h.px, h.x, alpha), z = lerp(h.pz, h.z, alpha), yaw = lerpAngle(h.pyaw, h.yaw, alpha);
    if (dt > 0) {
      // It leans the way it is going.
      const along = ((h.x - h.px) * Math.sin(h.yaw) + (h.z - h.pz) * Math.cos(h.yaw)) * 60, pitch = h.phase === 'down' ? 0 : Math.max(-0.22, Math.min(0.22, along * 0.016));
      root.rotation.x += (pitch - root.rotation.x) * (1 - Math.exp(-2.5 * dt));
      main.rotation.y += 23 * dt;
      tail.rotation.x += 41 * dt;
      const near = Math.max(0, 1 - h.y / 11);
      if (near > 0) {
        fx.wash(x, z, near * (h.phase === 'down' ? 0.2 : 0.7), dt);
        if (h.phase !== 'down') rig.addShake(near * dt * 0.9);
      }
    }
    root.position.set(x, lerp(h.py, h.y, alpha), z);
    root.rotation.y = yaw;
    h.gunners.forEach((g, i) => {
      const m = gunners[i]!, w = g.unit.weapon!;
      m.root.rotation.y = lerpAngle(g.unit.pyaw, g.unit.yaw, alpha) - yaw;
      m.flash.visible = w.sinceShot < 0.045;
      m.flash.rotation.z = w.shots * 1.7;
    });
  }

  /** Where a gunner's shots leave the barrel, or null when that is not one of ours. */
  muzzle(h: Huey | null, id: number, out: T.Vector3): T.Vector3 | null {
    const i = h?.gunners.findIndex((g) => g.unit.id === id) ?? -1;
    return i < 0 || !this.model ? null : this.model.gunners[i]!.flash.getWorldPosition(out);
  }
}
