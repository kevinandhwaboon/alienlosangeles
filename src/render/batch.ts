import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Collects coloured boxes and cylinders, then merges them into one draw. Lambert, because the street fills the screen and nothing on it shines. */
export class Batch {
  private parts: T.BufferGeometry[] = [];
  /** `lean` rounds every edge with fewer triangles, for places where a hundred cars are in the picture. */
  constructor(private readonly lean = false) {}
  /** Set while building something in its own space, to put it in the world turned and moved. */
  private frame: T.Matrix4 | null = null;
  private put(g: T.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1)));
    if (this.frame) geo.applyMatrix4(this.frame);
    const n = geo.attributes.position!.count, c = new T.Color(color), co = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) co.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new T.BufferAttribute(co, 3));
    geo.deleteAttribute('uv');
    this.parts.push(geo);
  }
  box(color: number, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    this.put(new T.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
    return this;
  }
  soft(color: number, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.08, rx = 0, ry = 0, rz = 0): this {
    // An edge this small is under a pixel wide.
    if (this.lean && r <= 0.05) return this.box(color, w, h, d, x, y, z, rx, ry, rz);
    this.put(new RoundedBoxGeometry(w, h, d, this.lean ? 1 : 2, Math.min(r, Math.min(w, h, d) * 0.45)), color, x, y, z, rx, ry, rz);
    return this;
  }
  /** Like soft, with a quarter of the triangles. For things there are many of. */
  lump(color: number, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.08, rx = 0, ry = 0, rz = 0): this {
    this.put(new RoundedBoxGeometry(w, h, d, 1, Math.min(r, Math.min(w, h, d) * 0.45)), color, x, y, z, rx, ry, rz);
    return this;
  }
  /** A filled sack, lying along x. */
  sack(color: number, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    this.put(new T.LatheGeometry([[0, -0.5], [0.36, -0.47], [0.5, -0.3], [0.5, 0.3], [0.36, 0.47], [0, 0.5]].map(([r, t]) => new T.Vector2(r, t)), 7).rotateZ(Math.PI / 2).scale(w, h * 1.06, d * 1.06), color, x, y, z, rx, ry, rz);
    return this;
  }
  cyl(color: number, r1: number, r2: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, n = 12): this {
    this.put(new T.CylinderGeometry(r1, r2, h, this.lean ? Math.max(6, Math.round(n * 0.65)) : n), color, x, y, z, rx, ry, rz);
    return this;
  }
  blob(color: number, r: number, x: number, y: number, z: number, squash = 0.8): this {
    this.put(new T.IcosahedronGeometry(r, 1).scale(1, squash, 1), color, x, y, z);
    return this;
  }
  /** Builds something around its own origin, then sets it down at x, z with a turn. */
  within(x: number, z: number, turn: number, build: (b: Batch) => void, y = 0): this {
    this.frame = new T.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    build(this);
    this.frame = null;
    return this;
  }
  get empty(): boolean { return this.parts.length === 0; }
  mesh(o: T.MeshLambertMaterialParameters = {}): T.Mesh<T.BufferGeometry, T.MeshLambertMaterial> {
    const m = new T.Mesh(mergeGeometries(this.parts), new T.MeshLambertMaterial({ vertexColors: true, ...o }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

export const shade = (color: number, k: number) => new T.Color(color).multiplyScalar(k).getHex();
/** Cosmetic noise that is the same on every load. */
export const noise = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
