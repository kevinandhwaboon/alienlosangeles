import * as T from 'three';
import type { Prop } from '../levels/types';
import { Batch, noise, shade } from './batch';
import type { Site } from './westside';

const SAND = 0xcdb78f, TIMBER = 0x8a7357, ROAD = 0x6c7173, CLIFF = 0xb99b6c, GREEN = 0x7f8750;

/** The old fishing pier, which runs along the north side of the wider one and further out to sea. */
function longPier(b: Batch, south: number, y: number, x0: number, x1: number): void {
  const d = 8, z = south - d / 2, L = x1 - x0, m = (x0 + x1) / 2;
  b.box(shade(TIMBER, 0.62), L, 0.3, d, m, y - 0.25, z);
  for (let x = x0; x < x1; x += 1.9) b.box(shade(TIMBER, 0.92 + ((Math.round(x * 7) % 5) + 5) % 5 * 0.05), 1.8, 0.1, d, x + 0.95, y - 0.06, z);
  for (let x = x0 + 2; x < x1; x += 6) for (const e of [-3.4, 0, 3.4]) b.cyl(shade(TIMBER, 0.66), 0.26, 0.3, y + 1.5, x, y / 2 - 1, z + e, 0, 0, 0, 6);
  for (const e of [-1, 1]) {
    // The south rail only starts where the wide pier ends.
    const from = x0, to = e < 0 ? x1 : Math.min(x1, -62), n = Math.round((to - from) / 2.6), at = z + e * (d / 2 - 0.1);
    if (n <= 0) continue;
    for (const h of [0.4, 0.75, 1.1]) b.box(0xe4dcc8, to - from, 0.08, 0.08, (from + to) / 2, y + h, at);
    for (let i = 0; i <= n; i++) b.box(0xe4dcc8, 0.12, 1.1, 0.12, from + (i * (to - from)) / n, y + 0.55, at);
  }
  // Arcades and cafes with their backs to the north, and the bait shop and harbour office out at the end.
  for (const [x, w, h, c] of [[-52, 12, 3.6, 0x8fb0b4], [-34, 9, 4.2, 0xd8c9a6], [-3, 10, 3.8, 0xc98f7a], [12, 9, 4.4, 0x9fb39a], [-96, 9, 5, 0xdcd3bd], [-84, 7, 3.4, 0x6f8f98]] as const) {
    if (x < x0 || x > x1) continue;
    b.box(c, w, h, 4.6, x, y + h / 2, z - 1.1).box(shade(c, 1.12), w + 0.5, 0.26, 5.1, x, y + h, z - 1.1).cyl(0x9a5a48, 0.2, 3.3, 1.5, x, y + h + 0.85, z - 1.1, 0, Math.PI / 4, 0, 4);
    for (let k = -w / 2 + 1; k < w / 2 - 0.5; k += 1.8) b.box(0x39454a, 1.1, 1.5, 0.08, x + k, y + 1.5, z + 1.24);
    b.box(0xefe6d0, w * 0.9, 0.1, 1.3, x, y + 2.7, z + 1.7, 0.3);
  }
  for (let x = x0 + 5; x < x1; x += 15) b.cyl(0x3f5a5c, 0.05, 0.08, 3.6, x, y + 1.8, z - 3.5, 0, 0, 0, 6).blob(0xfff0cc, 0.22, x, y + 3.7, z - 3.5, 1);
}

