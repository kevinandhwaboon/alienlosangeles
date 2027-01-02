import * as T from 'three';
import type { Vec2 } from '../core/math';
import type { Unit } from '../sim/types';
import { ik, V } from '../units/kit';
import { send } from './upload';
import type { UnitShadows } from './unitShadows';

const MAX = 14;
interface Outfit { top: number; legs: number; skin: number; hair: number; shoes: number; size: number; long?: boolean; bag?: number; cap?: number }

/** Ten people off a bus. The driver comes first, in a cap. */
const OUTFITS: Outfit[] = [
  { top: 0x3f5a78, legs: 0x3a4048, skin: 0x9a6a48, hair: 0x2a211b, shoes: 0x26241f, size: 1, cap: 0x2f465f },
  { top: 0x9c5a6a, legs: 0x5b6a86, skin: 0x8a5a3c, hair: 0x231c18, shoes: 0x8d8a80, size: 0.94, long: true, bag: 0x6a4a3a },
  { top: 0x7a9a86, legs: 0x4a5a78, skin: 0xc4926c, hair: 0x5a3f2a, shoes: 0xd6d0c2, size: 1.02 },
  { top: 0xb8b0c4, legs: 0x6a5a6a, skin: 0x7a4e34, hair: 0xb9b4aa, shoes: 0x4a3f38, size: 0.92 },
  { top: 0x4a7a8c, legs: 0x8a7a5c, skin: 0xd0a07c, hair: 0x3a2a20, shoes: 0x3a3632, size: 1.05, bag: 0x3f4a56 },
  { top: 0x86a0b8, legs: 0x3c4658, skin: 0x5f3d2a, hair: 0x1c1815, shoes: 0xc4beb0, size: 1.03 },
  { top: 0xa86a54, legs: 0x6f6a5c, skin: 0xb07e58, hair: 0x2e241d, shoes: 0x5a4a3c, size: 0.9, long: true },
  { top: 0xd2ccbc, legs: 0x4a5264, skin: 0xa8754f, hair: 0x8a8780, shoes: 0x3a332c, size: 0.98, cap: 0x7a6a52 },
  { top: 0x5a6a54, legs: 0x4c4a56, skin: 0xc08c66, hair: 0x6a4a30, shoes: 0xb8b2a6, size: 0.96, bag: 0x8c4f48 },
  { top: 0x7c6a9a, legs: 0x35404e, skin: 0x8f6040, hair: 0x241d19, shoes: 0xd0cabc, size: 1 },
  // The train operator, in a hi-vis vest. Only worn when asked for.
  { top: 0xb9cf4a, legs: 0x2f3a4a, skin: 0x9a6a48, hair: 0x4a4038, shoes: 0x26241f, size: 1.02, cap: 0x2c3540 },
];
/** Places on the panel: outward from the middle, height, distance ahead, and whether it is a knob. */
const PANEL: readonly (readonly [number, number, number, boolean])[] = [[0.3, 1.04, 0.5, true], [0.12, 1.22, 0.54, false], [0.52, 1.04, 0.48, true], [0.34, 1.26, 0.54, false], [0.06, 1.1, 0.5, true]];
const OPERATOR = OUTFITS.length - 1;

/** Every civilian from three shapes and three draw calls. */
export class CivilianBatch {
  readonly root = new T.Group();
  private readonly rod = this.kind(new T.CapsuleGeometry(1, 1, 3, 8), 12);
  private readonly ball = this.kind(new T.IcosahedronGeometry(1, 2), 5);
  private readonly block = this.kind(new T.BoxGeometry(1, 1, 1), 5);
  private readonly looks = new Map<number, number>();
  private readonly low = new Map<number, number>();
  private readonly frame = new T.Matrix4();
  private readonly m = new T.Matrix4();
  private readonly q = new T.Quaternion();
  private readonly tilt = new T.Euler();
  private readonly s = new T.Vector3();
  private readonly mid = new T.Vector3();
  private readonly dir = new T.Vector3();
  private readonly up = new T.Vector3(0, 1, 0);
  private readonly c = new T.Color();
  private shadows: UnitShadows | null = null;

