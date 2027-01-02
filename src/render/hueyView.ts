import * as T from 'three';
import { lerp, lerpAngle } from '../core/math';
import type { Huey } from '../sim/huey';
import { huey } from '../units/huey';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

/** Draws one helicopter, its blades, its door gunners and the dust it kicks up. Built the first time it flies. */
export class HueyView {
  readonly root = new T.Group();
  private model: ReturnType<typeof huey> | null = null;

  /** Builds it ahead of time, so nobody waits when it arrives. */
  prepare(): void { if (!this.model) { this.root.add((this.model = huey()).root); this.root.rotation.order = 'YXZ'; } }

  update(h: Huey | null, alpha: number, dt: number, fx: Effects, rig: CameraRig): void {
    this.root.visible = h !== null && h.phase !== 'away';
    if (!h || !this.root.visible) return;
    this.prepare();
    const { root } = this, { main, tail, gunners } = this.model!, x = lerp(h.px, h.x, alpha), z = lerp(h.pz, h.z, alpha), yaw = lerpAngle(h.pyaw, h.yaw, alpha);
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
