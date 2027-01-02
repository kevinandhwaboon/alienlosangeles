import * as T from 'three';
import { send } from './upload';

const MAX = 1400;

/**
 * Unit shadows from simple stand-ins: one eight-sided drum per body part, all in one draw.
 * At this camera height nobody can tell, and it halves what the units cost.
 */
export class UnitShadows {
  readonly mesh: T.InstancedMesh;
  private readonly fits = new WeakMap<T.BufferGeometry, T.Matrix4>();
  private readonly m = new T.Matrix4();
  private n = 0;

  constructor() {
    this.mesh = new T.InstancedMesh(new T.CylinderGeometry(0.5, 0.5, 1, 8), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), MAX);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    // Drawn for the sun only. In the picture itself it cannot be seen, so there it would be thousands of triangles for nothing.
    this.mesh.onBeforeShadow = () => { this.mesh.count = this.n; };
    this.mesh.onBeforeRender = () => { this.mesh.count = 0; };
  }

  /** The drum that fills a part, along its longest side. Thin bits that stick out are ignored. */
  private fit(g: T.BufferGeometry): T.Matrix4 {
    let f = this.fits.get(g);
    if (f) return f;
    const p = g.attributes.position!, spans = [0, 1, 2].map((k) => {
      const v = Array.from({ length: p.count }, (_, i) => p.getComponent(i, k)).sort((a, b) => a - b);
      const lo = v[Math.floor(v.length * 0.03)]!, hi = v[Math.min(v.length - 1, Math.floor(v.length * 0.97))]!;
      return { mid: (lo + hi) / 2, size: Math.max(0.02, hi - lo) };
    }) as [{ mid: number; size: number }, { mid: number; size: number }, { mid: number; size: number }];
    const [x, y, z] = spans, along = Math.max(x.size, y.size, z.size), turn = new T.Quaternion(), size = new T.Vector3(x.size, y.size, z.size);
    if (along === x.size) { turn.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2); size.set(y.size, x.size, z.size); }
    else if (along === z.size) { turn.setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2); size.set(x.size, z.size, y.size); }
    f = new T.Matrix4().compose(new T.Vector3(x.mid, y.mid, z.mid), turn, size);
    this.fits.set(g, f);
    return f;
  }

  /** Works out the stand-ins ahead of time. It is slow enough to notice when a first alien walks in. */
  prepare(parts: readonly T.BufferGeometry[]): void { for (const p of parts) this.fit(p); }

  begin(): void { this.n = 0; }
  add(world: T.Matrix4, part: T.BufferGeometry): void {
    if (this.n < MAX) this.mesh.setMatrixAt(this.n++, this.m.multiplyMatrices(world, this.fit(part)));
  }
  end(): void { this.mesh.count = this.n; this.mesh.visible = this.n > 0; send(this.n, this.mesh.instanceMatrix); }
}
