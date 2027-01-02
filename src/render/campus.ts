import * as T from 'three';
import type { Prop } from '../levels/types';
import { Batch, noise, shade } from './batch';
import { paintCampus } from './paint';
import type { Site } from './westside';

/** The campus of SCU, a university of our own: brick halls round a lawn, a bell tower, and its letters over the gate. */
const BRICK = 0x97624f, STONE = 0xe2d6bd, TILE = 0xa8664c, GLASS = 0x39454a, MAROON = 0x7d2f3a;

const sign = (s: Site, text: string, w: number, h: number, x: number, y: number, z: number, look: 'board' | 'stone' | 'banner' = 'stone', tip = 0): void => {
  const map = new T.CanvasTexture(paintCampus(text, w / h, look));
  map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map }));
  m.position.set(x, y, z);
  m.rotation.x = tip;
  s.root.add(m);
};
/** A window with a round head and a stone rim, on a wall that faces south. */
const arch = (b: Batch, x: number, y: number, z: number, w: number, h: number, c = GLASS): void => {
  b.box(STONE, w + 0.3, h, 0.1, x, y, z).cyl(STONE, w / 2 + 0.15, w / 2 + 0.15, 0.1, x, y + h / 2, z, Math.PI / 2, 0, 0, 14);
  b.box(c, w, h, 0.12, x, y, z + 0.02).cyl(c, w / 2, w / 2, 0.12, x, y + h / 2, z + 0.02, Math.PI / 2, 0, 0, 14);
  b.box(STONE, 0.06, h + w / 2, 0.05, x, y + w / 4, z + 0.08);
};
/** A hipped roof of clay tiles: ridge along x. */
const roof = (b: Batch, w: number, d: number, x: number, y: number, z: number, rise: number): void => {
  const run = Math.hypot(d / 2, rise), tilt = Math.atan2(rise, d / 2);
  for (const e of [-1, 1]) {
    b.box(TILE, w, 0.14, run, x, y + rise / 2, z + (e * d) / 4, e * tilt);
    for (let i = 0; i < w / 1.1; i++) b.box(shade(TILE, i % 2 ? 0.86 : 1.1), 0.16, 0.06, run, x - w / 2 + 0.5 + i * 1.1, y + rise / 2 + 0.09, z + (e * d) / 4, e * tilt);
    b.box(shade(BRICK, 1.02), 0.2, rise * 0.96, d * 0.5, x + e * (w / 2 - 0.3), y + rise * 0.46, z);
  }
  b.box(shade(TILE, 0.8), w + 0.1, 0.2, 0.3, x, y + rise + 0.04, z);
};

