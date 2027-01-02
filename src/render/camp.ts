import * as T from 'three';
import type { Prop } from '../levels/types';
import type { Box } from '../sim/collision';
import { Batch, noise, shade } from './batch';
import { paintSign } from './paint';
import type { Site } from './westside';

const TIMBER = 0x8a7357, GOLD = 0xa08f66;

/** A painted board, tipped back so it reads from above. */
function words(text: string, w: number, h: number, x: number, y: number, z: number): T.Mesh<T.BufferGeometry, T.MeshLambertMaterial> {
  const map = new T.CanvasTexture(paintSign(text, w / h));
  map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
  const m = new T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map, side: T.DoubleSide }));
  m.position.set(x, y, z);
  m.rotation.x = -0.5;
  return m;
}

/** Dry grass over a long ridge, with scrub in the folds. */
function hill(p: Prop, b: Batch): void {
  const rnd = noise(Math.round(Math.abs(p.x * 17 + p.z * 29)) + 7);
  // Squashed domes sunk in the ground, a few to a ridge.
  for (let i = 0; i < 9; i++) {
    const r = Math.min(p.w, p.d) * (0.22 + rnd() * 0.16), x = p.x + (rnd() - 0.5) * (p.w - r), z = p.z + ((i - 4) / 9) * p.d, k = (p.h / r) * (0.35 + rnd() * 0.35);
    b.blob(shade(GOLD, 0.88 + rnd() * 0.22), r, x, -0.4, z, k);
    for (let n = 0; n < 6; n++) {
      const a = rnd() * 7, out = rnd() * 0.9, s = 0.5 + rnd() * 0.9;
      b.blob([0x666542, 0x77714b, 0x5b5f3c][n % 3]!, s, x + Math.sin(a) * out * r, Math.sqrt(1 - out * out) * r * k - 0.4, z + Math.cos(a) * out * r, 0.6);
    }
  }
}

/** A steel shipping container. */
function conex(p: Prop, s: Site): void {
  const c = p.color!, long = Math.max(p.w, p.d), wide = Math.min(p.w, p.d), b = new Batch(true).within(p.x, p.z, p.w > p.d ? Math.PI / 2 : 0, (k) => {
    k.box(c, wide - 0.08, p.h - 0.1, long - 0.08, 0, p.h / 2, 0).box(shade(c, 1.12), wide, 0.12, long, 0, p.h - 0.04, 0).box(shade(c, 0.7), wide, 0.16, long, 0, 0.08, 0);
    for (let z = -long / 2 + 0.3; z < long / 2; z += 0.36) k.box(shade(c, 0.86), wide + 0.02, p.h - 0.34, 0.14, 0, p.h / 2, z).box(shade(c, 0.94), wide - 0.2, 0.05, 0.14, 0, p.h + 0.02, z);
    for (const x of [-0.5, -0.2, 0.2, 0.5]) k.box(shade(c, 1.3), 0.05, p.h - 0.3, 0.06, x * (wide / 2.5), p.h / 2, long / 2);
  });
  s.fade(b.mesh(), p, 0, p.h);
}

/** Sheets of plywood on studs, with the joins showing. */
function plywood(p: Prop, s: Site): void {
  const c = p.color!, long = Math.max(p.w, p.d), b = new Batch(true).within(p.x, p.z, p.w > p.d ? 0 : Math.PI / 2, (k) => {
    const n = Math.max(1, Math.round(long / 2.4)), rnd = noise(Math.round(Math.abs(p.x * 13 + p.z * 31)) + 3);
    for (let i = 0; i < n; i++) k.box(shade(c, 0.92 + rnd() * 0.16), long / n - 0.03, p.h, 0.08, -long / 2 + ((i + 0.5) * long) / n, p.h / 2, 0);
    for (let i = 0; i <= n; i++) k.box(shade(TIMBER, 1.05), 0.1, p.h, 0.2, -long / 2 + 0.05 + (i * (long - 0.1)) / n, p.h / 2, 0);
    k.box(shade(c, 1.15), long, 0.08, 0.22, 0, p.h, 0).box(shade(TIMBER, 0.9), long, 0.1, 0.22, 0, 0.05, 0);
  });
  s.fade(b.mesh(), p, 0, p.h);
}

