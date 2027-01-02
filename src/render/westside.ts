import * as T from 'three';
import type { Level, Prop } from '../levels/types';
import { Batch, noise, shade } from './batch';
import { coast } from './coast';
import { paintGate, paintName, paintStreets } from './paint';

/** What the pieces below need from the level that is being built. */
export interface Site {
  level: Level;
  root: T.Group;
  /** What only a shot that sees a long way looks at. Left out of the picture in play, unless the camera comes close to its edge. */
  distance: { it: T.Object3D; edge: number }[];
  /** Adds something that turns see-through when it hides someone. */
  fade(mesh: T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>, p: { x: number; z: number; w: number; d: number }, y0: number, y1: number): void;
  /** Chain-link panels, all drawn together. */
  wire: T.BufferGeometry[];
}

const TIMBER = 0x8a7357, STEEL = 0x9aa3a3, CONCRETE = 0xb9b2a4;

const picture = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const panel = (w: number, h: number, c: HTMLCanvasElement) => new T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: picture(c), side: T.DoubleSide }));
/** A bar between two points. */
const bar = (b: Batch, color: number, r: number, a: readonly [number, number, number], c: readonly [number, number, number], n = 5) => {
  const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], L = Math.hypot(dx, dy, dz);
  b.box(color, r * 2, r * 2, L, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, -Math.asin(dy / L), Math.atan2(dx, dz), n ? 0 : 0);
};

/* ---------- the beach and the pier ---------- */

function deck(p: Prop, s: Site): void {
  const b = new Batch(), y = p.h, pier = p.d > 10, planks = Math.round(p.w / 0.62);
  b.box(shade(TIMBER, 0.62), p.w, 0.16, p.d, p.x, y - 0.2, p.z);
  for (let i = 0; i < planks; i++) b.box(shade(TIMBER, 0.94 + ((i * 7) % 5) * 0.05), p.w / planks - 0.05, 0.1, p.d, p.x - p.w / 2 + (i + 0.5) * (p.w / planks), y - 0.06, p.z);
  for (let z = -p.d / 2 + 0.6; z < p.d / 2; z += 2.9) b.box(shade(TIMBER, 0.5), p.w, 0.34, 0.3, p.x, y - 0.44, p.z + z);
  for (const e of pier ? [1] : [1, -1]) {
    const z = p.z + e * (p.d / 2 - 0.12);
    for (let i = 0; i <= 4; i++) b.box(0xe4dcc8, 0.12, 1.1, 0.12, p.x - p.w / 2 + (i / 4) * p.w, y + 0.52, z);
    for (const h of [0.35, 0.7, 1.05]) b.box(0xe4dcc8, p.w, 0.08, 0.08, p.x, y + h, z);
  }
  if (pier && p.x < 0) {
    b.cyl(0x3f5a5c, 0.05, 0.08, 3.6, p.x, y + 1.8, p.z + p.d / 2 - 0.7).blob(0xfff0cc, 0.22, p.x, y + 3.7, p.z + p.d / 2 - 0.7, 1);
    // Stalls and awnings of the amusement park, and boards between them.
    const c = [0xb8574a, 0x3f7a78, 0xd0a04a, 0x6a6a9a][Math.abs(Math.round(p.x / 10)) % 4]!;
    b.box(shade(c, 0.8), 3, 2, 2.2, p.x - 2, y + 1, p.z + 3.4);
    for (let i = 0; i < 6; i++) b.box(i % 2 ? 0xefe6d0 : c, 0.55, 0.06, 2.9, p.x - 3.4 + i * 0.55, y + 2.25, p.z + 3.7, 0.16);
  }
  s.fade(b.mesh(), p, y - 0.6, y + 1.2);
}