function hall(p: Prop, b: Batch, s: Site): void {
  const c = p.color ?? BRICK, south = p.z + p.d / 2, porch = 2.2, bays = Math.floor((p.w - 1) / 2.5), step = (p.w - 1) / bays;
  b.box(c, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(STONE, p.w + 0.14, 0.5, p.d + 0.14, p.x, 0.25, p.z).box(STONE, p.w + 0.2, 0.24, p.d + 0.2, p.x, p.h * 0.52, p.z).box(STONE, p.w + 0.5, 0.3, p.d + 0.5, p.x, p.h, p.z);
  for (let y = 0.9; y < p.h - 0.3; y += 0.8) if (Math.abs(y - p.h * 0.52) > 0.3) b.box(shade(c, 0.86), p.w + 0.03, 0.06, p.d + 0.03, p.x, y, p.z);
  // An arcade along the front, with a middle bay that stands forward and carries the name.
  for (let i = 0; i < bays; i++) {
    const x = p.x - p.w / 2 + 0.5 + step * (i + 0.5);
    if (Math.abs(x - p.x) < 2.3) continue;
    arch(b, x, 1.5, south + 0.03, 1.25, 1.5);
    arch(b, x, p.h * 0.52 + 1.25, south + 0.03, 0.95, 1.1);
  }
  const top = p.h + 1.2, z = south + porch / 2;
  b.box(shade(c, 1.08), 5, top, porch, p.x, top / 2, z).box(STONE, 5.3, 0.3, porch + 0.3, p.x, top, z).box(STONE, 5.2, 0.5, porch + 0.2, p.x, 0.25, z);
  arch(b, p.x, 1.55, south + porch + 0.03, 1.9, 2.2, 0x2a2724);
  for (const e of [-1.7, 1.7]) arch(b, p.x + e, 1.5, south + porch + 0.03, 0.6, 1.6);
  for (let i = -1; i <= 1; i++) arch(b, p.x + i * 1.3, top - 1.2, south + porch + 0.03, 0.7, 0.9);
  for (let i = 0; i < 3; i++) b.box(shade(STONE, 0.96 - i * 0.05), 5.4 - i * 0.3, 0.14, 0.5, p.x, 0.36 - i * 0.14, south + porch + 0.2 + i * 0.4);
  roof(b, p.w + 0.5, p.d + 0.6, p.x, p.h + 0.12, p.z, 1.7);
  roof(b, 5.3, porch + 0.5, p.x, top + 0.12, z, 0.8);
  if (p.text) sign(s, p.text, 4.4, 0.66, p.x, 4.35, south + porch + 0.07);
}

function belltower(p: Prop, b: Batch, s: Site): void {
  const { x, z, w, h } = p;
  b.box(STONE, w + 0.8, 0.9, w + 0.8, x, 0.45, z).box(BRICK, w, h, w, x, h / 2, z);
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.box(shade(BRICK, 1.12), 0.5, h, 0.5, x + i * (w / 2 - 0.1), h / 2, z + j * (w / 2 - 0.1));
  for (const y of [h * 0.36, h * 0.66, h]) b.box(STONE, w + 0.6, 0.28, w + 0.6, x, y, z);
  for (let k = 0; k < 2; k++) arch(b, x, 2.6 + k * 3.3, z + w / 2 + 0.03, 0.8, 1.5);
  // The belfry: open arches with the bell in the dark behind them, and a tiled cap.
  for (const e of [-0.75, 0.75]) arch(b, x + e, h * 0.78, z + w / 2 + 0.06, 0.8, 1.6, 0x24211f);
  b.cyl(TILE, 0.25, w * 0.78, 2.2, x, h + 1.2, z, 0, Math.PI / 4, 0, 4).cyl(STONE, 0.06, 0.1, 1.3, x, h + 2.9, z, 0, 0, 0, 6).blob(0xd9cdb2, 0.16, x, h + 3.6, z, 1);
  // A clock that stopped when the power did.
  b.cyl(STONE, 0.92, 0.92, 0.12, x, h * 0.54, z + w / 2 + 0.06, Math.PI / 2, 0, 0, 20).cyl(0xf3ecd8, 0.78, 0.78, 0.14, x, h * 0.54, z + w / 2 + 0.07, Math.PI / 2, 0, 0, 20);
  b.box(0x2c2a28, 0.07, 0.5, 0.04, x - 0.12, h * 0.54 + 0.2, z + w / 2 + 0.16, 0, 0, 0.5).box(0x2c2a28, 0.05, 0.66, 0.04, x + 0.22, h * 0.54 + 0.2, z + w / 2 + 0.16, 0, 0, -0.8);
  for (const e of [-1, 1]) sign(s, 'SCU', 1, 3.4, x + e * (w / 2 + 1.1), 3.6, z + w / 2 + 0.3, 'banner');
}

/** The way in from the station: brick piers, an iron arch, and the letters across it. */
function gateway(p: Prop, b: Batch, s: Site): void {
  const { x, z, w, h } = p;
  for (const e of [-1, 1]) {
    b.box(BRICK, 1.3, h, 1.3, x + e * (w / 2), h / 2, z).box(STONE, 1.6, 0.3, 1.6, x + e * (w / 2), h, z).box(STONE, 1.5, 0.5, 1.5, x + e * (w / 2), 0.25, z).blob(STONE, 0.42, x + e * (w / 2), h + 0.5, z, 1);
    b.box(BRICK, 6.5, 1.1, 0.5, x + e * (w / 2 + 3.9), 0.55, z).box(STONE, 6.6, 0.16, 0.7, x + e * (w / 2 + 3.9), 1.16, z);
  }
  const n = 12, at = (i: number) => ({ x: x - w / 2 + (w * i) / n, y: h - 0.4 + Math.sin((i / n) * Math.PI) * 1.3 });
  for (let i = 0; i < n; i++) { const a = at(i), c = at(i + 1); b.box(0x2f3532, Math.hypot(c.x - a.x, c.y - a.y) + 0.05, 0.14, 0.16, (a.x + c.x) / 2, (a.y + c.y) / 2, z, 0, 0, Math.atan2(c.y - a.y, c.x - a.x)); }
  b.box(0x2f3532, w, 0.12, 0.14, x, h - 0.9, z);
  sign(s, 'SCU', w * 0.62, 1.35, x, h - 0.25, z + 0.14, 'board', -0.3);
}

function fountain(p: Prop, b: Batch): void {
  const r = p.w / 2, { x, z } = p;
  b.cyl(STONE, r, r + 0.15, 0.6, x, 0.3, z, 0, 0, 0, 24).cyl(0x7fa3a8, r - 0.3, r - 0.3, 0.06, x, 0.6, z, 0, 0, 0, 24).cyl(STONE, 0.3, 0.45, 1.4, x, 0.7, z, 0, 0, 0, 10).cyl(STONE, 1.05, 0.5, 0.3, x, 1.45, z, 0, 0, 0, 16).cyl(0x9dbcbf, 0.9, 0.9, 0.05, x, 1.61, z, 0, 0, 0, 16).cyl(STONE, 0.1, 0.16, 0.8, x, 1.9, z, 0, 0, 0, 8);
}

function lamp(p: Prop, b: Batch, s: Site): void {
  b.cyl(0x2f3532, 0.06, 0.1, p.h, p.x, p.h / 2, p.z, 0, 0, 0, 7).cyl(0x2f3532, 0.16, 0.2, 0.3, p.x, 0.15, p.z, 0, 0, 0, 7).blob(0xfff0cc, 0.2, p.x, p.h + 0.12, p.z, 1).box(0x2f3532, 0.9, 0.05, 0.05, p.x + 0.45, p.h - 0.35, p.z);
  sign(s, 'SCU', 0.7, 1.6, p.x + 0.5, p.h - 1.18, p.z + 0.04, 'banner');
}

/** A spreading old tree: a fat trunk and a broad crown. */
function oak(p: Prop, b: Batch): void {
  const rnd = noise(Math.round(Math.abs(p.x * 53 + p.z * 19)) + 3), c = p.color ?? 0x66754a;
  b.cyl(0x6f5a44, 0.16, 0.28, 2.4, p.x, 1.2, p.z, 0, 0, 0, 7);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.blob(shade(c, 0.86 + rnd() * 0.34), 1 + rnd() * 0.5, p.x + Math.sin(a) * 1.15, 2.9 + rnd() * 0.9, p.z + Math.cos(a) * 1, 0.8); }
  b.blob(shade(c, 1.14), 1.3, p.x, 4, p.z, 0.75);
}

