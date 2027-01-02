import * as T from 'three';
import { LINE } from '../levels/extraInnings';
import type { Prop } from '../levels/types';
import { Batch, noise, shade } from './batch';
import { paintBanner, paintBoard, paintFacade, paintPosters, paintWallMark, POSTERS } from './ballparkPaint';
import type { Site } from './westside';

/** Everything the ballpark has and no other level does. */

const BLUE = 0x2f5f9e, CONCRETE = 0xb9b2a4, STEEL = 0x9aa3a3, DARK = 0x2a2f35;
/** Every level of the real park has seats of its own colour, lightest nearest the grass. */
const SEATS = [0xe6c45c, 0xd9945a, 0x6fb0a6, 0x6c9cc4];

const picture = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const panel = (w: number, h: number, c: HTMLCanvasElement) => new T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: picture(c) }));

/** Solid wall between rooms. Dark on top, so that only the rooms read from above. */
function mass(p: Prop, s: Site): void {
  const b = new Batch(true), c = p.color ?? CONCRETE, thin = Math.min(p.w, p.d) < 1;
  b.box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(BLUE, p.w + 0.015, 0.22, p.d + 0.015, p.x, 0.98, p.z).box(shade(c, 0.6), p.w + 0.02, 0.24, p.d + 0.02, p.x, 0.12, p.z);
  b.box(shade(c, 0.9), p.w, 0.06, p.d, p.x, p.h, p.z);
  if (!thin) b.box(DARK, p.w - 0.36, 0.06, p.d - 0.36, p.x, p.h + 0.02, p.z);
  s.fade(b.mesh(), p, 0, p.h);
}

function facade(p: Prop, s: Site): void {
  const b = new Batch(true), c = 0xd9d3c4, gate = 5.4, side = p.w / 2 - gate;
  for (const e of [-1, 1]) {
    const x = e * (gate + side / 2);
    b.box(c, side, p.h, p.d, x, p.h / 2, p.z).box(BLUE, side, 0.5, p.d + 0.06, x, p.h - 0.5, p.z).box(shade(c, 0.66), side, 0.4, p.d + 0.05, x, 0.2, p.z);
    for (let i = 0; i < 9; i++) b.box(shade(c, 1.1), 0.5, p.h + 0.3, p.d + 0.5, e * (gate + 0.3 + i * 4.4), (p.h + 0.3) / 2, p.z);
  }
  b.box(c, gate * 2, 0.9, 1.1, 0, p.h - 0.1, p.z + 0.2).box(BLUE, gate * 2 + 1, 0.16, 1.4, 0, p.h + 0.42, p.z + 0.2);
  s.fade(b.mesh(), { ...p, w: p.w }, 0, p.h + 0.4);
  const m = panel(13, 2.4, paintFacade(p.text!, 13 / 2.4));
  m.position.set(0, p.h + 1.2, p.z + 0.9);
  m.rotation.x = -0.6;
  s.fade(m, { ...p, w: 13, d: 1.6 }, p.h, p.h + 2);
}