function wheel(p: Prop, s: Site): void {
  const b = new Batch(), R = p.w / 2 - 0.8, y = p.y! + R + 1.4, n = 20;
  const at = (i: number, r: number, z: number): [number, number, number] => [p.x + Math.sin((i / n) * Math.PI * 2) * r, y + Math.cos((i / n) * Math.PI * 2) * r, p.z + z];
  for (let i = 0; i < n; i++) for (const z of [-0.7, 0.7]) {
    bar(b, 0xe9e2d2, 0.07, at(i, R, z), at(i + 1, R, z)); bar(b, 0xe9e2d2, 0.05, at(i, R * 0.72, z), at(i + 1, R * 0.72, z));
    bar(b, i % 2 ? 0xc9c2b2 : 0xe9e2d2, 0.045, [p.x, y, p.z + z], at(i, R, z));
    if (z > 0) bar(b, 0xc9c2b2, 0.04, at(i, R, -0.7), at(i, R, 0.7));
  }
  // Every cabin has a round canopy, in two colours by turns.
  for (let i = 0; i < n; i++) {
    const [x, cy] = at(i, R, 0), c = i % 2 ? 0xb8574a : 0xd0a04a;
    b.cyl(c, 0.12, 0.62, 0.34, x, cy - 0.12, p.z, 0, 0, 0, 10).cyl(0x8f9a9c, 0.02, 0.02, 0.8, x, cy - 0.6, p.z, 0, 0, 0, 5).cyl(shade(c, 0.85), 0.55, 0.4, 0.5, x, cy - 1.15, p.z, 0, 0, 0, 10);
  }
  for (const z of [-1.3, 1.3]) for (const x of [-4.4, 4.4]) bar(b, 0x6f8f98, 0.16, [p.x + x, p.y!, p.z + z], [p.x, y, p.z + z * 0.8]);
  b.cyl(0x6f8f98, 0.45, 0.45, 2.6, p.x, y, p.z, Math.PI / 2);
  s.fade(b.mesh(), { ...p, d: 3 }, p.y!, p.y! + 20);
}

function coaster(p: Prop, b: Batch): void {
  const n = 56, at = (i: number, out = 0): [number, number, number] => {
    const t = (i / n) * Math.PI * 2, y = p.y! + 4.2 + Math.sin(t * 2 + 0.6) * 2.4 + Math.sin(t * 3) * 1.5;
    return [p.x + Math.cos(t) * (p.w / 2 + out), y, p.z + Math.sin(t) * (p.d / 2 + out)];
  };
  for (let i = 0; i < n; i++) {
    for (const o of [-0.45, 0.45]) bar(b, 0xd0a04a, 0.07, at(i, o), at(i + 1, o));
    bar(b, 0x9b8a5a, 0.05, at(i, -0.45), at(i, 0.45));
    if (i % 3 === 0) { const [x, y, z] = at(i); b.cyl(0xb8574a, 0.09, 0.11, y - p.y!, x, (y + p.y!) / 2, z, 0, 0, 0, 6); }
  }
  for (let i = 0; i < 4; i++) { const [x, y, z] = at(8 + i), [x2, , z2] = at(9 + i); b.soft(0x3f7a78, 1, 0.7, 1, x, y + 0.45, z, 0.2, 0, Math.atan2(x2 - x, z2 - z)); }
}

function hippodrome(p: Prop, b: Batch): void {
  const c = 0xdcc7a4, y = p.y!, south = p.z + p.d / 2;
  b.box(c, p.w, p.h, p.d, p.x, y + p.h / 2, p.z).box(shade(c, 1.08), p.w + 0.3, 0.35, p.d + 0.3, p.x, y + p.h, p.z).box(0x9a5a48, p.w - 1, 0.5, p.d - 1, p.x, y + p.h + 0.35, p.z);
  for (let x = -p.w / 2 + 2.2; x < p.w / 2 - 1; x += 2.1) b.box(0x3c474a, 1.2, 2.2, 0.1, p.x + x, y + 1.9, south + 0.03).cyl(0x3c474a, 0.6, 0.6, 0.1, p.x + x, y + 3, south + 0.03, Math.PI / 2);
  // A turret with a dome on every corner.
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const x = p.x + i * (p.w / 2 - 0.7), z = p.z + j * (p.d / 2 - 0.7);
    b.cyl(shade(c, 1.05), 1.1, 1.1, p.h + 2, x, y + p.h / 2 + 1, z, 0, 0, 0, 8).cyl(0x9a5a48, 1.25, 1.25, 0.2, x, y + p.h + 2, z, 0, 0, 0, 8).blob(0x9a5a48, 1.05, x, y + p.h + 2.1, z, 1.05).cyl(0xe9e2d2, 0.03, 0.05, 1.2, x, y + p.h + 3.6, z, 0, 0, 0, 5);
  }
}