/** Everything that stands on the campus. None of it can be reached, so none of it has to fade. */
export const campus = {
  /** True when it has drawn the prop. */
  prop(p: Prop, b: Batch, s: Site): boolean {
    switch (p.kind) {
      case 'hall': hall(p, b, s); return true;
      case 'belltower': belltower(p, b, s); return true;
      case 'gateway': gateway(p, b, s); return true;
      case 'fountain': fountain(p, b); return true;
      case 'lamp': lamp(p, b, s); return true;
      case 'oak': oak(p, b); return true;
      case 'hedge': b.box(0x55653f, p.w, p.h, p.d, p.x, p.h / 2, p.z).box(0x6b7c4c, p.w - 0.06, 0.06, p.d - 0.06, p.x, p.h, p.z); return true;
      case 'bicycles': for (let i = 0; i < 6; i++) { const x = p.x + (i - 2.5) * 0.6, c = [MAROON, 0x3f6a78, 0x4a4d4e][i % 3]!; for (const e of [-0.5, 0.5]) b.cyl(0x24231f, 0.32, 0.32, 0.05, x, 0.32, p.z + e, 0, 0, Math.PI / 2, 10); b.box(c, 0.05, 0.08, 1, x, 0.62, p.z).box(c, 0.05, 0.5, 0.05, x, 0.7, p.z + 0.3).box(0x24231f, 0.14, 0.06, 0.26, x, 0.96, p.z - 0.25); } return true;
    }
    return false;
  },
};