function lockers(p: Prop, s: Site, b: Batch): void {
  const c = 0x53708a, along = p.w > p.d, L = along ? p.w : p.d, D = along ? p.d : p.w, n = Math.max(2, Math.round(L / 0.75));
  const turn = along ? 0 : p.x < 10 ? Math.PI / 2 : -Math.PI / 2;
  if (p.text === 'down') {
    // On their backs, doors up.
    b.within(p.x, p.z, 0.05, (k) => { k.box(c, L, p.h * 0.9, D, 0, p.h * 0.45, 0); for (let i = 0; i < n; i++) k.box(shade(c, i % 3 ? 1.15 : 0.5), L / n - 0.06, 0.05, D - 0.14, -L / 2 + ((i + 0.5) * L) / n, p.h * 0.92, 0, i % 3 ? 0 : -0.3); });
    return;
  }
  const g = new Batch(true).within(p.x, p.z, turn, (k) => {
    k.box(shade(c, 0.75), L, p.h, D * 0.7, 0, p.h / 2, -D * 0.15).box(shade(c, 1.05), L, 0.1, D, 0, p.h, 0).box(0x8a7355, L, 0.34, D, 0, 0.3, 0);
    for (let i = 0; i <= n; i++) k.box(c, 0.06, p.h, D, -L / 2 + (i * L) / n, p.h / 2, 0);
    // A few shirts left hanging, in the grey of a team on the road.
    for (let i = 0; i < n; i++) if ((i * 7 + Math.round(p.z)) % 3) k.box([0xb4b4ae, 0x8c9196, 0xc9c4b4][i % 3]!, L / n * 0.55, 0.62, 0.12, -L / 2 + ((i + 0.5) * L) / n, 1.25, D * 0.24);
  });
  s.fade(g.mesh(), p, 0, p.h);
}

function glassCase(p: Prop, b: Batch): void {
  const n = Number(p.text ?? 0), gold = 0xd0a84a;
  b.box(0x5b4636, p.w, 0.5, p.d, p.x, 0.25, p.z).box(0x31424d, p.w - 0.12, 0.04, p.d - 0.12, p.x, 0.52, p.z);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.box(0xc9c2b0, 0.05, 0.5, 0.05, p.x + i * (p.w / 2 - 0.03), 0.75, p.z + j * (p.d / 2 - 0.03));
  for (const j of [-1, 1]) b.box(0xc9c2b0, p.w, 0.05, 0.05, p.x, p.h, p.z + j * (p.d / 2 - 0.03));
  for (const i of [-1, 1]) b.box(0xc9c2b0, 0.05, 0.05, p.d, p.x + i * (p.w / 2 - 0.03), p.h, p.z);
  for (let i = -1; i <= 1; i++) {
    const x = p.x + i * 0.72, kind = (n + i + 3) % 3;
    if (kind === 0) b.cyl(gold, 0.16, 0.06, 0.3, x, 0.86, p.z).cyl(gold, 0.03, 0.03, 0.14, x, 0.66, p.z).box(0x3a2f28, 0.24, 0.08, 0.24, x, 0.58, p.z).box(gold, 0.46, 0.05, 0.05, x, 0.9, p.z);
    else if (kind === 1) b.blob(0xf3efe4, 0.13, x - 0.12, 0.66, p.z, 1).blob(0x8a5a34, 0.2, x + 0.15, 0.62, p.z + 0.05, 0.6);
    else b.cyl(0xb98a55, 0.055, 0.025, 0.75, x, 0.62, p.z, 0.2, 0.5, Math.PI / 2, 8).cyl(BLUE, 0.15, 0.16, 0.13, x, 0.7, p.z - 0.2, 0, 0, 0, 10);
  }
}

function stands(p: Prop, b: Batch): void {
  const rows = Math.round(p.d / 1.1), rnd = noise(Math.round(Math.abs(p.x * 13 + p.z)) + 5);
  b.within(p.x, p.z, p.turn ?? 0, (k) => {
    k.box(BLUE, p.w, 1.1, 0.25, 0, 0.55, -p.d / 2);
    for (let r = 0; r < rows; r++) {
      const y = 0.8 + (r / rows) * p.h, z = -p.d / 2 + 0.7 + r * 1.1, c = SEATS[Math.min(3, Math.floor((r / rows) * 4))]!;
      k.box(CONCRETE, p.w, y, 1.12, 0, y / 2, z);
      for (let x = -p.w / 2; x < p.w / 2 - 1; x += 6.4) { const w = Math.min(5.4, p.w / 2 - x - 0.4); if (rnd() > 0.06) k.box(shade(c, 0.92 + rnd() * 0.16), w, 0.42, 0.44, x + 0.5 + w / 2, y + 0.21, z + 0.2); }
    }
  });
}