function tower(p: Prop, s: Site): void {
  const b = new Batch(), c = 0x7fb0bd, floor = 1.5;
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.cyl(shade(TIMBER, 0.9), 0.1, 0.1, floor, p.x + i * 1.15, floor / 2, p.z + j * 1.15, 0, 0, 0, 6);
  b.box(0xd9d2c0, 3.4, 0.14, 3.4, p.x, floor, p.z).box(c, 2.1, 1.75, 2.2, p.x + 0.35, floor + 0.95, p.z);
  for (const z of [-0.55, 0.55]) b.box(0x2f3c42, 0.06, 0.72, 0.85, p.x - 0.72, floor + 1.15, p.z + z);
  b.box(0x2f3c42, 1.4, 0.72, 0.06, p.x + 0.3, floor + 1.15, p.z + 1.12).soft(0xe8e1cf, 3.1, 0.16, 3, p.x + 0.1, floor + 1.95, p.z, 0.05).box(0xb8574a, 0.5, 0.5, 0.04, p.x + 1, floor + 2.6, p.z).cyl(0xcfc8b8, 0.03, 0.03, 1.1, p.x + 0.76, floor + 2.5, p.z, 0, 0, 0, 5);
  for (const z of [-1.6, 1.6]) b.box(0xe8e1cf, 3.3, 0.07, 0.07, p.x, floor + 0.8, p.z + z);
  b.box(0xe8e1cf, 0.07, 0.07, 3.3, p.x - 1.65, floor + 0.8, p.z).box(0xd9d2c0, 2.6, 0.1, 0.95, p.x + 2.7, floor / 2, p.z + 0.9, 0, 0, -0.56);
  s.fade(b.mesh(), p, 0, p.h + 0.4);
}

/** A seed of pale shell, split open from the inside. */
function pod(p: Prop, b: Batch): void {
  const c = 0xd9d3c4, turn = (Math.abs(p.x * 3 + p.z) % 6);
  b.within(p.x, p.z, turn, (k) => {
    // Four husks still stand, curving in to a point. The fifth has fallen outward.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, fallen = i === 0, n = 5;
      let r = 0.62, y = 0;
      for (let v = 0; v < n; v++) {
        const lean = fallen ? 1.05 + v * 0.12 : 0.5 - v * 0.34, len = 0.52, w = 1.02 * Math.cos((v / n) * 1.25), mr = r + Math.sin(lean) * len * 0.5, my = y + Math.cos(lean) * len * 0.5;
        k.soft(shade(c, 0.86 + v * 0.05), w, len * 1.16, 0.15, Math.sin(a) * mr, my, Math.cos(a) * mr, 0.07, lean, a);
        r += Math.sin(lean) * len; y += Math.cos(lean) * len;
      }
    }
    k.blob(0x2b2724, 0.72, 0, 0.3, 0, 0.5);
    for (let i = 0; i < 7; i++) k.cyl(0x37322d, 0.05, 0.09, 1.1, Math.sin(i * 0.9) * 0.9, 0.12, Math.cos(i * 0.9) * 0.9, 1.35, i * 0.9, 0, 5);
    k.blob(0x7a5a34, 0.34, 0.1, 0.52, 0, 0.6);
  });
}

function berm(p: Prop, b: Batch): void {
  const along = p.w > p.d, L = along ? p.w : p.d, rnd = noise(Math.round(Math.abs(p.x * 41 + p.z * 13)) + 3);
  b.within(p.x, p.z, along ? 0 : Math.PI / 2, (k) => {
    for (let row = 0; row < 4; row++) for (const s of row < 2 ? [-1, 1] : [0]) {
      const n = Math.max(2, Math.round(L / 0.62)), off = row % 2 ? 0.5 : 0;
      for (let i = 0; i < n - off; i++) k.sack(shade(0xb09c76, 0.86 + rnd() * 0.24), 0.64, 0.25, 0.42, -L / 2 + ((i + 0.5 + off) * L) / n, 0.12 + row * 0.235, s * 0.2, 0, (rnd() - 0.5) * 0.12);
    }
  });
}