export const camp = {
  /** True when it has drawn the prop. */
  prop(p: Prop, b: Batch, s: Site): boolean {
    switch (p.kind) {
      case 'hill': hill(p, b); return true;
      case 'scrub': {
        const rnd = noise(Math.round(Math.abs(p.x * 53 + p.z * 11)) + 5);
        for (let i = 0; i < 4; i++) { const s = p.w * (0.3 + rnd() * 0.3); b.blob(shade([0x6a6845, 0x7c744e, 0x8f8158][i % 3]!, 0.9 + rnd() * 0.2), s, p.x + (rnd() - 0.5) * p.w, s * 0.4, p.z + (rnd() - 0.5) * p.d, 0.7); }
        return true;
      }
      case 'conex': conex(p, s); return true;
      case 'plywood': plywood(p, s); return true;
      case 'tires': {
        const n = Math.max(1, Math.round(p.w / 0.78));
        for (let i = 0; i < n; i++) for (let y = 0; y < 3; y++) {
          const x = p.x - p.w / 2 + ((i + 0.5) * p.w) / n + ((i * 5 + y * 3) % 4) * 0.02, h = 0.14 + y * 0.265;
          b.cyl(shade(0x34322f, 0.9 + ((i + y) % 3) * 0.14), 0.4, 0.4, 0.24, x, h, p.z, 0, 0, 0, 18);
          if (y === 2) b.cyl(0x141312, 0.2, 0.2, 0.02, x, h + 0.125, p.z, 0, 0, 0, 14);
        }
        return true;
      }
      case 'gantry': {
        const k = new Batch(true);
        for (const e of [-1, 1]) k.box(TIMBER, 0.22, p.h, 0.22, p.x + e * (p.w / 2), p.h / 2, p.z).box(shade(TIMBER, 0.85), 0.14, 1.6, 0.14, p.x + e * (p.w / 2 - 0.5), p.h - 0.7, p.z, 0, 0, e * -0.7);
        k.box(TIMBER, p.w + 0.5, 0.24, 0.26, p.x, p.h, p.z);
        s.fade(k.mesh(), p, 0, p.h + 0.2);
        s.fade(words(p.text!, p.w * 0.5, 1, p.x, p.h - 0.1, p.z + 0.3), { ...p, w: p.w * 0.5, d: 0.9 }, p.h - 0.6, p.h + 0.5);
        return true;
      }
      case 'signpost':
        for (const e of [-1, 1]) b.box(TIMBER, 0.1, p.h - 0.3, 0.1, p.x + e * (p.w / 2 - 0.3), (p.h - 0.3) / 2, p.z);
        s.fade(words(p.text!, p.w, 0.8, p.x, p.h - 0.3, p.z + 0.12), { ...p, d: 0.6 }, p.h - 0.8, p.h + 0.2);
        return true;
      case 'tank': {
        // Water for the whole camp, up on legs.
        for (const i of [-1, 1]) for (const j of [-1, 1]) b.cyl(0x8c9290, 0.12, 0.14, p.h - 2.8, p.x + i * 1.6, (p.h - 2.8) / 2, p.z + j * 1.6, 0, 0, 0, 8);
        b.cyl(0xc9c4b2, 2.4, 2.4, 2.6, p.x, p.h - 1.5, p.z, 0, 0, 0, 26).cyl(0xb7b2a0, 0.2, 2.5, 0.7, p.x, p.h + 0.15, p.z, 0, 0, 0, 26);
        return true;
      }
    }
    return false;
  },

  /** Strands on short posts, low enough that only a crouched Marine gets under. */
  wire(o: Box, b: Batch): void {
    const y = o.h, rows = Math.round(o.d / 1.2), cols = 3;
    for (let i = 0; i <= rows; i++) {
      const z = o.z - o.d / 2 + (i * o.d) / rows;
      for (const e of [-1, 1]) b.box(TIMBER, 0.14, y + 0.15, 0.14, o.x + e * (o.w / 2 - 0.05), (y + 0.15) / 2, z);
      b.box(0x4b4e4d, o.w, 0.035, 0.035, o.x, y, z);
      for (let x = -o.w / 2 + 0.3; x < o.w / 2; x += 0.45) b.box(0x6d716f, 0.14, 0.03, 0.03, o.x + x, y, z, 0, 0.8, 0.7).box(0x6d716f, 0.14, 0.03, 0.03, o.x + x, y, z, 0, -0.8, -0.7);
    }
    for (let i = 0; i <= cols; i++) b.box(0x4b4e4d, 0.035, 0.035, o.d, o.x - o.w / 2 + (i * o.w) / cols, y, o.z);
    for (let i = 0; i < rows; i++) for (const e of [1, -1]) { const d = o.d / rows; b.box(0x4b4e4d, 0.03, 0.03, Math.hypot(o.w, d), o.x, y, o.z - o.d / 2 + (i + 0.5) * d, 0, e * Math.atan2(o.w, d)); }
  },
};
