import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Vec2 } from '../core/math';
import type { Tuning } from '../data';
import type { Level, Prop } from '../levels/types';

/** Collects coloured boxes and cylinders, then merges them into one draw. */
class Batch {
  private parts: T.BufferGeometry[] = [];
  private put(g: T.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(1, 1, 1)));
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
    this.put(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.45)), color, x, y, z, rx, ry, rz);
    return this;
  }
  cyl(color: number, r1: number, r2: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, n = 12): this {
    this.put(new T.CylinderGeometry(r1, r2, h, n), color, x, y, z, rx, ry, rz);
    return this;
  }
  mesh(o: T.MeshStandardMaterialParameters = {}): T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> {
    const m = new T.Mesh(mergeGeometries(this.parts), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

interface Fader { mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>; bounds: T.Box3; opacity: number }

const shade = (color: number, k: number) => new T.Color(color).multiplyScalar(k).getHex();
/** Cosmetic noise that is the same on every load. */
const noise = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

export class LevelView {
  readonly root = new T.Group();
  private readonly faders: Fader[] = [];
  private readonly ray = new T.Ray();
  private readonly hit = new T.Vector3();

  constructor(private readonly level: Level, private readonly tuning: Tuning) {
    this.ground();
    const still = new Batch();
    for (const p of level.props) this.prop(p, still);
    for (const c of level.caches) this.cache(c, still);
    this.wires(still);
    this.edges(still);
    this.root.add(still.mesh());
    this.skyline();
  }

  /* ---------- fading ---------- */

  private fade(mesh: Fader['mesh'], p: { x: number; z: number; w: number; d: number }, y0: number, y1: number): void {
    this.faders.push({ mesh, opacity: 1, bounds: new T.Box3(new T.Vector3(p.x - p.w / 2, y0, p.z - p.d / 2), new T.Vector3(p.x + p.w / 2, y1, p.z + p.d / 2)) });
    this.root.add(mesh);
  }

  /** Fades anything standing between the camera and a unit that matters. */
  updateFades(dt: number, eye: T.Vector3, watched: readonly Vec2[]): void {
    const c = this.tuning.camera, k = 1 - Math.exp((-3 * dt) / c.fadeSeconds);
    for (const f of this.faders) {
      const hides = watched.some((u) => {
        // Check feet and head: a low roof edge can hide one and not the other.
        for (const y of [0.3, 1.6]) {
          this.hit.set(u.x, y, u.z);
          const reach = this.hit.distanceTo(eye);
          this.ray.origin.copy(eye);
          this.ray.direction.copy(this.hit).sub(eye).normalize();
          const at = this.ray.intersectBox(f.bounds, this.hit);
          if (at && at.distanceTo(eye) < reach) return true;
        }
        return false;
      });
      f.opacity += ((hides ? c.fadeOpacity : 1) - f.opacity) * k;
      const m = f.mesh.material, clear = f.opacity > 0.98;
      if (m.transparent === clear) { m.transparent = !clear; m.depthWrite = clear; m.needsUpdate = true; }
      m.opacity = clear ? 1 : f.opacity;
    }
  }

  /* ---------- ground ---------- */

  private ground(): void {
    const L = this.level, size = 2048, px = size / (L.half * 2), rnd = noise(11);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d')!;
    const X = (x: number) => (x + L.half) * px;
    const rect = (x: number, z: number, w: number, d: number) => g.fillRect(X(x - w / 2), X(z - d / 2), w * px, d * px);
    const blotches = (n: number, x: number, z: number, w: number, d: number, color: string, max: number) => {
      for (let i = 0; i < n; i++) {
        const bx = X(x + (rnd() - 0.5) * w), bz = X(z + (rnd() - 0.5) * d), r = (0.3 + rnd() * max) * px;
        const gr = g.createRadialGradient(bx, bz, 0, bx, bz, r);
        gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(bx - r, bz - r, r * 2, r * 2);
      }
    };
    const crack = (x: number, z: number, n: number) => {
      g.beginPath(); g.moveTo(X(x), X(z));
      let a = rnd() * 7;
      for (let i = 0; i < n; i++) { a += (rnd() - 0.5) * 1.3; x += Math.cos(a) * 0.45; z += Math.sin(a) * 0.45; g.lineTo(X(x), X(z)); }
      g.stroke();
    };

    g.fillStyle = '#63696b'; g.fillRect(0, 0, size, size);
    blotches(60, 0, 0, 13, 40, 'rgba(50,53,55,.2)', 2.4);
    blotches(40, 0, 0, 13, 40, 'rgba(170,166,154,.13)', 3);
    // Patched trenches and tar-sealed cracks.
    g.fillStyle = 'rgba(72,76,78,.7)';
    rect(-2.6, 8.4, 2.2, 5.2); rect(3.1, 1.6, 1.4, 6.4); rect(-0.8, -14.2, 5.4, 1.5);
    g.strokeStyle = 'rgba(50,52,53,.6)'; g.lineWidth = px * 0.045;
    for (let i = 0; i < 26; i++) crack((rnd() - 0.5) * 11, (rnd() - 0.5) * 38, 5 + rnd() * 9);

    const slabColor = { walk: '#b3aea3', floor: '#94816c', alley: '#827f77', lot: '#73777a' };
    for (const s of L.slabs) {
      g.fillStyle = slabColor[s.kind]; rect(s.x, s.z, s.w, s.d);
      blotches(Math.round(s.w * s.d * 0.22), s.x, s.z, s.w, s.d, 'rgba(60,58,54,.12)', 1.9);
      blotches(Math.round(s.w * s.d * 0.1), s.x, s.z, s.w, s.d, 'rgba(226,218,200,.1)', 2.2);
      if (s.kind === 'walk') {
        g.strokeStyle = 'rgba(92,84,72,.55)'; g.lineWidth = px * 0.03;
        for (let z = s.z - s.d / 2; z < s.z + s.d / 2; z += 1.4) { g.beginPath(); g.moveTo(X(s.x - s.w / 2), X(z)); g.lineTo(X(s.x + s.w / 2), X(z)); g.stroke(); }
        const inner = s.x < 0 ? s.x + s.w / 2 : s.x - s.w / 2;
        g.fillStyle = '#d2c9b6'; rect(inner, s.z, 0.18, s.d);
        g.fillStyle = 'rgba(40,38,34,.45)'; rect(inner + (s.x < 0 ? 0.17 : -0.17), s.z, 0.16, s.d);
      } else if (s.kind === 'floor') {
        g.strokeStyle = 'rgba(70,58,44,.35)'; g.lineWidth = px * 0.025;
        for (let i = 0.75; i < s.w; i += 0.75) {
          g.beginPath(); g.moveTo(X(s.x - s.w / 2 + i), X(s.z - s.d / 2)); g.lineTo(X(s.x - s.w / 2 + i), X(s.z + s.d / 2)); g.stroke();
          g.beginPath(); g.moveTo(X(s.x - s.w / 2), X(s.z - s.d / 2 + i)); g.lineTo(X(s.x + s.w / 2), X(s.z - s.d / 2 + i)); g.stroke();
        }
      } else if (s.kind === 'lot') {
        g.fillStyle = 'rgba(232,224,204,.55)';
        for (let z = 3.2; z < 19; z += 2.8) rect(18.2, z, 3.4, 0.1);
      }
    }
    // Centre line: worn dashes.
    for (const l of L.streetLines) for (let z = l.z0 + 1; z < l.z1; z += 4) {
      g.fillStyle = `rgba(226,214,184,${0.45 + rnd() * 0.3})`; rect(l.x, z, 0.13, 1.8);
    }
    // Range marks every 5 m from where the player starts.
    g.font = `600 ${px * 0.95}px Saira, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'bottom';
    for (let m = 5, z = L.playerSpawn.z - 5; z > -L.half; m += 5, z -= 5) {
      g.fillStyle = 'rgba(242,234,219,.8)';
      for (let x = -5.8; x < 5.8; x += 0.8) rect(x + 0.2, z, 0.4, 0.07);
      g.fillText(`${m} m`, X(0.5), X(z - 0.1));
    }
    const img = g.getImageData(0, 0, size, size), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 16; d[i]! += n; d[i + 1]! += n; d[i + 2]! += n; }
    g.putImageData(img, 0, 0);

    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const near = new T.Mesh(new T.PlaneGeometry(L.half * 2, L.half * 2), new T.MeshStandardMaterial({ map: tex, roughness: 0.96 }));
    const far = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshStandardMaterial({ color: 0x74777a, roughness: 1 }));
    near.rotation.x = far.rotation.x = -Math.PI / 2;
    far.position.y = -0.03;
    near.receiveShadow = far.receiveShadow = true;
    this.root.add(near, far);
  }

  /* ---------- props ---------- */

  private prop(p: Prop, b: Batch): void {
    const c = p.color ?? 0xb9b0a0;
    switch (p.kind) {
      case 'building': return this.building(p);
      case 'wall': {
        const w = new Batch().box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(shade(c, 0.6), p.w + 0.03, 0.35, p.d + 0.03, p.x, 0.17, p.z).box(shade(c, 1.12), p.w + 0.08, 0.1, p.d + 0.08, p.x, p.h, p.z);
        return this.fade(w.mesh(), p, 0, p.h);
      }
      case 'roof': {
        const r = new Batch().box(c, p.w, 0.2, p.d, p.x, p.h, p.z);
        this.rooftop(r, p, p.h + 0.1, c);
        return this.fade(r.mesh(), p, p.h - 0.2, p.h + 0.7);
      }
      case 'car': return this.car(p, b);
      case 'barrier':
        b.soft(0xb9b0a0, p.w, 0.3, p.d, p.x, 0.15, p.z).soft(0xc4bbab, p.w, p.h - 0.25, p.d * 0.46, p.x, 0.25 + (p.h - 0.25) / 2, p.z);
        for (const s of [-1, 1]) b.box(0x5e5a52, 0.05, 0.12, 0.05, p.x + s * p.w * 0.32, p.h + 0.04, p.z);
        return;
      case 'crate':
        b.soft(p.color ?? 0x8a7355, p.w, p.h, p.d, p.x, p.h / 2, p.z, 0.04);
        for (let i = 1; i < p.d / 0.9; i++) b.box(shade(p.color ?? 0x8a7355, 0.6), p.w + 0.02, p.h * 0.94, 0.04, p.x, p.h / 2, p.z - p.d / 2 + i * 0.9);
        return;
      case 'dumpster':
        b.soft(0x4f6356, p.w, p.h * 0.85, p.d, p.x, p.h * 0.45, p.z).box(0x35443b, p.w + 0.06, 0.07, p.d * 0.48, p.x, p.h * 0.93, p.z - p.d / 4, 0, 0, 0.05).box(0x3a4a40, p.w + 0.06, 0.07, p.d * 0.48, p.x, p.h * 0.9, p.z + p.d / 4);
        return;
      case 'pole':
        b.cyl(0x6e5a44, 0.1, 0.14, p.h, p.x, p.h / 2, p.z).box(0x5d4c3a, 1.9, 0.12, 0.12, p.x, p.h - 0.5, p.z).box(0x5d4c3a, 1.4, 0.1, 0.1, p.x, p.h - 1.1, p.z).cyl(0x8c8f8c, 0.2, 0.2, 0.6, p.x + 0.3, p.h - 1.6, p.z);
        return;
      case 'palm': return this.palm(p, b);
    }
  }

  private rooftop(b: Batch, p: Prop, y: number, c: number): void {
    const rnd = noise(Math.round(p.x * 31 + p.z * 77 + 5000));
    for (const s of [-1, 1]) {
      b.box(shade(c, 1.1), 0.26, 0.44, p.d + 0.08, p.x + s * (p.w / 2 - 0.09), y + 0.18, p.z);
      b.box(shade(c, 1.1), p.w - 0.4, 0.42, 0.26, p.x, y + 0.18, p.z + s * (p.d / 2 - 0.09));
    }
    const place = () => [p.x + (rnd() - 0.5) * (p.w - 1.8), p.z + (rnd() - 0.5) * (p.d - 1.8)] as const;
    for (let i = 0; i < Math.max(1, (p.w * p.d) / 26); i++) {
      const [x, z] = place();
      b.soft(0xa9a79f, 1, 0.6, 0.85, x, y + 0.3, z, 0.05).cyl(0x54564f, 0.32, 0.32, 0.05, x, y + 0.62, z);
      const [vx, vz] = place();
      b.cyl(0x8b8c86, 0.1, 0.1, 0.5, vx, y + 0.25, vz).cyl(0x77786f, 0.17, 0.17, 0.08, vx, y + 0.5, vz);
      const [tx, tz] = place();
      b.box(shade(c, 0.78), 1.2 + rnd() * 1.4, 0.02, 0.9 + rnd(), tx, y + 0.012, tz);
    }
  }

  private building(p: Prop): void {
    const c = p.color!, b = new Batch(), south = p.z + p.d / 2;
    b.box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(shade(c, 0.62), p.w + 0.06, 0.5, p.d + 0.06, p.x, 0.25, p.z);
    this.rooftop(b, p, p.h, shade(c, 0.86));
    for (let x = -p.w / 2 + 1; x <= p.w / 2 - 0.9; x += 1.7) b.box(0x3c474a, 0.95, 1, 0.08, p.x + x, p.h * 0.62, south + 0.01).box(shade(c, 1.15), 1.15, 0.1, 0.16, p.x + x, p.h * 0.62 - 0.56, south + 0.04);
    if (p.front) {
      const s = p.front === 'e' ? 1 : -1, x = p.x + (s * p.w) / 2, awnings = [0x7a4a42, 0x4f6f70, 0x6f7a62];
      for (let z = -p.d / 2 + 1.4, i = 0; z < p.d / 2 - 1; z += 2.4, i++) {
        b.box(0x3c474a, 0.08, 1.7, 1.7, x, 1.35, p.z + z);
        for (let k = 0; k < 6; k++) b.box(k % 2 ? 0xe3d9c0 : awnings[(i + Math.round(p.h)) % 3]!, 1, 0.05, 0.34, x + s * 0.45, 2.55, p.z + z - 0.85 + k * 0.34, 0, 0, -s * 0.32);
      }
    }
    this.fade(b.mesh(), p, 0, p.h + 0.4);
  }

  private car(p: Prop, b: Batch): void {
    const c = p.color!, { x, z } = p, w = p.w, glass = 0x2a3236;
    b.soft(c, w, 0.5, p.d, x, 0.6, z, 0.16).soft(shade(c, 0.94), w * 0.94, 0.12, 1.15, x, 0.86, z + p.d / 2 - 0.68, 0.05);
    b.soft(glass, w * 0.86, 0.48, 2.2, x, 1.06, z - 0.05, 0.14).soft(shade(c, 1.06), w * 0.78, 0.09, 1.45, x, 1.32, z - 0.05, 0.04);
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) b.cyl(0x24231f, 0.34, 0.34, 0.22, x + s * (w / 2 - 0.08), 0.34, z + e * (p.d / 2 - 0.82), 0, 0, Math.PI / 2, 16).cyl(0x8d8b84, 0.17, 0.17, 0.24, x + s * (w / 2 - 0.08), 0.34, z + e * (p.d / 2 - 0.82), 0, 0, Math.PI / 2);
      b.box(shade(c, 1.06), 0.07, 0.5, 0.09, x + s * w * 0.4, 1.08, z + 0.05).soft(c, 0.16, 0.12, 0.2, x + s * (w / 2 + 0.06), 0.95, z + 0.75, 0.03);
      b.box(0xe9e0c8, 0.34, 0.13, 0.05, x + s * 0.6, 0.68, z + p.d / 2).box(0x7c2f26, 0.34, 0.12, 0.05, x + s * 0.6, 0.7, z - p.d / 2);
    }
    b.soft(0x55554f, w * 0.96, 0.14, 0.14, x, 0.42, z + p.d / 2, 0.04).soft(0x55554f, w * 0.96, 0.14, 0.14, x, 0.42, z - p.d / 2, 0.04);
  }

  private palm(p: Prop, b: Batch): void {
    for (let i = 0; i < 6; i++) b.cyl(i % 2 ? 0x8a7355 : 0x7d684c, 0.13, 0.17, p.h / 6, p.x, ((i + 0.5) * p.h) / 6, p.z);
    b.cyl(0x6f6250, 0.55, 0.6, 0.06, p.x, 0.03, p.z);
    const crown = new Batch();
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2, green = i % 3 ? 0x66713f : 0x7a7f4a;
      // Three segments per frond, each drooping more than the last.
      let r = 0.1, y = p.h + 0.12;
      for (const [len, tilt, w] of [[0.8, -0.15, 0.3], [0.8, 0.35, 0.36], [0.7, 0.85, 0.22]] as const) {
        const mid = r + (Math.cos(tilt) * len) / 2;
        crown.box(green, w, 0.03, len, p.x + Math.sin(a) * mid, y - (Math.sin(tilt) * len) / 2, p.z + Math.cos(a) * mid, tilt, a, 0);
        r += Math.cos(tilt) * len; y -= Math.sin(tilt) * len;
      }
    }
    crown.cyl(0x5c5a38, 0.2, 0.12, 0.35, p.x, p.h, p.z);
    this.fade(crown.mesh({ side: T.DoubleSide }), { x: p.x, z: p.z, w: 3.4, d: 3.4 }, p.h - 0.9, p.h + 0.4);
  }

  private cache(c: Vec2, b: Batch): void {
    b.soft(0x545c3c, 1.1, 0.42, 0.62, c.x, 0.21, c.z, 0.04).soft(0x5e6745, 1.14, 0.08, 0.66, c.x, 0.44, c.z, 0.03).box(0xe3d9c0, 0.5, 0.012, 0.22, c.x, 0.487, c.z);
    b.soft(0x4a5136, 0.6, 0.3, 0.4, c.x + 0.95, 0.15, c.z + 0.1, 0.04, 0, 0.3, 0);
  }

  private wires(b: Batch): void {
    const poles = this.level.props.filter((p) => p.kind === 'pole');
    for (let i = 1; i < poles.length; i++) {
      const a = poles[i - 1]!, c = poles[i]!, n = 8;
      for (const off of [-0.8, 0.8]) for (let k = 0; k < n; k++) {
        const sag = (t: number) => a.h - 0.4 - 4 * 0.6 * t * (1 - t), t0 = k / n, t1 = (k + 1) / n, len = Math.abs(c.z - a.z) / n;
        b.box(0x2a2a28, 0.025, 0.025, len * 1.02, a.x + off, (sag(t0) + sag(t1)) / 2, a.z + (c.z - a.z) * ((t0 + t1) / 2), Math.atan2(sag(t0) - sag(t1), len) * Math.sign(c.z - a.z), 0, 0);
      }
    }
  }

  /** Low concrete rail, so the edge of the arena is something you can see. */
  private edges(b: Batch): void {
    const h = this.level.half + 0.3;
    for (let v = -h + 1.1; v < h; v += 2.25) {
      for (const s of [-1, 1]) {
        b.box(0xb5ab99, 2.15, 0.28, 0.55, v, 0.14, s * h).box(0xc0b6a4, 2.15, 0.6, 0.26, v, 0.55, s * h);
        b.box(0xb5ab99, 0.55, 0.28, 2.15, s * h, 0.14, v).box(0xc0b6a4, 0.26, 0.6, 2.15, s * h, 0.55, v);
      }
    }
  }

  /** Rooftops beyond the arena, mostly lost in haze. */
  private skyline(): void {
    const b = new Batch(), rnd = noise(77), h = this.level.half, tones = [0xb8a58c, 0xa9ab9c, 0xc2ad92, 0x9f978a];
    for (let row = 0; row < 3; row++) for (const s of [-1, 1]) {
      for (let x = 9.5; x < 42; x += 9.5) {
        const p: Prop = { kind: 'building', x: s * (x + 3 + rnd() * 1.5), z: -h - 6 - row * 11, w: 7.5, d: 7.5 + rnd() * 2, h: 3.2 + rnd() * 3.5, color: tones[Math.floor(rnd() * 4)]! };
        b.box(p.color!, p.w, p.h, p.d, p.x, p.h / 2, p.z);
        this.rooftop(b, p, p.h, shade(p.color!, 0.88));
      }
      for (let z = -18; z < 34; z += 10) {
        const p: Prop = { kind: 'building', x: s * (h + 5.5 + row * 10), z: z + rnd() * 2, w: 7.5, d: 8, h: 3.2 + rnd() * 3, color: tones[Math.floor(rnd() * 4)]! };
        b.box(p.color!, p.w, p.h, p.d, p.x, p.h / 2, p.z);
        this.rooftop(b, p, p.h, shade(p.color!, 0.88));
      }
    }
    const m = b.mesh();
    m.castShadow = false;
    this.root.add(m);
  }

}