function bluff(p: Prop, s: Site): void {
  const b = new Batch(), rnd = noise(Math.round(p.d * 31) + 9), c = 0xb99b6c, west = p.x - p.w / 2;
  b.box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(0x8a9160, p.w - 0.6, 0.16, p.d - 0.5, p.x + 0.2, p.h + 0.02, p.z);
  // The face crumbles in steps.
  for (let z = -p.d / 2 + 0.9; z < p.d / 2; z += 1.5) for (let y = 0; y < 3; y++) b.lump(shade(c, 0.82 + rnd() * 0.3), 0.9 + (2 - y) * 0.35, 2.3 + rnd() * 0.6, 1.8, west + 0.25 + y * 0.3, 1 + y * 2.3, p.z + z, 0.3, 0, rnd() * 0.5, 0.12);
  for (const e of [-1, 1]) for (let x = 0.8; x < p.w; x += 1.6) b.lump(shade(c, 0.82 + rnd() * 0.3), 1.9, p.h - 0.4, 0.8, west + x, p.h / 2 - 0.1, p.z + e * (p.d / 2 - 0.25), 0.3);
  for (let i = 0; i < p.d * 0.9; i++) b.blob([0x6f7a46, 0x7f8750, 0x5f6c42][i % 3]!, 0.35 + rnd() * 0.5, west + 0.9 + rnd() * 5, p.h + 0.2, p.z + (rnd() - 0.5) * p.d * 0.94, 0.6);
  for (let z = -p.d / 2 + 1; z < p.d / 2 - 1; z += 2.2) { b.box(CONCRETE, 0.16, 0.9, 0.16, west + 1, p.h + 0.5, p.z + z); b.box(CONCRETE, 0.1, 0.1, 2.2, west + 1, p.h + 0.9, p.z + z + 1.1).box(CONCRETE, 0.1, 0.1, 2.2, west + 1, p.h + 0.5, p.z + z + 1.1); }
  s.fade(b.mesh(), p, 0, p.h + 0.3);
}

/** A palm on top of something. */
function high(p: Prop, b: Batch): void {
  const y = p.y!;
  b.cyl(0x8a7355, 0.13, 0.2, p.h, p.x, y + p.h / 2, p.z, 0.03);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    for (const [r, len, tilt, drop] of [[0.5, 1, 0, 0.12], [1.3, 0.9, 0.5, -0.08], [1.9, 0.7, 1.05, -0.5]] as const) b.box(i % 3 ? 0x66713f : 0x7a7f4a, 0.3, 0.04, len, p.x + Math.sin(a) * r, y + p.h + drop, p.z + Math.cos(a) * r, tilt, a);
  }
}

function gate(p: Prop, s: Site): void {
  const b = new Batch(), y = p.h - 1.5;
  for (const e of [-1, 1]) b.cyl(0x6f8f98, 0.16, 0.2, p.h, p.x, p.h / 2, p.z + e * (p.d / 2), 0, 0, 0, 10).blob(0xe9dfc6, 0.28, p.x, p.h + 0.15, p.z + e * (p.d / 2), 1);
  for (let i = 0; i < 10; i++) { const a = (v: number): [number, number, number] => [p.x, y + 1.55 + Math.sin((v / 10) * Math.PI) * 1.1, p.z - p.d / 2 + (v / 10) * p.d]; bar(b, 0xb8574a, 0.1, a(i), a(i + 1)); }
  s.fade(b.mesh(), { ...p, w: 0.6 }, 0, p.h + 1.5);
  // Turned to face whoever comes up from the sand, and tipped so it reads from above.
  const m = panel(p.d * 0.94, 1.5, paintGate(p.text!, (p.d * 0.94) / 1.5));
  m.position.set(p.x + 0.1, y + 0.8, p.z);
  m.rotation.set(-0.5, 0.95, 0, 'YXZ');
  s.fade(m, { ...p, w: 1.4 }, y, p.h + 1);
}

/* ---------- the E Line ---------- */

function canopy(p: Prop, s: Site): void {
  const b = new Batch(), c = p.color ?? 0xcfd3cf, n = 9;
  for (const x of [-p.w * 0.3, p.w * 0.3]) b.cyl(shade(STEEL, 0.8), 0.11, 0.14, p.h - 0.2, p.x + x, (p.h - 0.2) / 2, p.z, 0, 0, 0, 8);
  // One wave of ribbed metal from end to end.
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, y = (v: number) => p.h + Math.sin(v * Math.PI * 2) * 0.28, rise = Math.atan2(y(t + 0.5 / n) - y(t - 0.5 / n), p.w / n);
    b.box(shade(c, i % 2 ? 0.95 : 1.06), (p.w / n) * 1.06, 0.1, p.d, p.x + (t - 0.5) * p.w, y(t), p.z, 0, 0, rise);
  }
  b.box(shade(STEEL, 0.7), p.w * 0.9, 0.16, 0.14, p.x, p.h - 0.3, p.z);
  s.fade(b.mesh(), p, p.h - 0.5, p.h + 0.4);
}

