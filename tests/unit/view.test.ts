import { describe, expect, it } from 'vitest';
import { defaults } from '../../src/data';
import { arena } from '../../src/levels/arena';
import { entryFor, onScreen } from '../../src/sim/view';
import type { Unit } from '../../src/sim/types';

const c = defaults.camera, at = (x: number, z: number, yaw: number) => ({ x, z, yaw }) as Unit;

describe('arrivals and the camera', () => {
  it('knows what the player can see', () => {
    const p = at(0, 0, Math.PI);
    expect(onScreen(c, p, { x: 0, z: -15 })).toBe(true);
    expect(onScreen(c, p, { x: 0, z: 18.5 })).toBe(false);
    expect(onScreen(c, p, { x: -24, z: 0 })).toBe(false);
  });

  it('brings every group in from off screen, anywhere in the arena that has such an entrance', () => {
    for (let x = -6; x <= 6; x += 3) for (let z = -15; z <= 15; z += 3) for (let yaw = 0; yaw < 6; yaw += 0.8) {
      const p = at(x, z, yaw), gap = (e: { x: number; z: number }) => Math.hypot(e.x - x, e.z - z);
      const hidden = arena.entries.some((e) => gap(e) >= 14 && !onScreen(c, p, e));
      entryFor(c, p, arena.entries, gap, 14, (from) => {
        if (hidden) for (const e of from) expect(onScreen(c, p, e)).toBe(false);
        return from[0]!;
      });
      expect(hidden).toBe(true);
    }
  });
});
