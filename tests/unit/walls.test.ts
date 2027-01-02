import { describe, expect, it } from 'vitest';
import { createTuning, type WeaponId } from '../../src/data';
import type { Box } from '../../src/sim/collision';
import { idleCommand, type PlayerCommand } from '../../src/sim/types';
import { World } from '../../src/sim/world';

const WALL: Box = { x: 0, z: -2, w: 5, d: 0.5, h: 3 }, LOW: Box = { ...WALL, h: 0.9 }, NORTH = { x: 0, z: -30 };
const make = (boxes: Box[], weapon: WeaponId = 'carbine', x = 0, z = 0) => {
  const w = new World({ boxes, tuning: createTuning(), seed: 1 }), p = w.spawnPlayer(x, z, Math.PI, weapon);
  const go = (seconds: number, cmd: Partial<PlayerCommand> = {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) w.step({ ...idleCommand(), aim: { x: p.x, z: -30 }, ...cmd }); };
  /** Walks into the wall, lets go, and pushes again. */
  const cover = () => { go(0.8, { moveZ: -1 }); go(0.1); go(0.3, { moveZ: -1 }); };
  return { w, p, go, cover };
};

describe('a weapon with no room', () => {
  it('points up or down by its length, cannot fire, and comes back level when there is room', () => {
    for (const [weapon, way] of [['carbine', 'up'], ['lmg', 'down']] as const) {
      const { p, go } = make([WALL], weapon);
      go(0.1);
      expect(p.tucked).toBe(null);
      go(0.8, { moveZ: -1 });
      expect(p.tucked).toBe(way);
      go(0.5, { fire: true });
      expect(p.weapon!.shots).toBe(0);
      go(0.3, { fire: true, aim: { x: 0, z: 30 } });
      expect(p.tucked).toBe(null);
      expect(p.weapon!.shots).toBeGreaterThan(0);
    }
  });
  it('leaves short weapons usable closer to a wall than long ones', () => {
    // How near each can be brought to a wall before it has to be tucked away.
    const nearest = (weapon: WeaponId) => {
      const { w, p } = make([WALL], weapon);
      let gap = 3;
      for (; gap > 0.4; gap -= 0.01) { p.z = WALL.z + WALL.d / 2 + gap; if (w.muzzleRoom(p, Math.PI, w.tuning.weapons[weapon].length) < w.tuning.weapons[weapon].length) break; }
      return gap;
    };
    const order = (['sidearm', 'carbine', 'shotgun', 'rifle', 'lmg', 'scoped'] as const).map(nearest);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[3]! - order[1]!).toBeGreaterThan(0.15);
    // At the same spot, the carbine fires and the rifle cannot.
    const shots = (weapon: WeaponId) => { const { p, go } = make([WALL], weapon, 0, WALL.z + WALL.d / 2 + 1.07); go(0.4, { fire: true }); return p.weapon!.shots; };
    expect(shots('carbine')).toBeGreaterThan(0);
    expect(shots('rifle')).toBe(0);
  });
  it('counts the barrel, which sits to the right of the body', () => {
    // Facing north past the end of a wall: the body is clear of it, the right shoulder is not.
    const end: Box = { x: 2.55, z: -1, w: 5, d: 0.5, h: 3 }, { p, go } = make([end], 'rifle');
    p.x = -0.05;
    go(0.1);
    expect(p.tucked).toBe('up');
  });
  it('still fires at an alien standing between it and the wall, and over low cover', () => {
    const near = make([WALL], 'carbine', 0, -0.9);
    near.w.spawn('wader', 0, -1.3, 0).frozen = true;
    near.go(0.3, { fire: true });
    expect(near.p.weapon!.shots).toBeGreaterThan(0);
    const low = make([LOW]);
    low.go(0.8, { moveZ: -1 });
    low.go(0.3, { fire: true });
    expect([low.p.tucked, low.p.weapon!.shots > 0]).toEqual([null, true]);
  });
});