function name(p: Prop, s: Site): void {
  const b = new Batch();
  for (const e of [-1, 1]) b.cyl(shade(STEEL, 0.75), 0.05, 0.05, p.h, p.x + e * (p.w / 2 - 0.3), p.h / 2, p.z, 0, 0, 0, 6);
  s.fade(b.mesh(), p, 0, p.h);
  const m = panel(p.w, 0.85, paintName(p.text!, p.w / 0.85));
  m.position.set(p.x, p.h - 0.35, p.z + 0.2);
  m.rotation.x = -0.35;
  s.fade(m, { ...p, d: 0.5 }, p.h - 0.9, p.h + 0.2);
}

function small(p: Prop, b: Batch): boolean {
  switch (p.kind) {
    case 'bench':
      b.within(p.x, p.z, p.w > p.d ? 0 : Math.PI / 2, (k) => {
        const w = Math.max(p.w, p.d);
        k.soft(CONCRETE, w, 0.16, 0.56, 0, 0.45, 0, 0.05).box(shade(CONCRETE, 0.8), w * 0.12, 0.4, 0.44, -w * 0.36, 0.2, 0).box(shade(CONCRETE, 0.8), w * 0.12, 0.4, 0.44, w * 0.36, 0.2, 0);
        k.soft(0x6f7f80, w, 0.36, 0.08, 0, 0.72, -0.24, 0.03, -0.15);
      });
      return true;
    case 'ticket': {
      const along = p.w > p.d;
      b.soft(0x3a464a, p.w, p.h, p.d, p.x, p.h / 2, p.z, 0.06).box(0xc9a23c, p.w + 0.02, 0.14, p.d + 0.02, p.x, p.h - 0.2, p.z);
      for (const e of along ? [-0.25, 0.25] : [0]) b.box(0x9cc0c4, along ? 0.5 : 0.04, 0.36, along ? 0.04 : 0.5, p.x + (along ? e * p.w : p.w / 2 + 0.01), 1.3, p.z + (along ? p.d / 2 + 0.01 : 0));
      return true;
    }
    case 'gym':
      for (const e of [-1, 1]) for (const f of [-1, 1]) b.cyl(0x4f6f78, 0.06, 0.06, p.h, p.x + e * p.w * 0.46, p.h / 2, p.z + f * p.d * 0.42, 0, 0, 0, 6);
      for (const f of [-1, 1]) b.cyl(0x4f6f78, 0.05, 0.05, p.w * 0.92, p.x, p.h, p.z + f * p.d * 0.42, 0, 0, Math.PI / 2, 6);
      for (let i = 0; i < 4; i++) { const x = p.x - p.w * 0.34 + i * p.w * 0.23; b.cyl(0xcfc6b2, 0.015, 0.015, p.h * 0.5, x, p.h * 0.75, p.z - p.d * 0.42, 0, 0, 0, 4).cyl(0xb8574a, 0.14, 0.14, 0.04, x, p.h * 0.48, p.z - p.d * 0.42, Math.PI / 2, 0, 0, 10); }
      return true;
    case 'hesco': {
      const along = p.w > p.d, L = along ? p.w : p.d, n = Math.max(1, Math.round(L / 1.25)), rnd = noise(Math.round(Math.abs(p.x * 17 + p.z * 5)) + 7);
      b.within(p.x, p.z, along ? 0 : Math.PI / 2, (k) => {
        for (let i = 0; i < n; i++) {
          const x = -L / 2 + ((i + 0.5) * L) / n;
          k.soft(shade(0xb3a17c, 0.92 + rnd() * 0.16), L / n - 0.03, p.h, Math.min(p.w, p.d) - 0.05, x, p.h / 2, 0, 0.09).blob(0x9a8560, 0.5, x, p.h, 0, 0.35);
          for (const y of [0.5, 1, 1.5]) k.box(0x7f7a68, L / n, 0.025, Math.min(p.w, p.d) + 0.01, x, y, 0);
          k.box(0x7f7a68, 0.03, p.h, Math.min(p.w, p.d) + 0.02, x + L / n / 2, p.h / 2, 0);
        }
      });
      return true;
    }
    case 'lights':
      b.cyl(0x6e7270, 0.07, 0.1, p.h, p.x, p.h / 2, p.z, 0, 0, 0, 8).box(0x55584f, 1.6, 0.9, 1.1, p.x, 0.5, p.z).box(0x6e7270, 1.9, 0.1, 0.1, p.x, p.h, p.z);
      for (const e of [-0.7, -0.24, 0.24, 0.7]) b.box(0xfff4d6, 0.36, 0.3, 0.14, p.x + e, p.h + 0.2, p.z + 0.06, 0.5);
      return true;
    case 'piling':
      b.cyl(shade(TIMBER, 0.72), 0.24, 0.29, p.h, p.x, p.h / 2, p.z, 0, 0, 0, 8).cyl(0x5d6a4c, 0.3, 0.32, 0.5, p.x, 0.25, p.z, 0, 0, 0, 8);
      return true;
    case 'stairwell': {
      // Rails on three sides, and steps that go down from the open one.
      const e = p.front === 'e' ? 1 : -1, n = 14, L = p.w;
      for (const z of [-1, 1]) { b.box(CONCRETE, L, 0.35, 0.16, p.x, 0.17, p.z + z * (p.d / 2)); for (const y of [0.65, 1]) b.box(STEEL, L, 0.06, 0.06, p.x, y, p.z + z * (p.d / 2)); for (let i = 0; i <= 4; i++) b.box(STEEL, 0.06, 1, 0.06, p.x - L / 2 + (i * L) / 4, 0.5, p.z + z * (p.d / 2)); b.box(shade(CONCRETE, 0.6), L, 4, 0.1, p.x, -2, p.z + z * (p.d / 2 - 0.02)); }
      b.box(CONCRETE, 0.16, 0.35, p.d, p.x - (e * L) / 2, 0.17, p.z).box(STEEL, 0.06, 0.06, p.d, p.x - (e * L) / 2, 1, p.z);
      for (let i = 0; i < n; i++) b.box(shade(CONCRETE, 0.98 - i * 0.045), L / n + 0.02, 0.25, p.d - 0.1, p.x + e * (L / 2 - ((i + 0.5) * L) / n), -0.14 - i * 0.26, p.z).box(shade(0xc9a23c, 0.95 - i * 0.05), 0.05, 0.02, p.d - 0.1, p.x + e * (L / 2 - (i * L) / n - 0.04), -0.005 - i * 0.26, p.z);
      return true;
    }
  }
  return false;
}