/** Low seats along both foul lines, with room left for the dugouts and the way down to the clubhouse. */
function seating(p: Prop, s: Site, b: Batch): void {
  const { front, back, from, to } = LINE, R = Math.SQRT2, far = 60, deep = 34, ramp = [15.6, 18.4] as const;
  // By distance out from the foul line and along it, to east and north.
  const at = (o: number, t: number): [number, number] => [(o + t) / 2, (t - o) / 2];
  const notch: [number, number][] = [at(front, from), at(back, from), at(back, to), at(front, to)], end: [number, number][] = [[front + deep, deep], [far, deep], [far, 0]];
  const shape = (e: number, pts: [number, number][]) => new T.Shape(pts.map(([x, n]) => new T.Vector2(e * x, n)));
  const shapes = [shape(-1, [[front, 0], ...notch, ...end]), shape(1, [[front, 0], at(front, from), [ramp[0], from - ramp[0]], [ramp[0], 0]]), shape(1, [[ramp[1], 0], [ramp[1], ramp[1] - back], at(back, to), at(front, to), ...end])];
  const base = new T.Mesh(new T.ExtrudeGeometry(shapes, { depth: p.h, bevelEnabled: false }).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: CONCRETE }));
  base.castShadow = base.receiveShadow = true;
  s.root.add(base);
  const rnd = noise(77), step = 1.05, wide = 2.1;
  for (const e of [-1, 1]) b.within((e * front) / 2, front / 2, (e * Math.PI) / 4, (k) => {
    // Padding along the front, open where the dugout is.
    for (const [t0, t1] of [[front, from], [to, front + deep * 2]] as const) k.box(0x35588a, (t1 - t0) / R, p.h + 0.12, 0.16, (e * (t0 + t1)) / 2 / R, (p.h + 0.12) / 2, 0);
    for (let r = 0; r < 34; r++) for (let i = 0; i < 40; i++) {
      const out = 0.75 + r * step, u = 3 + i * wide, o = front + out * R, t = u * R, x = (o + t) / 2, z = (o - t) / 2;
      const y = p.h + r * 0.2;
      if (z > -0.7 || z < -deep + 0.6 || x > far - 1 || (o < back + 1 && t > from - 1.6 && t < to + 1.6) || (e > 0 && x > ramp[0] - 1.1 && x < ramp[1] + 1.1)) continue;
      if (r) k.box(CONCRETE, wide, y - p.h, step, e * u, p.h + (y - p.h) / 2, out);
      if (i % 5 !== 2 && rnd() > 0.04) k.box(shade(SEATS[Math.min(3, Math.floor(r / 5))]!, 0.92 + rnd() * 0.16), wide - 0.1, 0.36, 0.42, e * u, y + 0.18, out + 0.15);
    }
  });
}

