import { rad, type Vec2 } from '../core/math';
import type { Tuning } from '../data';
import type { Unit } from './types';

const SCREEN = 16 / 9, TALL = 2.5;

/** The point on the ground the camera settles on while `player` looks ahead. */
export const viewCentre = (c: Tuning['camera'], player: Vec2 & { yaw: number }): Vec2 => ({ x: player.x + Math.sin(player.yaw) * c.lookAhead, z: player.z + Math.cos(player.yaw) * c.lookAhead });

/** How near the edge of a 16:9 screen centred on `centre` a point shows: 0 in the middle, 1 at the edge, more beyond it. */
export function toEdge(c: Tuning['camera'], centre: Vec2, at: Vec2, y = 0): number {
  const pitch = rad(c.pitchDeg), s = Math.sin(pitch), k = Math.cos(pitch), half = Math.tan(rad(c.fovDeg) / 2);
  const back = c.distance * k - (at.z - centre.z), drop = c.distance * s - y, depth = drop * s + back * k;
  return depth > 0 ? Math.max(Math.abs(back * s - drop * k), Math.abs(at.x - centre.x) / SCREEN) / (depth * half) : Infinity;
}

/** Whether an alien standing at `at` would show on a 16:9 screen following `player`, so that arrivals can come from out of sight. */
export function onScreen(c: Tuning['camera'], player: Unit, at: Vec2): boolean {
  const centre = viewCentre(c, player);
  return [0, TALL].some((y) => toEdge(c, centre, at, y) < 1);
}

/** Where the next group comes in: far from every marine and out of sight if it can be, else just far, else the farthest there is. */
export function entryFor(c: Tuning['camera'], player: Unit | null, entries: readonly Vec2[], gap: (e: Vec2) => number, least: number, pick: (from: Vec2[]) => Vec2): Vec2 {
  const far = entries.filter((e) => gap(e) >= least), unseen = player ? far.filter((e) => !onScreen(c, player, e)) : far;
  return unseen.length ? pick(unseen) : far.length ? pick(far) : [...entries].sort((a, b) => gap(b) - gap(a))[0]!;
}
