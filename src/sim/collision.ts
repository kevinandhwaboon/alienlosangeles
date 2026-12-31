import { clamp, type Vec2 } from '../core/math';

/** An axis-aligned block on the ground plane. */
export interface Box {
  x: number; z: number;
  /** Full width along x and depth along z. */
  w: number; d: number;
  /** Height. Bullets fly over anything lower than the muzzle. */
  h: number;
}

/** Moves a circle out of every box it overlaps. Two passes settle corners. */
export function resolveCircle(p: Vec2, r: number, boxes: readonly Box[]): void {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const hw = b.w / 2, hd = b.d / 2, dx = p.x - b.x, dz = p.z - b.z;
      if (Math.abs(dx) >= hw + r || Math.abs(dz) >= hd + r) continue;
      const nx = dx - clamp(dx, -hw, hw), nz = dz - clamp(dz, -hd, hd);
      const d2 = nx * nx + nz * nz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2), k = (r - d) / d;
        p.x += nx * k; p.z += nz * k;
      } else {
        // Centre is inside: leave by the nearest face.
        const px = hw - Math.abs(dx), pz = hd - Math.abs(dz);
        if (px < pz) p.x = b.x + (dx < 0 ? -1 : 1) * (hw + r);
        else p.z = b.z + (dz < 0 ? -1 : 1) * (hd + r);
      }
    }
  }
}

/** Distance along a unit-length ray to a box, or Infinity. Zero if it starts inside. */
export function rayBox(ox: number, oz: number, dx: number, dz: number, b: Box): number {
  let near = 0, far = Infinity;
  for (const [o, d, c, half] of [[ox, dx, b.x, b.w / 2], [oz, dz, b.z, b.d / 2]] as const) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o - c) > half) return Infinity; continue; }
    const a = (c - half - o) / d, e = (c + half - o) / d;
    near = Math.max(near, Math.min(a, e));
    far = Math.min(far, Math.max(a, e));
  }
  return near <= far ? near : Infinity;
}

/** Distance along a unit-length ray to a circle, or Infinity. */
export function rayCircle(ox: number, oz: number, dx: number, dz: number, c: Vec2, r: number): number {
  const mx = c.x - ox, mz = c.z - oz, along = mx * dx + mz * dz;
  const off2 = mx * mx + mz * mz - along * along;
  if (off2 > r * r) return Infinity;
  const half = Math.sqrt(r * r - off2);
  if (along + half < 0) return Infinity;
  return Math.max(0, along - half);
}

/** Distance to the nearest box taller than `height`, up to `max`. */
export function rayWalls(ox: number, oz: number, dx: number, dz: number, boxes: readonly Box[], height: number, max: number): number {
  let best = max;
  for (const b of boxes) if (b.h > height) best = Math.min(best, rayBox(ox, oz, dx, dz, b));
  return best;
}