/** A bench under the seats, behind a railing. Built along its own front edge. */
function dugout(p: Prop, b: Batch): void {
  const side = Math.sign(p.x), mid = (LINE.from + LINE.to) / 2, u = (t: number) => (side * (t - mid)) / Math.SQRT2, rnd = noise(31);
  // On one side the way from the clubhouse comes in at the end nearest the plate.
  const a = u(side > 0 ? 24 : LINE.from), e = u(LINE.to), c = (a + e) / 2, long = Math.abs(e - a);
  b.within(p.x, p.z, p.turn!, (k) => {
    k.box(BLUE, long, 1.15, 0.12, c, 0.575, p.d - 0.06).box(0xefe6d0, long, 0.1, 0.16, c, 1.17, p.d - 0.06);
    k.box(0x9c7a52, long - 0.6, 0.09, 0.5, c, 0.5, p.d - 0.42).box(0x59626a, long - 1, 0.46, 0.2, c, 0.23, p.d - 0.4);
    for (let i = 0; i < 8; i++) { const x = c + (i - 3.5) * (long / 9); if (i % 3 === 0) k.cyl(BLUE, 0.14, 0.16, 0.13, x, 0.62, p.d - 0.42, 0, 0, 0, 9); else if (i % 3 === 1) k.cyl(0xd98a3a, 0.07, 0.07, 0.22, x, 0.66, p.d - 0.42, 0, 0, 0, 7); }
    for (const t of [LINE.from, LINE.to]) { const d = side > 0 && t === LINE.from ? p.d - 0.8 : p.d; k.box(BLUE, 0.12, 1.15, d, u(t), 0.575, d / 2); }
    // Bats in their rack at the far end.
    k.box(0x59626a, 0.3, 0.8, 1.5, u(LINE.to - 0.5), 0.4, 1.5);
    for (let i = 0; i < 6; i++) k.cyl(rnd() > 0.4 ? 0xb98a55 : 0x2c2c2a, 0.045, 0.025, 0.85, u(LINE.to - 0.5), 1.05, 0.95 + i * 0.22, 0.12, 0, 0, 7);
    const ends = [LINE.from, ...LINE.gaps.flat(), LINE.to];
    for (let i = 0; i < ends.length; i += 2) {
      const x0 = u(ends[i]!), x1 = u(ends[i + 1]!), w = Math.abs(x1 - x0), x = (x0 + x1) / 2, n = Math.round(w / 1.1), z = 0.25;
      k.box(0x33639f, w, 0.55, 0.3, x, 0.275, z).box(0xd5d8d4, w, 0.07, 0.09, x, p.h, z).box(0xd5d8d4, w, 0.05, 0.07, x, p.h - 0.2, z);
      for (let j = 0; j <= n; j++) k.box(0xd5d8d4, 0.07, p.h - 0.5, 0.07, Math.min(x0, x1) + (j * w) / n, 0.5 + (p.h - 0.5) / 2, z);
    }
  });
}

/** A net between two lanes: dark cord on posts, heavy enough to read from above. */
function netting(p: Prop, b: Batch): void {
  const cord = 0x20262b, n = Math.round(p.w / 0.36), m = 6, posts = Math.round(p.w / 3.2);
  for (let i = 0; i <= n; i++) b.box(cord, 0.024, p.h, 0.024, p.x - p.w / 2 + (i * p.w) / n, p.h / 2, p.z);
  for (let i = 1; i < m; i++) b.box(cord, p.w, 0.024, 0.024, p.x, (i * p.h) / m, p.z);
  b.box(0xe9e4d6, p.w + 0.1, 0.08, 0.08, p.x, p.h, p.z).box(0xe9e4d6, p.w, 0.06, 0.1, p.x, 0.04, p.z);
  for (let i = 0; i <= posts; i++) b.cyl(0xc9ccc6, 0.05, 0.05, p.h, p.x - p.w / 2 + (i * p.w) / posts, p.h / 2, p.z, 0, 0, 0, 7).box(0x59626a, 0.3, 0.06, 0.5, p.x - p.w / 2 + (i * p.w) / posts, 0.03, p.z);
}

function shower(p: Prop, b: Batch): void {
  const chrome = 0xdfe5e6, low = p.text === 'low', y = low ? 1.75 : 1.8, { x, z } = p;
  if (!low) { b.box(0xa9cbd0, p.w, p.h, 0.06, x, p.h / 2, z); for (let i = 1; i < 5; i++) b.box(0xe4eeee, p.w, 0.03, 0.065, x, (i * p.h) / 5, z + 0.002); }
  b.cyl(chrome, 0.035, 0.035, y - 0.7, x, 0.7 + (y - 0.7) / 2, z + 0.08, 0, 0, 0, 6).cyl(chrome, 0.03, 0.03, 0.4, x, y, z + 0.26, Math.PI / 2, 0, 0, 6).cyl(chrome, 0.07, 0.14, 0.1, x, y - 0.05, z + 0.46, 0.3, 0, 0, 10);
  b.cyl(0xb8473a, 0.05, 0.05, 0.05, x - 0.12, 1, z + 0.1, Math.PI / 2, 0, 0, 8).cyl(BLUE, 0.05, 0.05, 0.05, x + 0.12, 1, z + 0.1, Math.PI / 2, 0, 0, 8);
  // A drain, in a patch that never dries.
  b.cyl(0x7fa3ab, 0.55, 0.55, 0.012, x, 0.008, z + 0.7, 0, 0, 0, 14).cyl(0x3a4247, 0.11, 0.11, 0.02, x, 0.014, z + 0.7, 0, 0, 0, 8);
}

