import * as T from 'three';
import type { Huey } from '../sim/lastStop';
import { huey } from '../units/huey';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

/** Draws the helicopter, its spinning blades and the dust it kicks up. Built the first time one flies. */
export class HueyView {
  readonly root = new T.Group();
  private model: ReturnType<typeof huey> | null = null;
  private lastX = 0;
  private lastZ = 0;

  /** Builds it ahead of time, so nobody waits when it arrives. */
  prepare(): void { if (!this.model) this.root.add((this.model = huey()).root); }

  update(h: Huey | null, dt: number, fx: Effects, rig: CameraRig): void {
    this.root.visible = h !== null && h.phase !== 'away';
    if (!h || !this.root.visible) return;
    this.prepare();
    const { root, main, tail } = this.model!;
    if (dt > 0) {
      // It leans the way it is going.
      const vx = (h.x - this.lastX) / dt, vz = (h.z - this.lastZ) / dt, along = vx * Math.sin(h.yaw) + vz * Math.cos(h.yaw), k = 1 - Math.exp(-2.5 * dt);
      const pitch = h.phase === 'down' || Math.abs(along) > 60 ? 0 : Math.max(-0.22, Math.min(0.22, along * 0.016));
      root.rotation.x += (pitch - root.rotation.x) * k;
      this.lastX = h.x; this.lastZ = h.z;
      main.rotation.y += 23 * dt;
      tail.rotation.x += 41 * dt;
      const near = Math.max(0, 1 - h.y / 11);
      if (near > 0) {
        fx.wash(h.x, h.z, near * (h.phase === 'down' ? 0.35 : 1), dt);
        if (h.phase !== 'down') rig.addShake(near * dt * 1.4);
      }
    }
    root.rotation.order = 'YXZ';
    root.position.set(h.x, h.y + (h.phase === 'down' ? 0 : 0.02), h.z);
    root.rotation.y = h.yaw;
  }
}