  private kind(g: T.BufferGeometry, each: number): T.InstancedMesh {
    const m = new T.InstancedMesh(g, new T.MeshStandardMaterial({ roughness: 0.9 }), MAX * each);
    m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX * each * 3), 3);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.count = 0;
    this.root.add(m);
    return m;
  }

  get casters(): T.BufferGeometry[] { return [this.rod, this.ball, this.block].map((m) => m.geometry); }
  reset(): void { this.looks.clear(); this.low.clear(); }
  begin(): void { this.rod.count = this.ball.count = this.block.count = 0; }
  end(): void { for (const m of [this.rod, this.ball, this.block]) { m.visible = m.count > 0; send(m.count, m.instanceMatrix, m.instanceColor); } }

  private put(mesh: T.InstancedMesh, color: number): void {
    if (mesh.count * 16 >= mesh.instanceMatrix.array.length) return;
    this.m.premultiply(this.frame);
    mesh.setMatrixAt(mesh.count, this.m);
    mesh.setColorAt(mesh.count++, this.c.set(color));
    this.shadows!.add(this.m, mesh.geometry);
  }
  /** A limb or a trunk between two points. */
  private bone(a: T.Vector3, b: T.Vector3, r: number, color: number, flat = 1): void {
    const L = this.dir.copy(b).sub(a).length();
    this.q.setFromUnitVectors(this.up, this.dir.divideScalar(L || 1));
    // The capsule is one metre of side plus a round end of one radius each way.
    this.m.compose(this.mid.copy(a).add(b).multiplyScalar(0.5), this.q, this.s.set(r, (L + r * 0.8) / 3, r * flat));
    this.put(this.rod, color);
  }
  private blob(at: T.Vector3, x: number, y: number, z: number, color: number): void {
    this.m.compose(at, this.q.identity(), this.s.set(x, y, z));
    this.put(this.ball, color);
  }
  private box(at: T.Vector3, w: number, h: number, d: number, color: number, pitch = 0): void {
    this.m.compose(at, this.q.setFromEuler(this.tilt.set(pitch, 0, 0)), this.s.set(w, h, d));
    this.put(this.block, color);
  }

  /** Hands on a control panel: each goes from one knob or button to the next, turns it or pushes it, and moves on. */
  private reach(s: number, time: number, hand: T.Vector3): void {
    const beat = time * 0.95 + (s > 0 ? 0.5 : 0), n = Math.floor(beat), k = beat - n, spot = (i: number) => PANEL[(((i * 3 + (s > 0 ? 1 : 0)) % PANEL.length) + PANEL.length) % PANEL.length]!;
    const a = spot(n - 1), b = spot(n), go = Math.min(1, k / 0.35), e = go * go * (3 - 2 * go);
    // Across it lifts a little. There, a knob is turned in small circles and a button is pushed twice.
    hand.set(s * (a[0] + (b[0] - a[0]) * e), a[1] + (b[1] - a[1]) * e + Math.sin(go * Math.PI) * 0.1, a[2] + (b[2] - a[2]) * e - Math.sin(go * Math.PI) * 0.08);
    if (go < 1) return;
    const t = (k - 0.35) / 0.65;
    if (b[3]) { hand.x += Math.cos(t * 15) * 0.035; hand.z += Math.sin(t * 15) * 0.035; } else hand.z += Math.max(0, Math.sin(t * Math.PI * 4)) * 0.07;
  }

  add(u: Unit, pos: Vec2, yaw: number, time: number, dt: number, shadows: UnitShadows, y = 0): void {
    this.shadows = shadows;
    let look = this.looks.get(u.id);
    if (look === undefined) this.looks.set(u.id, (look = u.outfit ?? this.looks.size % OPERATOR));
    const o = OUTFITS[look]!, dead = u.state !== 'active', was = this.low.get(u.id) ?? 0, low = was + ((u.crouched && !dead ? 1 : 0) - was) * (1 - Math.exp(-11 * dt));
    this.low.set(u.id, low);
    // Lying face down, or standing on the ground.
    if (dead) this.frame.compose(V(pos.x, 0.16, pos.z), this.q.setFromEuler(new T.Euler(Math.PI / 2, yaw, 0, 'YXZ')), V(o.size, o.size, o.size)).multiply(new T.Matrix4().makeTranslation(0, -0.85, 0));
    else this.frame.compose(V(pos.x, y, pos.z), this.q.setFromAxisAngle(this.up, yaw), V(o.size, o.size, o.size));

    const sit = dead ? 0 : u.riding?.sit ?? 0;
    const go = dead ? 0 : Math.min(1, Math.hypot(u.vx, u.vz) / 2.5), run = u.sprinting ? 1 : 0.6, ph = u.travel * 2.9 + look, br = Math.sin(time * 2 + look * 1.7) * 0.008;
    const work = !dead && u.riding?.work ? 1 : 0;
    const hip = 0.88 - low * 0.44 - sit * 0.4 + go * Math.abs(Math.sin(ph)) * 0.05, lean = go * 0.16 * run + low * 0.75 + work * 0.13, chest = V(0, hip + Math.cos(lean) * 0.42 + br, Math.sin(lean) * 0.42), neck = V(0, hip + Math.cos(lean) * 0.56 + br, Math.sin(lean) * 0.56);
    const head = V(Math.sin(time * 0.7 + look * 2) * 0.012 * (1 - low) + work * Math.sin(time * 1.3) * 0.03, neck.y + 0.13 - low * 0.05, neck.z + 0.03 + low * 0.07 + work * 0.05);
    this.bone(V(0, hip - 0.02, 0), chest, 0.17, o.top, 0.72);
    this.bone(V(-0.15, chest.y, chest.z), V(0.15, chest.y, chest.z), 0.105, o.top);
    this.bone(V(-0.06, hip - 0.04, 0), V(0.06, hip - 0.04, 0), 0.135, o.legs);
    if (o.long) this.bone(V(0, hip, 0), V(0, hip - 0.4, low * 0.2), 0.19, o.top, 0.9);
    this.bone(chest, neck, 0.055, o.skin);
    this.blob(head, 0.095, 0.12, 0.11, o.skin);
    this.blob(V(head.x, head.y + 0.035, head.z - 0.025), 0.108, 0.115, 0.115, o.hair);
    if (o.cap) { this.blob(V(head.x, head.y + 0.065, head.z), 0.116, 0.085, 0.125, o.cap); this.box(V(head.x, head.y + 0.065, head.z + 0.14), 0.15, 0.018, 0.1, o.cap, 0.15); }
    if (o.bag) this.box(V(0, hip + 0.3 * Math.cos(lean), Math.sin(lean) * 0.3 - 0.2), 0.27, 0.34, 0.13, o.bag, lean);
    for (const s of [-1, 1]) {
      const swing = Math.sin(ph + (s > 0 ? Math.PI : 0)) * go, sh = V(s * 0.2, chest.y + 0.02, chest.z);
      // Fear flings the arms out wide. Running they flail out of time with each other, crouched they shake, ready to bolt.
      // Crouched hands stay below the head: held above it, they read as a surrender.
      const beat = time * (s > 0 ? 9.1 : 7.7) + look * 2.3 + s, shake = Math.sin(time * 31 + look * 5 + s) * 0.018;
      const hang = V(s * 0.25, chest.y - 0.46, chest.z + 0.06 - swing * 0.2);
      const flail = V(s * (0.62 + Math.sin(beat * 0.6) * 0.06), chest.y + 0.02 + Math.sin(beat) * 0.2 * run, chest.z + 0.06 + Math.cos(beat) * 0.18 * run - swing * 0.12);
      const flinch = V(s * 0.6, chest.y - 0.26 + (s === (look % 2 ? 1 : -1) ? 0.12 : -0.04) + shake, chest.z + 0.02 + shake);
      // Aboard, they hold on to their knees.
      const knees = V(s * 0.13, hip + 0.1, 0.36);
      if (work) this.reach(s, time, hang);
      const [el, hd] = ik(sh, dead ? V(s * 0.36, chest.y + 0.35, 0.05) : hang.lerp(flail, go).lerp(flinch, low).lerp(knees, sit), 0.27, 0.26, V(s * 0.5, -0.7 + low * 1.1, -0.8));
      this.bone(sh, el, 0.055, o.top); this.bone(el, hd, 0.042, o.skin); this.blob(hd, 0.058, 0.05, 0.066, o.skin);
      const leg = Math.sin(ph + (s > 0 ? 0 : Math.PI)), foot = dead ? V(s * 0.14, 0.05, 0) : V(s * 0.1, 0.07 + go * Math.max(0, Math.cos(ph + (s > 0 ? 0 : Math.PI))) * 0.16 * run * 1.4, leg * go * 0.36 * run * 1.3 + s * low * 0.16);
      if (sit > 0) foot.lerp(V(s * 0.11, 0.08, 0.42), sit);
      const [kn, an] = ik(V(s * 0.09, hip, 0), foot, 0.42, 0.42, V(s * 0.15, 0, 1));
      this.bone(V(s * 0.09, hip, 0), kn, 0.08, o.legs); this.bone(kn, an, 0.06, o.legs);
      this.box(V(an.x, an.y - 0.03, an.z + 0.05), 0.09, 0.08, 0.24, o.shoes);
    }
  }
}