function box(p: Prop, s: Site): void {
  // A glass lift in a steel frame.
  const b = new Batch(), c = 0x8fb0b0;
  b.box(c, p.w - 0.2, p.h - 0.3, p.d - 0.2, p.x, p.h / 2, p.z).box(CONCRETE, p.w, 0.3, p.d, p.x, 0.15, p.z).box(shade(STEEL, 1.05), p.w + 0.3, 0.16, p.d + 0.3, p.x, p.h, p.z).box(0x4f9aa0, p.w + 0.1, 0.3, p.d + 0.1, p.x, p.h - 0.28, p.z);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.box(STEEL, 0.14, p.h, 0.14, p.x + i * (p.w / 2 - 0.07), p.h / 2, p.z + j * (p.d / 2 - 0.07));
  const e = p.x < 0 ? 1 : -1;
  b.box(shade(STEEL, 0.7), 0.06, 2.1, 1.3, p.x + e * (p.w / 2 - 0.06), 1.15, p.z).box(0x33403f, 0.07, 2.1, 0.04, p.x + e * (p.w / 2 - 0.05), 1.15, p.z);
  s.fade(b.mesh(), p, 0, p.h);
}

function tent(p: Prop, s: Site): void {
  const b = new Batch(), c = p.color!, n = 9;
  for (let i = 0; i < n; i++) { const a0 = (i / n) * Math.PI, a = a0 + Math.PI / n / 2; b.box(shade(c, i % 2 ? 1 : 0.94), p.w, 0.08, ((Math.PI * p.d) / 2 / n) * 1.15, p.x, Math.sin(a) * p.h, p.z - Math.cos(a) * (p.d / 2), -(Math.PI / 2 - a)); }
  for (const e of [-1, 1]) for (let i = 0; i < 4; i++) { const h = p.h * (1 - i * 0.24), w = p.d * (0.5 + i * 0.16); b.box(shade(c, 0.78), 0.06, h * 0.96, w * 0.9, p.x + e * (p.w / 2 - 0.06 - i * 0.02), h * 0.48, p.z); }
  b.box(0x2e2c27, 0.05, 1.9, 1.2, p.x + p.w / 2, 0.95, p.z).box(0xe9e0c8, 1.4, 0.02, 1.4, p.x - p.w * 0.2, p.h + 0.05, p.z);
  s.fade(b.mesh(), p, 0, p.h);
}

