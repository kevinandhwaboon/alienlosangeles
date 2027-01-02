import * as T from 'three';
import { clamp, lerp, lerpAngle, type Vec2 } from '../core/math';
import type { Tuning } from '../data';
import type { Breakwater } from '../sim/breakwater';
import type { Mortar } from '../sim/mortar';
import type { Train } from '../sim/train';
import { Batch, noise, shade } from './batch';
import type { CameraRig } from './cameraRig';
import type { Effects } from './effects';

/** What High Tide has besides people and aliens. The mission itself fits. */
export interface TideScene {
  readonly mortars: readonly Mortar[];
  readonly breakwater: Breakwater | null;
  readonly train: Train | null;
  /** Its lamps are on. */
  readonly lit: boolean;
  /** How much of the operator's panel has come on, 0 to 1. */
  readonly power: number;
  readonly root: (Vec2 & { grown: number }) | null;
  readonly jammed: boolean;
  /** Where the story wants the camera. */
  readonly shot: { x: number; z: number; distance: number; pitchDeg: number } | null;
}

const SHELL = 0xd9d3c4, DARK = 0x37322d, AMBER = 0xffa03a;
type Solid = T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
/** Amber light that does not care about the sun. */
const glow = (g: T.BufferGeometry) => new T.Mesh(g, new T.MeshBasicMaterial({ color: AMBER, fog: false }));

/** The rooted gun: three bent roots, a cradle, and a throat of stacked shell rings. */
class MortarModel {
  readonly root = new T.Group();
  private readonly barrel = new T.Group();
  private readonly light = glow(new T.TorusGeometry(0.2, 0.05, 6, 16));
  constructor() {
    const feet = new Batch(), tube = new Batch();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI;
      // Each leg comes up out of the ground, bends, and holds the cradle.
      for (const [r, y, tilt, len, w] of [[1.05, 0.2, 1.15, 0.75, 0.1], [0.62, 0.52, 0.72, 0.75, 0.13], [0.26, 0.86, 0.3, 0.55, 0.15]] as const) feet.cyl(i % 2 ? DARK : 0x443d36, w * 0.8, w, len, Math.sin(a) * r, y, Math.cos(a) * r, -tilt, a, 0, 7);
      for (let k = 0; k < 3; k++) feet.cyl(DARK, 0.02, 0.07, 0.6, Math.sin(a + (k - 1) * 0.5) * 1.45, 0.05, Math.cos(a + (k - 1) * 0.5) * 1.45, -1.4, a + (k - 1) * 0.5, 0, 5);
    }
    feet.blob(0x4a433b, 0.32, 0, 0.95, 0, 0.8).blob(SHELL, 0.2, 0, 0.72, -0.4, 0.7);
    for (let i = 0; i < 6; i++) tube.cyl(shade(SHELL, i % 2 ? 0.86 : 1.03), 0.26 - i * 0.012, 0.3 - i * 0.012, 0.26, 0, 0.1 + i * 0.23, 0, 0, 0, 0, 12);
    tube.cyl(0x1d1a17, 0.15, 0.15, 0.02, 0, 1.4, 0, 0, 0, 0, 12).cyl(DARK, 0.05, 0.05, 1.1, 0.26, 0.55, 0.05, 0, 0, 0.08, 6).cyl(DARK, 0.05, 0.05, 1.1, -0.26, 0.55, 0.05, 0, 0, -0.08, 6);
    this.light.rotation.x = Math.PI / 2;
    this.light.position.y = 1.4;
    this.barrel.add(tube.mesh(), this.light);
    this.barrel.position.y = 0.86;
    this.root.add(feet.mesh(), this.barrel);
    this.root.visible = false;
  }
  update(m: Mortar | undefined): void {
    this.root.visible = m !== undefined && m.grown > 0.02;
    if (!m || !this.root.visible) return;
    const g = m.grown, kick = Math.exp(-m.since * 7);
    this.root.position.set(m.x, (g - 1) * 0.7, m.z);
    this.root.rotation.y = m.yaw;
    this.root.scale.set(0.5 + g * 0.5, g, 0.5 + g * 0.5);
    this.barrel.rotation.x = 0.3 + (1 - g) * 0.9;
    this.barrel.position.y = 0.86 - kick * 0.16;
    // It brightens as the next shell is fed in.
    const next = m.phase === 'fire' ? clamp(1 - m.wait / 1.1, 0, 1) : 0;
    this.light.material.color.setHex(AMBER).multiplyScalar(0.25 + next * 2 + kick * 3);
  }
}

