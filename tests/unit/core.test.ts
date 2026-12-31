import { expect, it } from 'vitest';
import { assistAim, shapeStick } from '../../src/core/aim';
import { FixedClock, STEP } from '../../src/core/loop';
import { rad } from '../../src/core/math';
import { defaults } from '../../src/data';
import { arena } from '../../src/levels/arena';
import { levelBoxes } from '../../src/levels/collide';

it('ignores stick drift and still reaches full tilt', () => {
  expect(shapeStick(0.1, 0.1, 0.15, 1.5).mag).toBe(0);
  expect(shapeStick(1, 0, 0.15, 1.5).x).toBeCloseTo(1);
});

it('pulls aim toward a target in the cone, never past it, and is off at zero', () => {
  const from = { x: 0, z: 0 }, target = [{ x: 0, z: 10 }], a = defaults.input.assist;
  const near = assistAim(from, rad(2), target, a);
  expect(near.onTarget).toBe(true);
  expect(near.yaw).toBeLessThan(rad(2));
  expect(near.yaw).toBeGreaterThanOrEqual(0);
  expect(assistAim(from, rad(6), target, a)).toEqual({ yaw: rad(6), onTarget: false });
  expect(assistAim(from, rad(2), target, { ...a, strength: 0 }).yaw).toBe(rad(2));
});

it('runs 60 steps a second at any screen rate, slows down, and single-steps', () => {
  for (const [hz, scale] of [[120, 1], [60, 1], [45, 1], [60, 0.25]] as const) {
    const c = new FixedClock();
    let n = 0;
    c.scale = scale;
    for (let i = 0; i < hz * 2; i++) c.advance(1 / hz, () => n++);
    expect(Math.abs(n - 120 * scale)).toBeLessThanOrEqual(1);
  }
  const c = new FixedClock();
  let n = 0;
  c.paused = true;
  c.advance(1, () => n++);
  c.queueStep();
  c.advance(STEP, () => n++);
  c.advance(STEP, () => n++);
  expect(n).toBe(1);
});

it('keeps the spawn and the ammo cache clear of cover', () => {
  for (const p of [arena.playerSpawn, ...arena.caches]) {
    for (const b of levelBoxes(arena)) {
      const inside = Math.abs(p.x - b.x) < b.w / 2 + 0.4 && Math.abs(p.z - b.z) < b.d / 2 + 0.4;
      expect(inside).toBe(false);
    }
  }
});
