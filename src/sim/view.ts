import { rad, type Vec2 } from '../core/math';
import type { Tuning } from '../data';
import type { Unit } from './types';

const SCREEN = 16 / 9, TALL = 2.5;

/** Whether an alien standing at `at` would show on a 16:9 screen following `player`, so that arrivals can come from out of sight. */
export function onScreen(c: Tuning['camera'], player: Unit, at: Vec2): boolean {
  const pitch = rad(c.pitchDeg), s = Math.sin(pitch), k = Math.cos(pitch), half = Math.tan(rad(c.fovDeg) / 2);
  const dx = at.x - player.x - Math.sin(player.yaw) * c.lookAhead, back = c.distance * k - (at.z - player.z - Math.cos(player.yaw) * c.lookAhead);
  return [0, TALL].some((y) => {
    const drop = c.distance * s - y, depth = drop * s + back * k, up = back * s - drop * k;
    return depth > 0 && Math.abs(up) < depth * half && Math.abs(dx) < depth * half * SCREEN;
  });
}

/** Where the next group comes in: far from every marine and out of sight if it can be, else just far, else the farthest there is. */
export function entryFor(c: Tuning['camera'], player: Unit | null, entries: readonly Vec2[], gap: (e: Vec2) => number, least: number, pick: (from: Vec2[]) => Vec2): Vec2 {
  const far = entries.filter((e) => gap(e) >= least), unseen = player ? far.filter((e) => !onScreen(c, player, e)) : far;
  return unseen.length ? pick(unseen) : far.length ? pick(far) : [...entries].sort((a, b) => gap(b) - gap(a))[0]!;
}