/** A slab of shell plates on two rows of root-like legs, with one long slit across its bow. */
class BreakwaterModel {
  readonly root = new T.Group();
  private readonly legs: T.InstancedMesh;
  private readonly slit: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  private readonly seams: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  private readonly m = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly e = new T.Euler();
  private readonly p = new T.Vector3();
  private readonly s = new T.Vector3(1, 1, 1);
  private static readonly ROW = 5;
  constructor(t: Tuning['hightide']['breakwater']) {
    const b = new Batch(), { length: L, width: W, height: H } = t, rnd = noise(41);
    const plate = 0xa59d8c, gap = 0x24211d;
    // Low and wide, humped in the middle, in plates that overlap like the back of something that lives on the sea floor.
    b.soft(gap, W * 0.74, 1.3, L * 0.9, 0, 1.3, 0, 0.5).soft(gap, W * 0.5, 1.2, L * 0.72, 0, 2.2, -0.2, 0.5);
    const lines: T.BufferGeometry[] = [], n = 6;
    for (let i = 0; i < n; i++) {
      const z = -L / 2 + 1 + i * ((L - 1.9) / (n - 1)), k = Math.sin(((i + 0.9) / (n + 0.7)) * Math.PI), y = 1.25 + k * (H - 2.1), deep = (L / n) * 0.86;
      for (const s of [-1, 1]) {
        // Shoulder, flank and skirt on each side of the spine.
        b.soft(shade(plate, 1.05 - (i % 2) * 0.1), W * 0.3, 0.3, deep, s * W * 0.17, y + 0.42, z, 0.12, -0.1, 0, -s * 0.16);
        b.soft(shade(plate, 0.9 + (i % 2) * 0.08), W * 0.25, 0.32, deep * 0.94, s * W * 0.395, y - 0.02, z - 0.08, 0.13, -0.1, 0, -s * 0.72);
        b.soft(shade(plate, 0.72), 0.26, 0.95, deep * 0.86, s * W * 0.49, y - 0.8, z - 0.12, 0.1, -0.08, 0, -s * 0.12);
        lines.push(new T.BoxGeometry(0.16, 0.1, deep * 0.55).rotateZ(-s * 0.72).translate(s * W * 0.485, y - 0.28, z));
      }
      b.cyl(shade(plate, 1.1), 0, 0.3, 1 + k * 0.5, 0, y + 0.95, z - 0.3, -0.62, 0, 0, 5);
      if (i < n - 1) lines.push(new T.BoxGeometry(W * 0.44, 0.1, 0.14).translate(0, y + 0.3, z + deep * 0.57));
    }
    // The bow: a blunt jaw with the slit across it, wrapped round both corners.
    b.soft(shade(plate, 1.1), W * 0.8, 0.85, 1.5, 0, t.emitter + 0.68, L / 2 - 0.75, 0.3, 0.3).soft(shade(plate, 0.85), W * 0.84, 1.15, 1.5, 0, t.emitter - 0.9, L / 2 - 0.7, 0.3, -0.22).box(gap, W * 0.76, 0.6, 1.2, 0, t.emitter, L / 2 - 0.7);
    for (const s of [-1, 1]) b.soft(shade(plate, 0.95), 0.5, 2.1, 0.7, s * W * 0.42, t.emitter - 0.2, L / 2 - 1.5, 0.2, 0, 0, s * 0.12).cyl(shade(plate, 1.1), 0, 0.26, 1.7, s * W * 0.33, t.emitter - 1.3, L / 2 + 0.5, 1.75, 0, 0, 6);
    // What the sea left on it.
    for (let i = 0; i < 40; i++) { const z = (rnd() - 0.5) * L * 0.8, x = (rnd() - 0.5) * W * 0.8; b.blob(rnd() > 0.5 ? 0x7d7767 : 0x56604a, 0.08 + rnd() * 0.14, x, 1.9 + Math.cos((z / L) * 2.6) * 1.35 - Math.abs(x) * 0.28, z, 0.7); }
    for (let i = 0; i < 18; i++) { const s = i % 2 ? 1 : -1; b.box(0x46512f, 0.09, 0.9 + rnd(), 0.05, s * (W / 2 + 0.05), 0.9 + rnd() * 0.3, -L / 2 + 0.6 + i * 0.5, 0, 0, s * 0.1); }
    this.slit = glow(merge([new T.BoxGeometry(W * 0.74, 0.24, 0.12).translate(0, t.emitter, L / 2 - 0.08), ...[-1, 1].map((s) => new T.BoxGeometry(0.12, 0.24, 1).translate(s * W * 0.385, t.emitter, L / 2 - 0.6))]));
    this.seams = glow(merge(lines));
    // A leg: out of the hull, up over a knee, and down to a point well clear of the body.
    const leg = new Batch();
    leg.cyl(0x443d36, 0.17, 0.27, 1.75, 0.62, 0.42, 0, 0, 0, -1.02, 7).cyl(DARK, 0.09, 0.19, 2.7, 1.72, -0.32, 0, 0, 0, 0.3, 7).cyl(0x1d1a17, 0, 0.1, 0.5, 2.16, -1.68, 0, Math.PI, 0, 0.3, 5).soft(shade(plate, 1), 0.62, 0.3, 0.44, 1.36, 0.92, 0, 0.12, 0, 0, -0.5).soft(shade(plate, 0.86), 0.2, 1, 0.34, 1.72, 0.05, 0, 0.08, 0, 0, 0.3);
    const proto = leg.mesh();
    this.legs = new T.InstancedMesh(proto.geometry, proto.material, BreakwaterModel.ROW * 2);
    this.legs.castShadow = this.legs.receiveShadow = true;
    this.legs.frustumCulled = false;
    this.root.add(b.mesh(), this.slit, this.seams, this.legs);
    this.root.visible = false;
    this.width = W; this.length = L;
  }
  private readonly width: number;
  private readonly length: number;
  update(b: Breakwater | null, alpha: number, time: number): void {
    this.root.visible = b !== null;
    if (!b) return;
    const x = lerp(b.px, b.x, alpha), y = lerp(b.py, b.y, alpha), z = lerp(b.pz, b.z, alpha), heave = Math.sin(b.travel * 3.1) * 0.07;
    this.root.position.set(x, y + heave - Math.exp(-b.since * 4) * 0.12, z);
    this.root.rotation.set(Math.sin(b.travel * 2.3) * 0.012 - (b.phase === 'rise' ? 0.1 * Math.min(1, -y / 3) : 0), lerpAngle(b.pyaw, b.yaw, alpha), 0, 'YXZ');
    const fired = Math.exp(-b.since * 5), pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
    this.slit.material.color.setHex(AMBER).multiplyScalar(0.35 + pulse * 0.15 + b.charge ** 2 * 2.6 + fired * 4);
    this.seams.material.color.setHex(AMBER).multiplyScalar(0.55 + pulse * 0.4 + b.charge * 1.6);
    const n = BreakwaterModel.ROW;
    for (let i = 0; i < n * 2; i++) {
      const s = i < n ? 1 : -1, k = i % n, ph = b.travel * 2.6 + k * 1.9 + (s > 0 ? 0 : Math.PI), lift = Math.max(0, Math.cos(ph)) * 0.3;
      this.p.set(s * (this.width / 2 - 0.9), 1.9 + lift - heave, -this.length / 2 + 1.1 + (k * (this.length - 2.2)) / (n - 1) + Math.sin(ph) * 0.34);
      this.legs.setMatrixAt(i, this.m.compose(this.p, this.q.setFromEuler(this.e.set(0, (s > 0 ? 0 : Math.PI) + Math.sin(ph) * 0.3, lift * 0.5)), this.s));
    }
    this.legs.instanceMatrix.needsUpdate = true;
  }
}

