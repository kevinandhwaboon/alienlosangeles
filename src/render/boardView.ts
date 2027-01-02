import * as T from 'three';
import type { BoardPlan } from '../levels/types';
import type { Board } from '../sim/boards';
import { Batch } from './batch';
import { send } from './upload';

const EDGE = 0xf1e6c8, CHAR = 0x3a4046, HOT = 0xff5a2b, BLUE = 0x3f82c9, BACK = 0x8d7755;

/** What the squad trains on: the split head, the heavy left shoulder, and a ring to aim for. */
const foe = () => {
  const b = new Batch(true);
  for (const [c, z, k] of [[BACK, -0.035, 0.1], [EDGE, 0, 0.1], [CHAR, 0.035, 0]] as const)
    b.box(c, 0.66 + k, 1.1 + k, 0.05, 0, 0.72, z).box(c, 1 + k, 0.36 + k, 0.05, 0.04, 1.22, z).box(c, 0.24 + k, 0.62 + k, 0.05, -0.17, 1.7, z, 0, 0, 0.12).box(c, 0.2 + k, 0.44 + k, 0.05, 0.15, 1.6, z, 0, 0, -0.1);
  return b.cyl(HOT, 0.25, 0.25, 0.03, 0, 1.02, 0.075, Math.PI / 2, 0, 0, 20).cyl(EDGE, 0.15, 0.15, 0.03, 0, 1.02, 0.085, Math.PI / 2, 0, 0, 20).cyl(HOT, 0.07, 0.07, 0.03, 0, 1.02, 0.095, Math.PI / 2, 0, 0, 14);
};
/** Somebody out for a walk, in blue, with a bag. */
const friend = () => {
  const b = new Batch(true);
  for (const [c, z, k] of [[BACK, -0.035, 0.1], [0xffffff, 0, 0.1], [BLUE, 0.035, 0]] as const)
    b.box(c, 0.2 + k, 0.66 + k, 0.05, -0.15, 0.36, z).box(c, 0.2 + k, 0.66 + k, 0.05, 0.15, 0.36, z).box(c, 0.56 + k, 0.76 + k, 0.05, 0, 1.02, z).box(c, 0.15 + k, 0.66 + k, 0.05, -0.38, 1.02, z, 0, 0, -0.16).box(c, 0.15 + k, 0.66 + k, 0.05, 0.38, 1.02, z, 0, 0, 0.16).cyl(c, 0.19 + k / 2, 0.19 + k / 2, 0.05, 0, 1.66, z, Math.PI / 2, 0, 0, 20);
  return b.box(0xffffff, 0.34, 0.1, 0.03, 0, 1.1, 0.07).box(0xffffff, 0.1, 0.34, 0.03, 0, 1.1, 0.07);
};

/** Every board on the range, in two draw calls, and the steel they stand on. */
export class BoardView {
  readonly root = new T.Group();
  private readonly kinds: { mesh: T.InstancedMesh; plans: { i: number; plan: BoardPlan }[] }[];
  private readonly m = new T.Matrix4();
  private readonly p = new T.Vector3();
  private readonly q = new T.Quaternion();
  private readonly e = new T.Euler();
  /** Larger than life, because they are seen from above. */
  private readonly size = new T.Vector3(1.12, 1.12, 1.12);

  constructor(plans: readonly BoardPlan[]) {
    const steel = new Batch(true);
    for (const { x, z, yaw, to } of plans) {
      if (to) { const long = Math.hypot(to.x - x, to.z - z); steel.within((x + to.x) / 2, (z + to.z) / 2, Math.atan2(to.x - x, to.z - z), (k) => k.box(0x4a4e50, 0.1, 0.06, long + 0.8, -0.18, 0.03, 0).box(0x4a4e50, 0.1, 0.06, long + 0.8, 0.18, 0.03, 0)); }
      else steel.within(x, z, yaw, (k) => k.box(0x3c4042, 1, 0.1, 0.22, 0, 0.05, 0.16));
    }
    this.root.add(steel.mesh());
    const all = plans.map((plan, i) => ({ i, plan }));
    this.kinds = [{ shape: foe(), plans: all.filter((o) => !o.plan.friendly) }, { shape: friend(), plans: all.filter((o) => o.plan.friendly) }].filter((k) => k.plans.length).map(({ shape, plans: list }) => {
      const src = shape.mesh(), mesh = new T.InstancedMesh(src.geometry, src.material, list.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return { mesh, plans: list };
    });
    this.update([], 1);
  }

  update(boards: readonly Board[], alpha: number): void {
    for (const { mesh, plans } of this.kinds) {
      plans.forEach(({ i, plan }, n) => {
        const b = boards[i], k = b ? b.was + (b.rise - b.was) * alpha : 0, s = k * k * (3 - 2 * k);
        // Face down in the dirt until it is wanted, so nobody mistakes it for one that is up. Up, it leans away a little, which shows more of it to the camera.
        this.p.set(b ? b.px + (b.x - b.px) * alpha : plan.x, 0.1, b ? b.pz + (b.z - b.pz) * alpha : plan.z);
        mesh.setMatrixAt(n, this.m.compose(this.p, this.q.setFromEuler(this.e.set(Math.PI / 2 - s * (Math.PI / 2 + 0.3), plan.yaw, 0, 'YXZ')), this.size));
      });
      send(plans.length, mesh.instanceMatrix);
    }
  }
}