/** A building nobody can get near: plain, and part of the big batch. */
function far(p: Prop, b: Batch): void {
  const c = p.color!, y = p.y ?? 0, rnd = noise(Math.round(Math.abs(p.x * 31 + p.z * 77)) + 21);
  b.box(c, p.w, p.h, p.d, p.x, y + p.h / 2, p.z).box(shade(c, 1.1), p.w + 0.2, 0.3, p.d + 0.2, p.x, y + p.h, p.z).box(shade(c, 0.84), p.w - 0.5, 0.1, p.d - 0.5, p.x, y + p.h + 0.14, p.z);
  for (let r = 1.6; r < p.h - 0.6; r += 2.1) for (let x = -p.w / 2 + 1; x <= p.w / 2 - 0.9; x += 1.8) b.box(0x3c474a, 1, 1.1, 0.08, p.x + x, y + r, p.z + p.d / 2 + 0.01);
  for (let i = 0; i < p.w / 5; i++) b.soft(0xa9a79f, 1.1, 0.7, 0.9, p.x + (rnd() - 0.5) * (p.w - 2), y + p.h + 0.5, p.z + (rnd() - 0.5) * (p.d - 2), 0.05);
}

/* ---------- what lies below ---------- */

/** Ballast, ties and rails in a trench, and the wire above them. */
function rails(s: Site, chunk: (x: number, z: number) => Batch): void {
  const beds = s.level.tracks!, [a, c] = beds, open = s.level.viaduct !== undefined;
  for (const t of beds) for (let x = t.x0; x < t.x1; x += 20) {
    const L = Math.min(20, t.x1 - x), m = x + L / 2, b = chunk(m, t.z);
    b.box(open ? shade(CONCRETE, 0.72) : 0x85807a, L, 0.1, t.d, m, -0.95, t.z);
    for (const e of [-1, 1]) b.box(shade(CONCRETE, 0.8), L, 1, 0.06, m, -0.5, t.z + e * (t.d / 2)).box(0xb0aba2, L, 0.13, 0.08, m, -0.72, t.z + e * 0.72);
    for (let i = 0.4; i < L; i += 0.8) b.box(open ? 0x9a958b : 0xa8a297, 0.26, 0.1, 2.3, x + i, -0.87, t.z);
    if (x === t.x0) b.box(shade(CONCRETE, 0.8), 0.1, 1, t.d, x, -0.5, t.z);
    b.cyl(0x2c2c2a, 0.018, 0.018, L, m, 5, t.z, 0, 0, Math.PI / 2, 4);
  }
  // One row of poles between the tracks where there is room, otherwise one outside each.
  const middle = c && Math.abs(a!.z - c.z) < 5, rows = middle ? [(a!.z + c.z) / 2] : [a!.z - (open ? 2.3 : 1.9), ...(open ? [c!.z + 2.3] : [])];
  for (const z of rows) for (let x = -80; x < 110; x += 24) {
    if (x < a!.x0) continue;
    const b = chunk(x, z);
    b.cyl(0x8c9290, 0.09, 0.12, 5.9, x, 2.95, z, 0, 0, 0, 8);
    for (const t of beds) if (Math.abs(t.z - z) < 3.5) b.box(0x8c9290, 0.06, 0.06, Math.abs(t.z - z), x, 5.2, (t.z + z) / 2);
  }
}