/** Two articulated cars of the E Line, to their real size, with no operator's badge on them. */
class TrainModel {
  readonly root = new T.Group();
  private readonly cars: { shell: Solid; fade: number }[] = [];
  private readonly leaves: T.InstancedMesh<T.BufferGeometry, T.MeshLambertMaterial>[] = [];
  private readonly lamps: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  /** The back end of the second car, whole and after it has been smashed in. */
  private readonly tail: Solid;
  private readonly torn: Solid;
  /** Small lamps on the operator's panel. */
  private readonly panel: T.InstancedMesh<T.BoxGeometry, T.MeshBasicMaterial>;
  private readonly color = new T.Color();
  private readonly m = new T.Matrix4();
  constructor(private readonly t: Tuning['hightide']['train']) {
    const { length: L, gap, width: W } = t.car, top = 2.72, silver = 0xd3d5d1, band = 0x23282b, gold = 0xc9a23c, nose = 0xd8b23e;
    const tail = new Batch(), torn = new Batch();
    for (const [i, x0] of [0, -(L + gap)].entries()) {
      const inside = new Batch(), shell = new Batch();
      // Floor, running gear, and the far wall, which stay solid. Everything between the camera and the people fades.
      inside.box(0x6d7274, L - 0.3, 0.1, W - 0.12, x0, -0.05, 0).box(0x3b3e3f, L - 1.6, 0.42, W * 0.8, x0, -0.34, 0);
      for (const bx of [-L * 0.36, 0, L * 0.36]) { inside.box(0x2d2f30, 2.6, 0.34, W * 0.72, x0 + bx, -0.55, 0); for (const w of [-0.85, 0.85]) for (const s of [-1, 1]) inside.cyl(0x4b4e4f, 0.33, 0.33, 0.12, x0 + bx + w, -0.52, s * 0.72, Math.PI / 2, 0, 0, 12); }
      const north = -W / 2 + 0.05;
      inside.box(silver, L - 1, 0.78, 0.1, x0, 0.39, north).box(band, L - 1, 1.02, 0.06, x0, 1.3, north);
      for (let x = -L / 2 + 1.4; x < L / 2 - 1; x += 1.9) { if (t.doors.some((d) => Math.abs(d - x) < 1.1) || Math.abs(x) < 1) continue; inside.soft(0x4a6a86, 0.95, 0.12, 0.5, x0 + x, 0.46, north + 0.42, 0.04).soft(0x4a6a86, 0.95, 0.6, 0.1, x0 + x, 0.78, north + 0.18, 0.04); }
      for (const d of t.doors) for (const s of [-0.9, 0.9]) inside.cyl(gold, 0.025, 0.025, 2.2, x0 + d + s, 1.1, -0.35, 0, 0, 0, 6);
      const south = W / 2 - 0.05;
      // The near side, in pieces between the doors.
      const edges = [-L / 2 + 0.9, ...t.doors.flatMap((d) => [d - 0.68, d + 0.68]), L / 2 - 1.7];
      for (let k = 0; k < edges.length; k += 2) {
        const a = edges[k]!, c = edges[k + 1]!, w = c - a, m = x0 + (a + c) / 2;
        shell.box(silver, w, 0.78, 0.1, m, 0.39, south).box(band, w, 1.02, 0.08, m, 1.3, south).box(silver, w, 0.62, 0.1, m, 2.12, south).box(gold, w, 0.1, 0.02, m, 0.72, south + 0.06);
        for (let x = a + 1.1; x < c - 0.3; x += 1.6) shell.box(0x3a4247, 0.05, 1, 0.1, x0 + x, 1.3, south);
      }
      for (const d of t.doors) shell.box(silver, 1.36, 0.3, 0.1, x0 + d, 2.28, south).box(0xfff0cc, 0.3, 0.07, 0.04, x0 + d, 2.28, south + 0.06);
      shell.box(silver, L - 1, 0.62, 0.1, x0, 2.12, north);
      for (const half of [-1, 1]) {
        const w = L / 2 - 1.1, m = x0 + half * (L / 4 + 0.1);
        shell.soft(shade(silver, 0.96), w, 0.34, W - 0.02, m, top - 0.16, 0, 0.14);
        for (const e of [-1, 1]) shell.box(shade(silver, 0.8), w - 0.4, 0.12, 0.12, m, top + 0.06, e * (W / 2 - 0.3));
        shell.soft(0xb7bab6, 3.4, 0.3, 1.5, m - half * 1.2, top + 0.16, 0, 0.08).soft(0xb7bab6, 1.8, 0.24, 1.3, m + half * 2.4, top + 0.13, 0, 0.08);
      }
      // The joint in the middle, and a cab at each end.
      for (let k = -3; k <= 3; k++) shell.box(k % 2 ? 0x2c2f30 : 0x3c4041, 0.15, top - 0.15, W - 0.22, x0 + k * 0.15, top / 2, 0);
      for (const s of [-1, 1]) {
        const x = x0 + s * (L / 2 - 0.9);
        (i === 1 && s < 0 ? tail : shell).soft(nose, 1.5, 1.05, W - 0.1, x + s * 0.12, 0.5, 0, 0.3).soft(band, 1.25, 1.15, W - 0.2, x - s * 0.02, 1.55, 0, 0.28, 0, 0, s * 0.1).soft(silver, 1.3, 0.5, W - 0.12, x - s * 0.16, top - 0.28, 0, 0.18).soft(0x3b3e3f, 0.5, 0.3, 1.6, x + s * 0.7, -0.15, 0, 0.1);
      }
      if (i === 0) {
        // The operator's desk, in the nose.
        const x = t.cab + 0.72;
        inside.box(0x3c4649, 0.42, 0.92, 1.7, x + 0.05, 0.46, 0).box(0x2a3134, 0.62, 0.06, 1.8, x, 0.96, 0, 0, 0, 0.22).box(0x2a3134, 0.08, 0.34, 1.7, x + 0.3, 1.2, 0);
        for (const [dz, c] of [[-0.55, 0xd8dcd8], [-0.3, 0xd8dcd8], [0.3, 0xb04a3c], [0.55, 0xd8dcd8]] as const) inside.cyl(c, 0.045, 0.05, 0.07, x - 0.12, 0.99, dz, 0, 0, 0.22, 8);
        inside.cyl(0xb7bab6, 0.02, 0.02, 0.2, x - 0.14, 1.06, 0, 0, 0, 0.3, 6).blob(0x1f2426, 0.05, x - 0.17, 1.17, 0);
      } else {
        // Bent sheet round the hole, and the floor sticking out.
        const x = x0 - L / 2 + 0.55, bent = (y: number, z: number, h: number, w: number, a: number, c: number) => torn.box(c, 0.08, h, w, x - 0.15, y, z, 0, a, a * 0.8);
        for (const e of [-1, 1]) { bent(0.5, e * 1.05, 1, 0.42, e * 0.7, nose); bent(1.5, e * 1.12, 1.1, 0.34, e * -0.5, band); bent(2.25, e * 0.8, 0.5, 0.8, e * 0.35, silver); }
        torn.box(band, 0.9, 0.06, W - 0.5, x - 0.2, -0.02, 0, 0, 0, 0.12).box(nose, 0.9, 0.07, 1.1, x - 0.75, -0.3, -0.4, 0.3, 0.4, 0.5).box(silver, 1.3, 0.3, W - 0.3, x + 0.2, top - 0.2, 0);
      }
      // The pantograph reaches for the wire.
      const px = x0 - L * 0.16;
      for (const e of [-0.4, 0.4]) shell.cyl(0x55595a, 0.03, 0.03, 1.7, px + 0.5, top + 0.75, e, 0, 0, 0.9, 5).cyl(0x55595a, 0.025, 0.025, 1.6, px + 0.55, top + 1.68, e, 0, 0, -0.85, 5);
      shell.box(0x3a3d3e, 0.1, 0.05, 1.7, px, top + 2.2, 0).box(0x4a4d4e, 1.6, 0.12, 1.1, px + 0.3, top + 0.1, 0);
      const mesh = shell.mesh();
      this.cars.push({ shell: mesh, fade: 1 });
      this.root.add(inside.mesh(), mesh);
      const leaf = new Batch().box(silver, 0.66, 0.78, 0.06, 0, 0.39, 0).box(band, 0.66, 1.1, 0.05, 0, 1.33, 0).box(silver, 0.66, 0.26, 0.06, 0, 2, 0).box(gold, 0.66, 0.1, 0.02, 0, 0.72, 0.04).mesh();
      const doors = new T.InstancedMesh(leaf.geometry, mesh.material, t.doors.length * 2);
      doors.castShadow = doors.receiveShadow = true;
      doors.frustumCulled = false;
      this.leaves[i] = doors;
      this.root.add(doors);
    }
    // Same paint as the car it belongs to, so they fade together.
    const paint = this.cars[1]!.shell.material, end = (b: Batch): Solid => { const g = b.mesh(); g.material = paint; this.root.add(g); return g; };
    this.tail = end(tail); this.torn = end(torn);
    this.panel = new T.InstancedMesh(new T.BoxGeometry(0.03, 0.06, 0.09), new T.MeshBasicMaterial({ fog: false }), 14);
    for (let k = 0; k < 14; k++) { this.panel.setMatrixAt(k, this.m.makeTranslation(t.cab + 0.96, 1.12 + Math.floor(k / 7) * 0.13, -0.66 + (k % 7) * 0.22)); this.panel.setColorAt(k, this.color.set(0x20282a)); }
    this.root.add(this.panel);
    const lamps: T.BufferGeometry[] = [];
    for (const s of [-1, 1]) lamps.push(new T.BoxGeometry(0.06, 0.16, 0.42).translate(L / 2 - 0.02, 0.55, s * 0.85));
    this.lamps = new T.Mesh(merge(lamps), new T.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    this.root.add(this.lamps);
    this.root.visible = false;
  }
  /** Both looks once, so the first boarding does not stall. */
  setFaded(on: boolean): void { for (const c of this.cars) { const m = c.shell.material; m.transparent = on; m.depthWrite = !on; m.needsUpdate = true; } }
  update(t: Train | null, lit: boolean, power: number, time: number, alpha: number, dt: number): void {
    this.root.visible = t !== null;
    if (!t) return;
    const moving = t.moving ? t.speed : 0, x = lerp(t.px, t.x, alpha);
    this.root.position.set(x, moving ? Math.sin(x * 1.9) * 0.012 : 0, t.z);
    this.lamps.material.color.setHex(lit ? 0xfff4d8 : 0x55585a).multiplyScalar(lit ? 1.6 : 1);
    this.tail.visible = !t.broken; this.torn.visible = t.broken;
    for (let k = 0; k < 14; k++) {
      // They come on one by one. The next one blinks while it is being worked on.
      const on = power * 14 - k, glow = on >= 1 ? 1 : on > 0 ? (time * 5) % 1 > 0.5 ? 1 : 0.2 : 0.06;
      this.panel.setColorAt(k, this.color.setHex([0x7dffa0, 0xe8f4ff, 0x7dffa0, 0xff6a5a][k % 4]!).multiplyScalar(glow * 1.5));
    }
    this.panel.instanceColor!.needsUpdate = true;
    this.cars.forEach((c, i) => {
      const want = (i === 0 ? !t.empty : t.broken) ? 0.13 : 1, m = c.shell.material;
      c.fade += (want - c.fade) * (1 - Math.exp(-7 * dt));
      const solid = c.fade > 0.98;
      if (m.transparent === solid) { m.transparent = !solid; m.depthWrite = solid; m.needsUpdate = true; }
      m.opacity = solid ? 1 : c.fade;
      const x0 = i * -(this.t.car.length + this.t.car.gap), out = Math.min(1, t.doors * 6) * 0.07, slide = t.doors ** 0.8 * 0.64;
      this.t.doors.forEach((d, k) => { const mine = t.only === null || (i === 0 && k === t.only); for (const s of [-1, 1]) this.leaves[i]!.setMatrixAt(k * 2 + (s > 0 ? 1 : 0), this.m.makeTranslation(x0 + d + s * (0.34 + (mine ? slide : 0)), 0.02, this.t.car.width / 2 - 0.05 + (mine ? out : 0))); });
      this.leaves[i]!.instanceMatrix.needsUpdate = true;
    });
  }
}

/** Growth that has closed over the rails. It shrivels from the top once nothing feeds it. */
class RootModel {
  readonly root = new T.Group();
  private readonly nodes: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  constructor() {
    const b = new Batch(), rnd = noise(63), lights: T.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      // Every strand arches over the track in five pieces.
      const x0 = (rnd() - 0.5) * 5, x1 = x0 + (rnd() - 0.5) * 3, high = 0.9 + rnd() * 1.9, r = 0.09 + rnd() * 0.15, at = (k: number): [number, number, number] => [x0 + (x1 - x0) * k, -0.9 + Math.sin(k * Math.PI) * high, -1.7 + k * 3.4];
      for (let k = 0; k < 6; k++) {
        const a = at(k / 6), c = at((k + 1) / 6), dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], L = Math.hypot(dx, dy, dz);
        b.cyl(i % 3 ? DARK : 0x4a4037, r * 0.8, r, L * 1.1, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, Math.acos(dy / L), Math.atan2(dx, dz), 0, 6);
      }
      const [x, y, z] = at(0.3 + rnd() * 0.4);
      if (i % 2) { b.soft(SHELL, 0.4, 0.34, 0.5, x, y + r, z, 0.12, rnd(), rnd() * 3); lights.push(new T.IcosahedronGeometry(0.1, 1).translate(x + 0.16, y + r + 0.14, z + 0.1)); }
    }
    this.nodes = glow(merge(lights));
    this.root.add(b.mesh(), this.nodes);
    this.root.visible = false;
  }
  update(r: TideScene['root'], time: number): void {
    this.root.visible = r !== null && r.grown > 0.01;
    if (!r) return;
    this.root.position.set(r.x, (r.grown - 1) * 1.1, r.z);
    this.root.scale.set(1, 0.25 + r.grown * 0.75, 0.6 + r.grown * 0.4);
    this.nodes.material.color.setHex(AMBER).multiplyScalar((0.9 + Math.sin(time * 3) * 0.5) * r.grown ** 2);
  }
}