/** Bleachers past the wall, under the folded roof. */
function pavilion(p: Prop, b: Batch): void {
  stands({ ...p, turn: Math.PI - (p.turn ?? 0) }, b);
  b.within(p.x, p.z, -(p.turn ?? 0), (k) => {
    const n = Math.round(p.w / 2), y = p.h + 3.2;
    for (let i = 0; i < n; i++) k.box(i % 2 ? 0xe9e4d6 : 0xcfd9df, 1.16 * (p.w / n), 0.12, 7, -p.w / 2 + ((i + 0.5) * p.w) / n, y, -2, 0, 0, i % 2 ? 0.55 : -0.55);
    for (let x = -p.w / 2 + 1; x < p.w / 2; x += 5) k.cyl(0x8d979c, 0.12, 0.14, y, x, y / 2, -3.6, 0, 0, 0, 6);
  });
}

function board(p: Prop, s: Site, b: Batch): void {
  const y = p.y! + p.h / 2, turn = -(p.turn ?? 0);
  // Six sides, wide and low: our own frame round our own score.
  const hex = new T.Shape([[-p.w / 2, 0], [-p.w * 0.36, p.h / 2], [p.w * 0.36, p.h / 2], [p.w / 2, 0], [p.w * 0.36, -p.h / 2], [-p.w * 0.36, -p.h / 2]].map(([a, c]) => new T.Vector2(a, c)));
  const frame = new T.Mesh(new T.ExtrudeGeometry(hex, { depth: 0.8, bevelEnabled: false }), new T.MeshLambertMaterial({ color: 0x35506e })), face = panel(p.w * 0.74, p.h * 0.84, paintBoard(p.text!, (p.w * 0.74) / (p.h * 0.84)));
  (face.material as T.MeshLambertMaterial).emissive.set(0x5a5040);
  frame.position.set(0, 0, -0.85);
  const g = new T.Group();
  g.add(frame, face);
  g.position.set(p.x, y, p.z);
  g.rotation.set(0, turn, 0);
  s.root.add(g);
  b.within(p.x, p.z, turn, (k) => { for (const e of [-1, 1]) k.box(0x6e7270, 0.5, p.y! + 1, 0.5, e * p.w * 0.26, (p.y! + 1) / 2, -0.5); });
}

function outwall(p: Prop, s: Site, b: Batch): void {
  const turn = -(p.turn ?? 0);
  b.within(p.x, p.z, turn, (k) => { k.box(0x35588a, p.w, p.h, p.d, 0, p.h / 2, 0).box(0xe2c04f, p.w, 0.1, p.d + 0.05, 0, p.h, 0).box(0x2a466e, p.w, 0.3, p.d + 0.04, 0, 0.15, 0); });
  const m = panel(3.2, 1.3, paintWallMark(p.text!)), side = p.d / 2 + 0.05;
  m.position.set(p.x + Math.sin(turn) * side, 1.35, p.z + Math.cos(turn) * side);
  m.rotation.y = turn;
  s.root.add(m);
}

