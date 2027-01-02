import * as T from 'three';
import type { Tuning } from '../data';
import type { Box } from '../sim/collision';

export type Spent = 'brass' | 'hull' | 'box' | 'belt';
interface Piece { i: number; born: number; kind: Spent; size: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; q: T.Quaternion; spin: T.Vector3; gone: number }

/** Size in metres and colour. Shells are drawn a little large, or they would vanish at this distance. */
const LOOK: Record<Spent, { size: [number, number, number]; color: number }> = {
  brass: { size: [0.026, 0.026, 0.085], color: 0xb08a45 },
  hull: { size: [0.036, 0.036, 0.1], color: 0x5f7a4a },
  box: { size: [0.04, 0.2, 0.075], color: 0x62675f },
  belt: { size: [0.13, 0.15, 0.16], color: 0x5c6342 },
};
const Y = new T.Vector3(0, 1, 0);

/** One fixed pool of things that fall, bounce and lie there. Once still, a piece costs nothing but its triangles. The oldest makes room for the newest. */
class Pile {
  readonly mesh: T.InstancedMesh;
  private readonly pieces: (Piece | null)[];
  private readonly moving = new Set<Piece>();
  private next = 0;
  private oldest = 0;
  private readonly m = new T.Matrix4();
  private readonly p = new T.Vector3();
  private readonly s = new T.Vector3();
  private readonly turn = new T.Quaternion();
  private readonly tint = new T.Color();

  constructor(geometry: T.BufferGeometry, private readonly max: number) {
    this.mesh = new T.InstancedMesh(geometry, new T.MeshLambertMaterial(), max);
    this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.pieces = new Array<Piece | null>(max).fill(null);
    this.clear();
  }

  get count(): number { return this.mesh.count; }

  clear(): void { this.pieces.fill(null); this.moving.clear(); this.next = this.oldest = 0; this.mesh.count = 0; this.mesh.visible = false; }

  drop(kind: Spent, size: number, now: number, at: T.Vector3, v: T.Vector3, q: T.Quaternion, spin: number): void {
    const i = this.next, old = this.pieces[i];
    if (old) { this.moving.delete(old); if (old.gone === 0) this.oldest = (i + 1) % this.max; }
    const any = () => (Math.random() - 0.5) * 2 * spin;
    const piece: Piece = { i, born: now, kind, size, x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z, q: q.clone(), spin: new T.Vector3(any(), any(), any()), gone: 0 };
    this.pieces[i] = piece;
    this.moving.add(piece);
    this.next = (i + 1) % this.max;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.visible = true;
    this.mesh.setColorAt(i, this.tint.set(LOOK[kind].color).multiplyScalar(0.85 + Math.random() * 0.3));
    this.mesh.instanceColor!.addUpdateRange(i * 3, 3);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number, now: number, seconds: number, fade: number, boxes: readonly Box[]): void {
    // Pieces are in the order they fell, so only the oldest needs a look.
    for (let p = this.pieces[this.oldest]; p && p.gone === 0 && now - p.born > seconds; p = this.pieces[this.oldest]) { p.gone = 1e-6; this.moving.add(p); this.oldest = (this.oldest + 1) % this.max; }
    for (const p of this.moving) {
      if (p.gone > 0) p.gone = Math.min(1, p.gone + dt / fade);
      else if (this.fall(p, dt, boxes)) this.moving.delete(p);
      if (p.gone >= 1) { this.moving.delete(p); this.pieces[p.i] = null; }
      const [w, h, d] = LOOK[p.kind].size, k = p.size * (1 - p.gone);
      this.mesh.setMatrixAt(p.i, this.m.compose(this.p.set(p.x, p.y, p.z), p.q, this.s.set(w * k, h * k, d * k)));
      this.mesh.instanceMatrix.addUpdateRange(p.i * 16, 16);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** One frame of falling. True once it lies still. */
  private fall(p: Piece, dt: number, boxes: readonly Box[]): boolean {
    const [w, h] = LOOK[p.kind].size, rest = Math.min(w, h) * p.size * 0.5;
    p.vy -= 9.8 * dt;
    const x = p.x + p.vx * dt, z = p.z + p.vz * dt;
    p.y += p.vy * dt;
    let floor = 0;
    for (const b of boxes) {
      const dx = Math.abs(x - b.x) - b.w / 2, dz = Math.abs(z - b.z) - b.d / 2;
      if (dx > 0 || dz > 0) continue;
      // It lands on top of low things and bounces off the sides of tall ones.
      if (p.y >= b.h - 0.15) floor = Math.max(floor, b.h);
      else if (Math.abs(p.z - b.z) > b.d / 2) p.vz *= -0.4;
      else p.vx *= -0.4;
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
    const len = p.spin.length();
    if (len > 0.01) p.q.premultiply(this.turn.setFromAxisAngle(this.p.copy(p.spin).divideScalar(len), len * dt));
    if (p.y > floor + rest) return false;
    p.y = floor + rest;
    if (p.vy < -0.9) { p.vy *= -0.32; p.vx *= 0.55; p.vz *= 0.55; p.spin.multiplyScalar(0.6); return false; }
    // Flat on its side, whichever way it ended up pointing.
    p.q.setFromAxisAngle(Y, Math.random() * Math.PI * 2);
    if (w < h) p.q.multiply(this.turn.setFromAxisAngle(Y.clone().set(0, 0, 1), Math.PI / 2));
    return true;
  }
}

/** Spent shells and empty magazines, left where they fall. */
export class Litter {
  readonly root = new T.Group();
  private readonly shells: Pile;
  private readonly magazines: Pile;
  private now = 0;
  private readonly p = new T.Vector3();
  private readonly v = new T.Vector3();
  private readonly q = new T.Quaternion();

  constructor(private readonly tuning: Tuning) {
    const t = tuning.units.litter;
    this.shells = new Pile(new T.CylinderGeometry(0.5, 0.5, 1, 5, 1).rotateX(Math.PI / 2), t.shells);
    this.magazines = new Pile(new T.BoxGeometry(1, 1, 1), t.magazines);
    this.root.add(this.shells.mesh, this.magazines.mesh);
  }

  get counts(): { shells: number; magazines: number } { return { shells: this.shells.count, magazines: this.magazines.count }; }

  clear(): void { this.shells.clear(); this.magazines.clear(); }

  /** Out of the right-hand side of a weapon. */
  shell(kind: 'brass' | 'hull', size: number, port: T.Object3D, yaw: number): void {
    const right = 1.5 + Math.random(), back = 0.2 + Math.random() * 0.7;
    port.getWorldPosition(this.p);
    port.getWorldQuaternion(this.q);
    this.v.set(-Math.cos(yaw) * right - Math.sin(yaw) * back, 1.5 + Math.random() * 0.9, Math.sin(yaw) * right - Math.cos(yaw) * back);
    this.shells.drop(kind, size, this.now, this.p, this.v, this.q, 22);
  }

  magazine(kind: 'box' | 'belt', size: number, from: T.Object3D, vx: number, vz: number): void {
    from.getWorldPosition(this.p);
    from.getWorldQuaternion(this.q);
    this.magazines.drop(kind, size, this.now, this.p, this.v.set(vx * 0.6 + (Math.random() - 0.5) * 0.5, -0.4, vz * 0.6 + (Math.random() - 0.5) * 0.5), this.q, 5);
  }

  update(dt: number, boxes: readonly Box[]): void {
    const t = this.tuning.units.litter;
    this.now += dt;
    for (const pile of [this.shells, this.magazines]) pile.update(dt, this.now, t.seconds, t.fadeSeconds, boxes);
  }
}
