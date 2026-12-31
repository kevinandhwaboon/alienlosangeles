import type { Tuning } from '../data';
import { clamp, rad, wrap, yawOf, type Vec2 } from './math';

/** Applies the radial dead zone and response curve to a stick. */
export function shapeStick(x: number, y: number, deadZone: number, curve: number): { x: number; y: number; mag: number } {
  const raw = Math.hypot(x, y);
  if (raw <= deadZone) return { x: 0, y: 0, mag: 0 };
  const mag = Math.pow(Math.min(1, (raw - deadZone) / (1 - deadZone)), curve);
  return { x: (x / raw) * mag, y: (y / raw) * mag, mag };
}

export interface AssistResult { yaw: number; onTarget: boolean }

/** The aim yaw after a light pull toward the target nearest the aim line. Strength 0 returns the input untouched. */
export function assistAim(from: Vec2, yaw: number, targets: readonly Vec2[], a: Tuning['input']['assist']): AssistResult {
  const cone = rad(a.coneDeg);
  let best = Infinity, pull = 0;
  for (const t of targets) {
    const dx = t.x - from.x, dz = t.z - from.z;
    if (Math.hypot(dx, dz) > a.maxRange) continue;
    const off = wrap(yawOf(dx, dz) - yaw);
    if (Math.abs(off) < Math.min(best, cone)) { best = Math.abs(off); pull = off; }
  }
  if (best === Infinity || a.strength <= 0) return { yaw, onTarget: false };
  // Strong on the line, fading to nothing at the edge of the cone, so it never snaps.
  const k = clamp(a.strength * a.pull * (1 - best / cone), 0, 1);
  return { yaw: wrap(yaw + pull * k), onTarget: true };
}