function small(p: Prop, b: Batch): boolean {
  const { x, z, w, d, h } = p;
  switch (p.kind) {
    case 'turnstile':
      b.soft(STEEL, w * 0.7, h, d, x, h / 2, z, 0.06).box(BLUE, w * 0.72, 0.12, d + 0.02, x, h - 0.1, z);
      for (const a of [0.3, -0.35, 1.5]) b.cyl(0xd5d8d4, 0.03, 0.03, 0.8, x + 0.5, 0.82, z + 0.1, 0, 0, Math.PI / 2 + a, 6);
      return true;
    case 'kiosk': {
      const c = p.color!;
      b.box(shade(c, 0.85), w, h - 0.1, d, x, (h - 0.1) / 2, z).box(0xdfe2dd, w + 0.16, 0.1, d + 0.16, x, h - 0.05, z).box(0x3a4247, w, 0.5, 0.3, x, 2, z - d / 2 - 0.75);
      for (let i = 0; i < w / 0.5; i++) b.box(i % 2 ? 0xefe6d0 : c, 0.5, 0.06, 0.9, x - w / 2 + 0.25 + i * 0.5, 2.3, z - 0.75, 0.3);
      for (let i = 0; i < w - 1; i++) b.cyl([0xb8574a, 0xefe6d0, 0xd0a04a][i % 3]!, 0.08, 0.06, 0.2, x - w / 2 + 0.7 + i * 1.02, h + 0.1, z + 0.15, 0, 0, 0, 7);
      return true;
    }
    case 'case': glassCase(p, b); return true;
    case 'desk':
      b.box(0x7d6b55, w, 0.08, d, x, h, z).box(0x59626a, w * 0.94, h - 0.04, d * 0.86, x, (h - 0.04) / 2, z);
      for (const o of [-0.25, 0.25]) b.box(0x23282c, w > d ? 0.55 : 0.07, 0.36, w > d ? 0.07 : 0.55, x + (w > d ? o * w : 0), h + 0.26, z + (w > d ? 0 : o * d)).box(0xd9d4c6, 0.3, 0.02, 0.22, x + (w > d ? o * w + 0.1 : 0.26), h + 0.05, z + (w > d ? 0.28 : o * d + 0.2));
      return true;
    case 'table':
      b.cyl(0xd9d3c4, Math.min(w, d) * 0.6, Math.min(w, d) * 0.6, 0.08, x, h, z, 0, 0, 0, 14).cyl(0x6e7270, 0.1, 0.34, h, x, h / 2, z, 0, 0, 0, 8).box(0xb9b2a4, w * 0.92, 0.1, 0.34, x, 0.45, z + d * 0.42).box(0xb9b2a4, w * 0.92, 0.1, 0.34, x, 0.45, z - d * 0.42).box(0x8d8a7c, w * 0.7, 0.4, d * 0.5, x, 0.22, z);
      b.box(0xb8574a, 0.26, 0.05, 0.2, x + 0.1, h + 0.06, z - 0.1).cyl(0xefe6d0, 0.06, 0.05, 0.18, x - 0.25, h + 0.12, z + 0.1, 0, 0, 0, 7);
      return true;
    case 'settle':
      b.box(0x9c7a52, w, 0.09, d, x, h, z).box(0x59626a, w * (w > d ? 0.9 : 0.4), h, d * (w > d ? 0.4 : 0.9), x, h / 2, z);
      return true;
    case 'railing':
      b.box(0x33639f, w, 0.5, d, x, 0.25, z).box(0xd5d8d4, w, 0.07, 0.09, x, h, z).box(0xd5d8d4, w, 0.05, 0.07, x, h - 0.22, z);
      for (let i = 0; i <= Math.round(w / 1.3); i++) b.box(0xd5d8d4, 0.07, h - 0.45, 0.07, x - w / 2 + (i * w) / Math.round(w / 1.3), 0.45 + (h - 0.45) / 2, z);
      return true;
    case 'pitcher':
      b.box(0x3f4a50, 0.9, 0.5, 0.9, x, 0.25, z).cyl(0x2c2c2a, 0.3, 0.3, 0.14, x - 0.1, 1, z - 0.18, Math.PI / 2, 0, 0, 12).cyl(0x2c2c2a, 0.3, 0.3, 0.14, x - 0.1, 1, z + 0.18, Math.PI / 2, 0, 0, 12).box(0xd0a04a, 0.16, 0.7, 0.5, x + 0.25, 0.8, z);
      for (let i = 0; i < 7; i++) b.blob(0xf3efe4, 0.06, x + 0.3 + (i % 3) * 0.13, 0.57, z - 0.35 + Math.floor(i / 3) * 0.12, 1);
      return true;
    case 'netting': netting(p, b); return true;
    case 'shower': shower(p, b); return true;
    case 'tilewall':
      b.box(0xa9cbd0, w, h, d, x, h / 2, z).box(0xf0f2ec, w + 0.06, 0.07, d + 0.06, x, h, z);
      for (let i = 1; i < 4; i++) b.box(0xe4eeee, w + 0.006, 0.03, d + 0.006, x, (i * h) / 4, z);
      return true;
    case 'dugout': dugout(p, b); return true;
    case 'block': return true;
  }
  return false;
}

