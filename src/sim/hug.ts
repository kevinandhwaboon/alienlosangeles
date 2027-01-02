import { STEP } from '../core/loop';
import { clamp, type Vec2 } from '../core/math';
import type { Tuning } from '../data';
import { resolveCircle, type Box } from './collision';
import type { Hug, Unit } from './types';

/** One side of a box, seen from where a unit stands. */
interface Face { box: Box; nx: number; nz: number; gap: number }

const along = (h: { nx: number }, at: Vec2) => (h.nx ? at.z : at.x);
const ends = (f: { nx: number; box: Box }): [number, number] => (f.nx ? [f.box.z - f.box.d / 2, f.box.z + f.box.d / 2] : [f.box.x - f.box.w / 2, f.box.x + f.box.w / 2]);
const gapTo = (f: { nx: number; nz: number; box: Box }, at: Vec2) => (at.x - f.box.x) * f.nx + (at.z - f.box.z) * f.nz - (f.nx ? f.box.w : f.box.d) / 2;

function faces(at: Vec2, boxes: readonly Box[], t: Tuning): Face[] {
  const c = t.units.cover, out: Face[] = [];
  for (const box of boxes) {
    if (box.h < c.minHeight) continue;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const f = { box, nx, nz }, gap = gapTo(f, at), [lo, hi] = ends(f), a = along(f, at);
      if (gap > 0 && gap <= c.takeWithin && a >= lo - c.edge && a <= hi + c.edge && hi - lo >= c.minWidth) out.push({ ...f, gap });
    }
  }
  return out.sort((a, b) => a.gap - b.gap);
}
const isLow = (b: Box, t: Tuning) => b.h <= t.units.muzzleHeight;

/** The cover a unit pushing in direction (mx, mz) would take, if there is any within reach. */
export function takeCover(at: Vec2, mx: number, mz: number, boxes: readonly Box[], t: Tuning): Hug | null {
  const len = Math.hypot(mx, mz), f = faces(at, boxes, t).find((q) => -(mx * q.nx + mz * q.nz) / len > 0.7);
  return f ? { box: f.box, nx: f.nx, nz: f.nz, low: isLow(f.box, t), lean: 0, out: 0, past: 0, engaged: 0, leaned: 0, still: false } : null;
}

/** The velocity that keeps a unit against its cover, slides it along and leans it out. Null once it has stepped away. */
export function slide(u: Unit, h: Hug, mx: number, mz: number, sprint: boolean, shoot: { past: boolean; peek: boolean; x: number; z: number }, boxes: readonly Box[], t: Tuning): (Vec2 & { back: boolean }) | null {
  const c = t.units.cover, away = mx * h.nx + mz * h.nz, push = h.nx ? mz : mx;
  h.out = away > 0.4 ? h.out + STEP : 0;
  if (h.out > c.leaveSeconds || (sprint && Math.hypot(mx, mz) > 0.3 && away > -0.5)) return null;

  const a = along(h, u), [lo, hi] = ends(h), first = lo + c.edge, last = hi - c.edge;
  const next = (side: number) => {
    const spot = (side > 0 ? hi : lo) + side * 0.4, at = h.nx ? { x: u.x, z: spot } : { x: spot, z: u.z };
    return faces(at, boxes, t).find((f) => f.box !== h.box && f.nx === h.nx && f.nz === h.nz && Math.abs(gapTo(f, u) - gapTo(h, u)) < 0.2);
  };
  // Round the nearer corner, if it is close, nothing carries the wall on, and there is room to stand there.
  const aimed = h.nx ? shoot.z : shoot.x, both = Math.max(hi - a, a - lo) <= c.leanWithin;
  const side = h.lean || (both && Math.abs(aimed) > 0.2 ? Math.sign(aimed) : hi - a < a - lo ? 1 : -1), spot = side > 0 ? hi + u.radius + c.leanOut : lo - u.radius - c.leanOut;
  const open = () => {
    const at = h.nx ? { x: u.x, z: spot } : { x: spot, z: u.z }, free = { ...at };
    resolveCircle(free, u.radius, boxes);
    return !next(side) && Math.hypot(free.x - at.x, free.z - at.z) < 0.05;
  };
  const near = Math.min(hi - a, a - lo) <= c.leanWithin;
  // Pointing alone is enough to peek, if it points past this corner and not back along the wall.
  const wanted = shoot.past || (shoot.peek && aimed * side > -c.peekBack);
  h.lean = !h.low && wanted && (h.lean !== 0 || (near && open())) ? side : 0;

  let v = push * c.slideSpeed, back = false;
  if (h.lean) v = clamp((spot - a) * 12, -c.leanSpeed, c.leanSpeed);
  else if (a < first - 0.02 || a > last + 0.02) { v = clamp((clamp(a, first, last) - a) * c.returnGain, -c.returnSpeed, c.returnSpeed); back = true; }
  const way = Math.sign(push), stuck = !h.lean && Math.abs(push) > 0.5 && (way > 0 ? a >= last - 0.02 : a <= first + 0.02);
  if (stuck) {
    const on = next(way);
    if (on) { h.box = on.box; h.low = isLow(on.box, t); v = push * c.slideSpeed; }
    else { v = 0; h.past += STEP; if (h.past > c.edgeSeconds) return null; }
  } else h.past = 0;
  const hold = clamp((u.radius + 0.01 - gapTo(h, u)) * 12, -c.leanSpeed, c.leanSpeed);
  return h.nx ? { x: hold * h.nx, z: v, back } : { x: v, z: hold * h.nz, back };
}

/** Keeps track of a lean. True when the left stick calls it off: the unit is then out of cover for good. */
export function calledOff(h: Hug, stick: number, t: Tuning): boolean {
  if (!h.lean) { h.leaned = 0; h.still = false; return false; }
  h.leaned += STEP;
  if (stick < 0.15) h.still = true;
  // Sliding up to the corner with the stick still pushed is not a change of mind yet.
  return stick >= 0.3 && (h.still || h.leaned > t.units.cover.leanGrace);
}

/** True once a unit leaning out of tall cover stands clear of the corner. */
export function leantOut(u: Unit, h: Hug): boolean {
  const a = along(h, u), [lo, hi] = ends(h);
  return h.lean > 0 ? a > hi + u.radius * 0.8 : a < lo - u.radius * 0.8;
}
