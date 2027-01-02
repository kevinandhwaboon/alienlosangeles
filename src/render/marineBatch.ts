import * as T from 'three';
import type { MarineModel } from '../units/marine';
import { send } from './upload';

const MAX = 24;

/**
 * Draws every Marine. Two with the same job share their shapes, so a second fire team
 * costs no more draw calls than the first.
 */
export class MarineBatch {
  readonly root = new T.Group();
  private readonly slots = new Map<T.BufferGeometry, { mesh: T.InstancedMesh; n: number }>();
  private readonly models: MarineModel[] = [];
  private readonly view = new T.Frustum();
  private readonly m = new T.Matrix4();
  private readonly around = new T.Sphere(new T.Vector3(), 1.8);

  private slot(o: T.Mesh): { mesh: T.InstancedMesh; n: number } {
    let s = this.slots.get(o.geometry);
    if (!s) {
      const mesh = new T.InstancedMesh(o.geometry, o.material as T.Material, MAX);
      mesh.frustumCulled = false;
      mesh.receiveShadow = o.receiveShadow;
      this.slots.set(o.geometry, (s = { mesh, n: 0 }));
      this.root.add(mesh);
    }
    return s;
  }
  /** Gets everything ready that this one may ever show. */
  prepare(m: MarineModel): void { m.root.traverse((o) => { if (o instanceof T.Mesh && o !== m.ring) this.slot(o); }); }

  /** A posed model, with its matrices up to date. */
  add(m: MarineModel): void { this.models.push(m); }

  private put(o: T.Object3D): void {
    if (!o.visible) return;
    if (o instanceof T.Mesh) { const s = this.slot(o); if (s.n < MAX) s.mesh.setMatrixAt(s.n++, o.matrixWorld); }
    for (const c of o.children) this.put(c);
  }

  /** Once the camera is where it will be for this picture. */
  flush(camera: T.Camera): void {
    camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const s of this.slots.values()) s.n = 0;
    for (const m of this.models) {
      this.around.center.copy(m.root.position).y += 0.9;
      if (this.view.intersectsSphere(this.around)) this.put(m.root);
    }
    this.models.length = 0;
    for (const s of this.slots.values()) { s.mesh.count = s.n; s.mesh.visible = s.n > 0; send(s.n, s.mesh.instanceMatrix); }
  }
}