/** All posters share one picture, and each wall of them is one draw. */
function posters(s: Site): void {
  const all = s.level.props.filter((p) => p.kind === 'poster');
  if (!all.length) return;
  const map = picture(paintPosters()), rows = new Map<number, Prop[]>();
  for (const p of all) rows.set(p.z, [...(rows.get(p.z) ?? []), p]);
  for (const row of rows.values()) {
    const pos: number[] = [], uv: number[] = [], nor: number[] = [], x0 = Math.min(...row.map((p) => p.x - p.w / 2)), x1 = Math.max(...row.map((p) => p.x + p.w / 2));
    for (const p of row) {
      const i = Number(p.text), u = (i % 4) / 4, v = 1 - Math.floor(i / 4) / 2, y = 1.28;
      // Tipped back a touch, so they read from above.
      const at = (a: number, c: number): void => { pos.push(p.x + (a - 0.5) * p.w, y + (c - 0.5) * p.h, p.z + 0.03 + (1 - c) * 0.3); uv.push(u + a / 4, v - (1 - c) / (POSTERS / 4)); nor.push(0, 0.3, 0.95); };
      for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) at(a, c);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)).setAttribute('uv', new T.Float32BufferAttribute(uv, 2)).setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ map }));
    s.fade(m, { x: (x0 + x1) / 2, z: row[0]!.z, w: x1 - x0, d: 0.3 }, 0.2, 2.3);
  }
}

export const stadium = {
  /** True when it has drawn the prop. */
  prop(p: Prop, b: Batch, s: Site): boolean {
    switch (p.kind) {
      case 'mass': mass(p, s); return true;
      case 'facade': facade(p, s); return true;
      case 'lockers': lockers(p, s, b); return true;
      case 'pillar': s.fade(new Batch(true).box(0xc9c2b2, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(BLUE, p.w + 0.03, 0.5, p.d + 0.03, p.x, 0.9, p.z).box(DARK, p.w - 0.2, 0.05, p.d - 0.2, p.x, p.h, p.z).mesh(), p, 0, p.h); return true;
      case 'banner': {
        const m = panel(p.w, p.h, paintBanner(p.text!, p.w / p.h));
        m.position.set(p.x, p.y!, p.z + 0.1);
        m.rotation.x = -0.35;
        s.fade(m, p, p.y! - 0.3, p.y! + 0.4);
        return true;
      }
      case 'stands': stands(p, b); return true;
      case 'seating': seating(p, s, b); return true;
      case 'pavilion': pavilion(p, b); return true;
      case 'board': board(p, s, b); return true;
      case 'outwall': outwall(p, s, b); return true;
      // Drawn with the rest of their row, and by a view of its own.
      case 'poster': case 'beacon': return true;
    }
    return small(p, b);
  },
  lie(s: Site): void { posters(s); },
};
