import * as T from 'three';
import { lerp, type Vec2 } from '../core/math';

const DOTS = 26, PALE = new T.Color(0xf2eadb);

/** The path a grenade will take, as a line of dots from the hand to where it first touches down. */
export class ThrowArc {
  readonly mesh = new T.InstancedMesh(new T.SphereGeometry(0.075, 8, 6), new T.MeshBasicMaterial({ color: PALE, transparent: true, opacity: 0.95, fog: false }), DOTS);
  private readonly m = new T.Matrix4();

  constructor() { this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; }

  hide(): void { this.mesh.visible = false; }
  /** The same curve the rules fly it along, with the near end eased onto the throwing hand. */
  show(from: Vec2, land: Vec2, floor: number, hand: T.Vector3, releaseHeight: number, arcHeight: number, time: number): void {
    const drift = (time * 1.6) % 1;
    for (let i = 0; i < DOTS; i++) {
      const k = (i + drift) / DOTS, pull = (1 - k) ** 2, size = 0.7 + 0.5 * k;
      const x = lerp(from.x, land.x, k), z = lerp(from.z, land.z, k), y = lerp(releaseHeight, floor + 0.1, k) + arcHeight * 4 * k * (1 - k);
      this.m.makeScale(size, size, size).setPosition(x + (hand.x - from.x) * pull, y + (hand.y - releaseHeight) * pull, z + (hand.z - from.z) * pull);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = true;
  }
}