function merge(parts: T.BufferGeometry[]): T.BufferGeometry {
  const pos: number[] = [];
  for (const p of parts) pos.push(...((p.index ? p.toNonIndexed() : p).attributes.position!.array as Float32Array));
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3));
}

/** Everything in High Tide that is neither a person nor an alien. Made once, for all five places. */
export class TideView {
  readonly root = new T.Group();
  private readonly mortars = [new MortarModel(), new MortarModel(), new MortarModel()];
  private readonly hulk: BreakwaterModel;
  private readonly train: TrainModel;
  private readonly growth = new RootModel();
  private readonly beam = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new T.MeshBasicMaterial({ color: new T.Color(AMBER).multiplyScalar(2.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  private beamAge = 9;

  constructor(tuning: Tuning) {
    this.hulk = new BreakwaterModel(tuning.hightide.breakwater);
    this.train = new TrainModel(tuning.hightide.train);
    this.beam.visible = false;
    this.root.add(...this.mortars.map((m) => m.root), this.hulk.root, this.train.root, this.growth.root, this.beam);
  }

  setFaded(on: boolean): void { this.train.setFaded(on); }
  reset(): void { this.beamAge = 9; }

  lance(x: number, y: number, z: number, toX: number, toZ: number): void {
    this.beam.position.set(x, y, z);
    this.beam.lookAt(toX, 0.1, toZ);
    this.beam.scale.z = Math.hypot(toX - x, y - 0.1, toZ - z);
    this.beamAge = 0;
  }

  update(s: TideScene | null, alpha: number, time: number, dt: number, simDt: number, fx: Effects, rig: CameraRig): void {
    const live = s?.mortars.filter((m) => m.grown > 0) ?? [];
    this.mortars.forEach((m, i) => m.update(live[i]));
    this.hulk.update(s?.breakwater ?? null, alpha, time);
    this.train.update(s?.train ?? null, s?.lit ?? false, s?.power ?? 0, time, alpha, dt);
    this.growth.update(s?.root ?? null, time);
    this.beamAge += simDt;
    const k = Math.max(0, 1 - this.beamAge / 0.3);
    this.beam.visible = k > 0;
    this.beam.scale.x = this.beam.scale.y = 0.05 + k * 0.28;
    this.beam.material.opacity = k;
    const b = s?.breakwater;
    if (!b || simDt <= 0) return;
    if (b.phase === 'rise' || b.phase === 'crawl') rig.addShake(simDt * 0.9);
    if (b.phase === 'crawl' || b.phase === 'hunt') for (const e of [-1, 1]) fx.roadDust(b.x + (Math.random() - 0.5) * 8, b.z + e * 3, 0.5, simDt);
  }
}
