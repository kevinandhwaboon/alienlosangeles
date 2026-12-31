import { deg, wrap, yawOf } from '../core/math';
import type { Tuning } from '../data';

export type ArmorZone = 'front' | 'flank' | 'core';

/** Degrees clockwise (toward the unit's right) from its facing to where the shot came from. */
export function incomingAngleDeg(facingYaw: number, shotDirX: number, shotDirZ: number): number {
  // Looking down with z to the south, a unit facing +z has its right side at -x, so right is decreasing yaw.
  return deg(wrap(facingYaw - yawOf(-shotDirX, -shotDirZ)));
}

/** Front plates run from 60 degrees on the right round to 120 on the left. The rear 120 degrees is the core. */
export function armorZone(angleDeg: number, armor: Tuning['units']['wader']['armor']): ArmorZone {
  if (angleDeg > armor.rearEdgeDeg || angleDeg < -armor.leftEdgeDeg) return 'core';
  return angleDeg > armor.rightEdgeDeg ? 'flank' : 'front';
}