describe('taking cover', () => {
  it('needs the stick let go first, then puts the back to the wall', () => {
    const { p, go } = make([WALL]);
    go(1.5, { moveZ: -1 });
    expect(p.hug).toBe(null);
    go(0.1);
    go(0.3, { moveZ: -1 });
    expect(p.hug).toMatchObject({ nz: 1, low: false });
    expect(Math.abs(p.yaw)).toBeLessThan(0.01);
    go(0.5);
    expect(p.hug).not.toBe(null);
  });
  it('slides along the wall, stops at its end, and carries on to a wall that continues it', () => {
    const one = make([WALL]), two = make([WALL, { ...WALL, x: 5 }]);
    for (const m of [one, two]) { m.cover(); m.go(0.95, { moveX: 1 }); }
    expect(one.p.x).toBeGreaterThan(2);
    for (const m of [one, two]) m.go(0.35, { moveX: 1 });
    expect(one.p.x).toBeLessThan(2.5);
    expect(two.p.x).toBeGreaterThan(2.7);
    expect(two.p.hug).not.toBe(null);
  });
  it('ends by pulling away or sprinting', () => {
    for (const cmd of [{ moveZ: 1 }, { moveX: 1, sprint: true }]) {
      const { p, go, cover } = make([WALL]);
      cover();
      go(0.3, cmd);
      expect(p.hug).toBe(null);
    }
  });
  it('leans out past a corner to shoot, and comes back', () => {
    const { w, p, go, cover } = make([WALL], 'carbine', 2);
    cover();
    go(0.6, { focus: true, fire: true });
    expect(p.x).toBeGreaterThan(2.5 + p.radius * 0.8);
    expect(p.weapon!.shots).toBeGreaterThan(0);
    expect(w.clear(p, NORTH)).toBe(true);
    go(1.5);
    expect(p.x).toBeLessThan(2.5);
    expect(w.clear(p, { x: p.x, z: -30 })).toBe(false);
  });
  it('does not shoot into the wall from the middle of it', () => {
    const { p, go, cover } = make([WALL]);
    cover();
    go(0.6, { fire: true });
    expect([p.weapon!.shots, p.hug?.lean]).toEqual([0, 0]);
  });
  it('crouches behind low cover without the crouch button, and shoots over it', () => {
    const { w, p, go, cover } = make([LOW]);
    cover();
    expect([p.crouched, w.ducked(p)]).toEqual([true, true]);
    go(0.6, { fire: true });
    expect(p.weapon!.shots).toBeGreaterThan(0);
    expect([p.crouched, w.ducked(p)]).toEqual([true, false]);
  });

  // Wall from x -2.5 to 2.5, seen from the south. Its right-hand end is at 2.5.
  const atCorner = (side: 1 | -1) => { const g = make([WALL], 'carbine', side * 2); g.cover(); g.go(0.6, { moveX: side }); g.go(0.2); return g; };
  const past = (side: number) => ({ point: true, aim: { x: side * 8, z: -12 } });
  it('peeks out of either corner when aiming past it, without a shot, and comes back when the aim is let go', () => {
    for (const side of [1, -1] as const) {
      const { p, go } = atCorner(side), home = p.x;
      go(0.6, past(side));
      expect([p.hug?.lean, p.aiming, Math.abs(p.x) > 2.7]).toEqual([side, true, true]);
      go(1);
      expect([p.hug?.lean, p.aiming]).toEqual([0, false]);
      expect(Math.abs(p.x - home)).toBeLessThan(0.1);
    }
  });
  it('does not peek when aiming back along the wall, or away from a corner', () => {
    const { p, go } = atCorner(1);
    go(0.5, { point: true, aim: { x: -12, z: -4 } });
    expect(p.hug?.lean).toBe(0);
    const mid = make([WALL]); mid.cover();
    mid.go(0.5, past(1));
    expect(mid.p.hug?.lean).toBe(0);
  });
  it('is out of cover for good once the left stick moves during a peek', () => {
    const { p, go } = atCorner(1);
    go(0.6, past(1));
    go(0.1, { ...past(1), moveX: 1 });
    expect(p.hug).toBeNull();
    go(0.3, past(1));
    const x = p.x;
    go(1);
    expect([p.hug, Math.abs(p.x - x) < 0.1]).toEqual([null, true]);
  });

  it('is back against the wall within a quarter of a second of letting the aim go', () => {
    for (const aim of [past(1), { ...past(1), focus: true }]) {
      const { p, go } = atCorner(1), home = p.x;
      go(0.6, aim);
      go(0.25);
      expect([Math.abs(p.x - home) < 0.06, p.hug?.lean, Math.abs(Math.sin(p.yaw)) < 0.3 && Math.cos(p.yaw) > 0]).toEqual([true, 0, true]);
    }
  });
});