/** One stretch of the coast road, with what stands on either side of it. */
function stretch(b: Batch, z1: number, z0: number, rnd: () => number): void {
  const L = z1 - z0, m = (z0 + z1) / 2, flat = (c: number, x: number, w: number, y: number, d = L, z = m) => b.box(c, w, 0.04, d, x, y, z);
  flat(0xa8936e, -27, 9, -0.02); flat(0xc1aa81, -21, 5, -0.03); flat(0xa7a296, 5.2, 2.4, 0.01); flat(ROAD, 26.5, 13, 0.01); flat(0xb3aea3, 33.6, 2, 0.02); flat(0xb3aea3, 19.4, 1.6, 0.02);
  for (let z = z0 + 2; z < z1; z += 5) for (const x of [23.5, 29.5]) flat(0xe2d6b8, x, 0.16, 0.05, 2.2, z);
  flat(0xd7b65e, 26.5, 0.22, 0.05);
  // Footprints and raked sand, just enough to break up the flat.
  for (let i = 0; i < L * 0.7; i++) b.box(shade(SAND, rnd() > 0.5 ? 1.06 : 0.92), 1.5 + rnd() * 3.5, 0.03, 0.7 + rnd() * 1.4, -17 + rnd() * 20, 0, z0 + rnd() * L, 0, rnd() * 0.5);
  // Cars left nose to tail, all the way up the coast.
  for (let z = z0 + 3; z < z1 - 1; z += 5.8) for (const x of [21.9, 25, 28, 31.2]) {
    if (rnd() < 0.3) continue;
    const c = [0x7c625a, 0x8d8a7c, 0x7a8f8b, 0x94866c, 0x5f6c7a, 0xa39b8a][Math.floor(rnd() * 6)]!;
    b.box(c, 1.9, 0.7, 4.4, x, 0.65, z, 0, (rnd() - 0.5) * 0.12).box(0x2a3236, 1.6, 0.5, 2.2, x, 1.2, z).box(c, 1.5, 0.08, 1.6, x, 1.48, z);
  }
  // Between the sand and the road: a parking lot, then a row of beach houses.
  if (z1 > -110) {
    flat(0x777b7c, 13.5, 11, 0.01, L - 3);
    for (let z = z0 + 3; z < z1 - 3; z += 2.9) { flat(0xe2d6b8, 10.2, 4.4, 0.05, 0.12, z); flat(0xe2d6b8, 16.8, 4.4, 0.05, 0.12, z); if (rnd() < 0.35) b.box(shade(0x8d8a7c, 0.8 + rnd() * 0.5), 4.2, 0.9, 1.8, rnd() < 0.5 ? 10.2 : 16.8, 0.6, z + 1.45).box(0x2a3236, 2.2, 0.45, 1.5, 10.2, 0, z + 1.45); }
  } else for (let z = z0 + 5; z < z1 - 3; z += 9.5) {
    const c = [0xe8e1cf, 0xc9d3cf, 0xd8c3a0, 0xb9c4c9, 0xdcb9a0][Math.floor(rnd() * 5)]!, h = 4.5 + rnd() * 3.5, w = 8 + rnd() * 3;
    b.box(c, w, h, 7.6, 13.6, h / 2, z).box(shade(c, 1.08), w + 0.4, 0.25, 8, 13.6, h, z).box(0x3c474a, w * 0.7, 1.3, 0.1, 13.6, h * 0.66, z + 3.82).box(0x3c474a, 0.1, 1.4, 5.4, 13.6 - w / 2 - 0.02, h * 0.66, z).box(shade(TIMBER, 1.2), 3, 0.3, 7, 13.6 - w / 2 - 1.5, 1, z);
  }
  // A lifeguard tower to every stretch, and some palms along the path.
  const t = z0 + L * 0.45;
  b.box(0x7fb0bd, 2.2, 1.8, 2.2, -5, 2.5, t).box(0xe8e1cf, 3.1, 0.16, 3, -5, 3.5, t).box(0xd9d2c0, 3.4, 0.14, 3.4, -5, 1.5, t);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.cyl(TIMBER, 0.1, 0.1, 1.5, -5 + i * 1.2, 0.75, t + j * 1.2, 0, 0, 0, 5);
  // The bluff, with the park on top of it.
  for (let z = z0; z < z1; z += 7.5) {
    const h = 7 + Math.min(5, (-z - 30) * 0.03) + rnd() * 1.2;
    b.box(CLIFF, 46, h, 7.7, 58.5, h / 2, z + 3.75).box(GREEN, 45, 0.3, 7.7, 59, h + 0.05, z + 3.75);
    for (let k = 0; k < 3; k++) b.lump(shade(CLIFF, 0.84 + rnd() * 0.28), 2.4 - k * 0.5, h * 0.42, 3 + rnd() * 1.4, 35.4 + k * 0.5, h * (0.18 + k * 0.29), z + 1.4 + rnd() * 4.8, 0.4, 0, rnd() * 0.6, 0.14);
    for (let k = 0; k < 4; k++) b.blob(shade([0x6f7a46, 0x7f8750, 0x5f6c42][k % 3]!, 0.9 + rnd() * 0.25), 0.7 + rnd() * 1, 37 + rnd() * 9, h + 0.3, z + rnd() * 7, 0.6);
    palmOn(b, 38.6 + rnd() * 2, h, z + 2 + rnd() * 2, 7 + rnd() * 3.5, rnd);
    if (rnd() > 0.4) palmOn(b, 45 + rnd() * 2, h, z + 5, 8 + rnd() * 3.5, rnd);
  }
}