/** The viaduct's parapets, girders and columns, and the streets it crosses. */
function viaduct(s: Site, chunk: (x: number, z: number) => Batch): void {
  const { z0, z1, drop } = s.level.viaduct!, W = 260, D = 150, { x0, x1 } = s.level.apron!;
  for (let x = x0; x < x1; x += 20) for (const [z, e] of [[z0, -1], [z1, 1]] as const) {
    const b = chunk(x + 10, z), L = Math.min(20, x1 - x);
    b.box(CONCRETE, L, 0.95, 0.22, x + L / 2, 0.45, z).box(shade(CONCRETE, 1.1), L, 0.1, 0.34, x + L / 2, 0.95, z).box(shade(CONCRETE, 0.86), L, 1.5, 0.3, x + L / 2, -0.75, z + e * 0.1).box(0x4f9aa0, L, 0.14, 0.05, x + L / 2, 0.66, z + e * 0.13);
  }
  for (let x = -84; x <= 84; x += 21) for (const z of [-6, 6]) chunk(x, z).cyl(shade(CONCRETE, 0.84), 0.8, 0.9, drop - 1.2, x, -drop / 2 - 0.6, z * 0.8, 0, 0, 0, 12);
  const ground = panel(W, D, paintStreets(W, D));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -drop;
  ground.renderOrder = 1;
  ground.material.side = T.FrontSide;
  ground.receiveShadow = true;
  s.root.add(ground);
  const rnd = noise(5), tones = [0xb8a58c, 0xa9ab9c, 0xc2ad92, 0x9f978a, 0xb08a74];
  // Blocks between the roads, trees on the kerbs and cars left where they stood.
  for (const [z, d] of [[-35, 12], [-50, 12], [35, 12]] as const) for (let x = -92; x < 96; x += 15) {
    if (Math.abs(x + 25) < 13 || Math.abs(x - 44) < 12) continue;
    far({ kind: 'building', x: x + rnd() * 2, z, w: 12, d, h: 4 + rnd() * 5, color: tones[Math.floor(rnd() * 5)]!, y: -drop }, chunk(x, z));
  }
  for (let x = -90; x < 92; x += 9) for (const z of [-12.6, -27.6, 15]) {
    if (Math.abs(x + 25) < 9 || Math.abs(x - 44) < 8 || rnd() < 0.2) continue;
    const r = 1.1 + rnd() * 0.8;
    chunk(x, z).cyl(0x6f5a44, 0.12, 0.16, 2.4, x, 1.2 - drop, z, 0, 0, 0, 6).blob(0x6f7a46, r, x, 3 - drop, z, 0.85).blob(0x7f8a52, r * 0.7, x + 0.7, 3.5 - drop, z + 0.3, 0.8);
  }
  const auto = (x: number, z: number, along: boolean) => chunk(x, z).within(x, z, (along ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.14, (k) => { const c = [0x7c625a, 0x8d8a7c, 0x7a8f8b, 0x94866c, 0x5f6c7a][Math.floor(rnd() * 5)]!; k.soft(c, 1.9, 0.6, 4.4, 0, 0.55, 0, 0.16).soft(0x2a3236, 1.6, 0.5, 2.2, 0, 1.05, 0, 0.14).soft(c, 1.45, 0.08, 1.5, 0, 1.32, 0, 0.03); }, -drop);
  for (let x = -88; x < 90; x += 5.6) for (const z of [-22.6, -17.4, 20]) if (rnd() < 0.72) auto(x, z, true);
  for (let z = -60; z < 60; z += 5.6) for (const x of [-27.6, -22.4, 42]) if (rnd() < 0.7 && Math.abs(z + 20) > 8 && Math.abs(z - 22) > 7) auto(x, z, false);
}

/** Everything that High Tide puts in the street and no other level has. */
export const westside = {
  /** True when it has drawn the prop. */
  prop(p: Prop, b: Batch, s: Site): boolean {
    switch (p.kind) {
      case 'deck': deck(p, s); return true;
      case 'coast': coast(p, s); return true;
      case 'wheel': wheel(p, s); return true;
      case 'coaster': coaster(p, b); return true;
      case 'hippodrome': hippodrome(p, b); return true;
      case 'tower': tower(p, s); return true;
      case 'pod': pod(p, b); return true;
      case 'berm': berm(p, b); return true;
      case 'bluff': bluff(p, s); return true;
      case 'arch': gate(p, s); return true;
      case 'canopy': canopy(p, s); return true;
      case 'name': name(p, s); return true;
      case 'elevator': box(p, s); return true;
      case 'tent': tent(p, s); return true;
      case 'net': {
        for (const e of [-1, 1]) b.cyl(0xd9d2c0, 0.06, 0.07, p.h, p.x, p.h / 2, p.z + e * (p.d / 2), 0, 0, 0, 6);
        const g = new T.PlaneGeometry(p.d, 0.95), uv = g.attributes.uv!;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.d * 2.4, uv.getY(i) * 2.4);
        s.wire.push(g.rotateY(Math.PI / 2).translate(p.x, p.h - 0.5, p.z));
        b.box(0xefe6d0, 0.04, 0.08, p.d, p.x, p.h - 0.04, p.z);
        return true;
      }
      // Only stops people. Something else draws what stands here.
      case 'solid': return true;
      case 'palm': if (!p.y) return false; high(p, b); return true;
      case 'building': if (!p.scenery) return false; far(p, b); return true;
    }
    return small(p, b);
  },
  /** What goes under and over the whole place. */
  lie(s: Site, chunk: (x: number, z: number) => Batch): void {
    if (s.level.tracks) rails(s, chunk);
    if (s.level.viaduct) viaduct(s, chunk);
  },
};
