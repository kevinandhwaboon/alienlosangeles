export interface Vec2 { x: number; z: number }

export const TAU = Math.PI * 2;
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Wraps an angle to (-PI, PI]. */
export function wrap(a: number): number {
  const w = ((a % TAU) + TAU) % TAU;
  return w > Math.PI ? w - TAU : w;
}
export const yawOf = (x: number, z: number) => Math.atan2(x, z);
export const lerpAngle = (a: number, b: number, t: number) => a + wrap(b - a) * t;
export function turnToward(from: number, to: number, maxStep: number): number {
  return wrap(from + clamp(wrap(to - from), -maxStep, maxStep));
}
export function approach(from: number, to: number, maxStep: number): number {
  return from + clamp(to - from, -maxStep, maxStep);
}