function palmOn(b: Batch, x: number, y: number, z: number, h: number, rnd: () => number): void {
  b.cyl(0x8a7355, 0.14, 0.22, h, x, y + h / 2, z, 0, 0, (rnd() - 0.5) * 0.06, 5);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; for (const [r, len, tilt, drop] of [[0.7, 1.5, 0.1, 0.05], [1.8, 1.1, 0.8, -0.45]] as const) b.box(i % 3 ? 0x66713f : 0x7a7f4a, 0.42, 0.05, len, x + Math.sin(a) * r, y + h + drop, z + Math.cos(a) * r, tilt, a); }
}

/** Ocean Avenue: hotels and apartment blocks behind the park. */
function avenue(b: Batch, rnd: () => number): void {
  for (let z = -44; z > -250; z -= 17) {
    const c = [0xd9cfba, 0xc7b79c, 0xe4ded0, 0xb7bfc0, 0xcda78c][Math.floor(rnd() * 5)]!, h = 10 + rnd() * 13, w = 14, y = 8.5, x = 60 + rnd() * 4;
    b.box(c, w, h, 13, x, y + h / 2, z).box(shade(c, 1.1), w + 0.5, 0.5, 13.5, x, y + h, z);
    for (let f = 2; f < h - 1; f += 2.7) b.box(0x46535a, w - 1.5, 1.3, 0.1, x, y + f, z + 6.55).box(shade(c, 1.14), 0.9, 0.16, 11, x - w / 2 - 0.4, y + f - 0.9, z).box(0x46535a, 0.1, 1.3, 11, x - w / 2 - 0.03, y + f, z);
  }
}

/** A far range of hills, as one folded sheet per ridge. Nearer ones are greener, further ones bluer. */
function ridge(z: number, x0: number, x1: number, high: number, color: number, seed: number): T.Mesh {
  const n = 70, rows = 4, pos: number[] = [], rnd = noise(seed), bumps = Array.from({ length: n + 1 }, () => rnd());
  const top = (i: number) => { const t = i / n; return high * (0.25 + 0.75 * Math.min(1, t * 1.7)) * (0.72 + 0.2 * Math.sin(t * 9 + seed) + 0.12 * Math.sin(t * 23 + seed * 2) + 0.1 * bumps[i]!) * Math.min(1, t * 9); };
  const at = (i: number, r: number): [number, number, number] => { const k = r / rows, fold = Math.sin(i * 1.9 + seed) * 7 * k * (1 - k) * 4 * 0.5; return [x0 + ((x1 - x0) * i) / n, -1 + top(i) * (1 - k ** 1.4), z + k * high * 1.5 + fold]; };
  for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) { const a = at(i, r), b = at(i + 1, r), c = at(i, r + 1), d = at(i + 1, r + 1); pos.push(...a, ...c, ...b, ...b, ...c, ...d); }
  const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return new T.Mesh(g, new T.MeshLambertMaterial({ color, flatShading: true }));
}

/** Everything up the coast from the pier, which only the opening looks at: the far pier, the road, the bluffs and the mountains. */
export function coast(p: Prop, s: Site): void {
  const rnd = noise(137), far = new T.Group(), near = new T.Group(), put = (b: Batch, to = far) => { const m = b.mesh(); m.castShadow = false; to.add(m); };
  s.root.add(far, near);
  s.distance.push({ it: far, edge: -46 }, { it: near, edge: p.z });
  for (const [x0, x1] of [[-104, -62], [-62, -28], [-28, 18]] as const) { const b = new Batch(true); longPier(b, p.z, p.y!, x0, x1); put(b, near); }
  for (let z = -46; z > -260; z -= 54) { const b = new Batch(true); stretch(b, z, z - 54, rnd); put(b); }
  // What the painted ground leaves bare right behind the pier.
  const back = new Batch(true);
  avenue(back, rnd);
  back.box(CLIFF, 46, 7, 15, 58.5, 3.5, -38.5).box(GREEN, 45, 0.3, 15, 59, 7.05, -38.5);
  for (let i = 0; i < 9; i++) back.lump(shade(CLIFF, 0.86 + rnd() * 0.24), 2, 2.8, 3, 35.6, 1.4 + (i % 3) * 2.1, -33 - Math.floor(i / 3) * 4.6, 0.4);
  for (const z of [-35, -42]) palmOn(back, 39, 7, z, 8, rnd);
  put(back);
  for (const [z, x0, x1, h, c, k] of [[-292, -60, 190, 34, 0x84886a, 3], [-318, -150, 190, 52, 0x8a927f, 7], [-345, -230, 150, 44, 0x98a19a, 12]] as const) far.add(ridge(z, x0, x1, h, c, k));
}
