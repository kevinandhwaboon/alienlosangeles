import { dist, type Vec2 } from '../core/math';
import { rayBox, type Box } from '../sim/collision';

const CELL = 0.5;

/** A spot beside low cover, with the direction the cover protects from. */
export interface CoverPoint extends Vec2 { nx: number; nz: number }

/** A* on a half-metre grid, plus the cover spots around every low block. Built once per level. */
export class Nav {
  readonly covers: CoverPoint[] = [];
  private readonly n: number;
  private readonly half: number;
  private readonly blocked: Uint8Array;
  private readonly fat: Box[];

  constructor(boxes: readonly Box[], radius: number, cover: { minHeight: number; maxHeight: number }, half = 20) {
    this.half = half;
    this.n = Math.round((half * 2) / CELL);
    this.blocked = new Uint8Array(this.n * this.n);
    this.fat = boxes.map((b) => ({ ...b, w: b.w + radius * 2, d: b.d + radius * 2 }));
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const p = this.centre(j * this.n + i);
      if (!this.open(p)) this.blocked[j * this.n + i] = 1;
    }
    const gap = radius + 0.12;
    for (const b of boxes) {
      if (b.h < cover.minHeight || b.h > cover.maxHeight) continue;
      for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        const width = nz ? b.w : b.d, count = Math.max(1, Math.floor(width / 1.1));
        for (let i = 0; i < count; i++) {
          const along = ((i + 0.5) / count - 0.5) * width;
          const p = { x: b.x + nx * (b.w / 2 + gap) + (nz ? along : 0), z: b.z + nz * (b.d / 2 + gap) + (nx ? along : 0), nx, nz };
          if (this.open(p)) this.covers.push(p);
        }
      }
    }
  }

  open(p: Vec2): boolean {
    if (Math.abs(p.x) > this.half || Math.abs(p.z) > this.half) return false;
    return !this.fat.some((b) => Math.abs(p.x - b.x) < b.w / 2 - 0.01 && Math.abs(p.z - b.z) < b.d / 2 - 0.01);
  }
  private centre(c: number): Vec2 { return { x: ((c % this.n) + 0.5) * CELL - this.half, z: (Math.floor(c / this.n) + 0.5) * CELL - this.half }; }

  /** Nearest open cell to a point. */
  private cell(p: Vec2): number {
    const i = Math.min(this.n - 1, Math.max(0, Math.floor((p.x + this.half) / CELL))), j = Math.min(this.n - 1, Math.max(0, Math.floor((p.z + this.half) / CELL)));
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= 6 && best < 0; r++) for (let y = Math.max(0, j - r); y <= Math.min(this.n - 1, j + r); y++) for (let x = Math.max(0, i - r); x <= Math.min(this.n - 1, i + r); x++) {
      const c = y * this.n + x;
      if (this.blocked[c]) continue;
      const d = dist(this.centre(c), p);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /** Can a unit walk straight from a to b? */
  straight(a: Vec2, b: Vec2): boolean {
    const d = dist(a, b);
    if (d < 0.01) return true;
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
    return this.fat.every((f) => rayBox(a.x, a.z, dx, dz, { ...f, w: f.w - 0.04, d: f.d - 0.04 }) >= d);
  }

  /** Waypoints from a to b, without a itself. Empty when there is no way. */
  path(a: Vec2, b: Vec2): Vec2[] {
    if (this.straight(a, b)) return [{ x: b.x, z: b.z }];
    const start = this.cell(a), goal = this.cell(b), N = this.n;
    if (start < 0 || goal < 0) return [];
    const cost = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N);
    const heap: [number, number][] = [], end = this.centre(goal);
    const push = (f: number, c: number) => {
      let i = heap.push([f, c]) - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; }
    };
    const pop = () => {
      const top = heap[0]!, last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l; if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; }
      }
      return top[1];
    };
    cost[start] = 0;
    push(0, start);
    while (heap.length) {
      const c = pop();
      if (c === goal) break;
      if (done[c]) continue;
      done[c] = 1;
      const x = c % N, y = (c / N) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const u = x + dx, v = y + dy, o = v * N + u;
        if ((!dx && !dy) || u < 0 || v < 0 || u >= N || v >= N || this.blocked[o] || done[o]) continue;
        // No squeezing diagonally between two corners.
        if (dx && dy && (this.blocked[y * N + u] || this.blocked[v * N + x])) continue;
        const g = cost[c]! + CELL * (dx && dy ? Math.SQRT2 : 1);
        if (g < cost[o]!) { cost[o] = g; from[o] = c; push(g + dist(this.centre(o), end), o); }
      }
    }
    if (from[goal]! < 0 && goal !== start) return [];
    const raw: Vec2[] = [{ x: b.x, z: b.z }];
    for (let c = goal; c !== start && c >= 0; c = from[c]!) raw.push(this.centre(c));
    raw.reverse();
    // Pull the string tight so units walk like people, not like chess pieces.
    const out: Vec2[] = [];
    let at = a;
    for (let i = 0; i < raw.length;) {
      let far = i;
      for (let k = raw.length - 1; k > i; k--) if (this.straight(at, raw[k]!)) { far = k; break; }
      out.push(raw[far]!);
      at = raw[far]!;
      i = far + 1;
    }
    return out;
  }
}
