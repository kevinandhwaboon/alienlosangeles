import { describe, expect, it } from 'vitest';
import { rad } from '../../src/core/math';
import { createTuning, type WeaponId } from '../../src/data';
import { armorZone, incomingAngleDeg } from '../../src/sim/armor';
import { World } from '../../src/sim/world';
import { idleCommand, type Unit } from '../../src/sim/types';

const setup = (boxes: ConstructorParameters<typeof World>[0]['boxes'] = []) =>
  new World({ boxes, tuning: createTuning(), seed: 1 });

/** Shot direction for a shooter standing `rightDeg` clockwise from where a unit with yaw 0 faces. */
const shotFrom = (rightDeg: number) => {
  const yaw = -rad(rightDeg);
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
};
const hitsToKill = (rightDeg: number, weapon: WeaponId = 'rifle') => {
  const w = setup(), u = w.spawn('wader', 0, 0, 0), d = shotFrom(rightDeg);
  let n = 0;
  while (u.state === 'active' && n < 100) { w.hitByBullet(u, w.tuning.weapons[weapon].damage, d.x, d.z); n++; }
  return n;
};
const run = (w: World, seconds: number, cmd = idleCommand()) => { for (let i = 0; i < Math.round(seconds * 60); i++) w.step(cmd); };

describe('wader armor', () => {
  it('takes 15 front, 5 right-flank and 3 core service rifle hits', () => {
    expect(hitsToKill(0)).toBe(15);
    expect(hitsToKill(-90)).toBe(15);
    expect(hitsToKill(90)).toBe(5);
    expect(hitsToKill(180)).toBe(3);
  });

  it.each([
    [59, 'front'], [61, 'flank'], [119, 'flank'], [121, 'core'],
    [-59, 'front'], [-61, 'front'], [-119, 'front'], [-121, 'core'],
  ] as const)('a shot from %i degrees lands on the %s', (angle, zone) => {
    const w = setup(), d = shotFrom(angle);
    expect(incomingAngleDeg(0, d.x, d.z)).toBeCloseTo(angle, 6);
    expect(armorZone(angle, w.tuning.units.wader.armor)).toBe(zone);
  });

  it("knows its right from its left: facing south, a shooter to the west is on its right", () => {
    const w = setup(), u = w.spawn('wader', 0, 0, 0);
    expect(w.hitByBullet(u, 1, 1, 0)).toBe('flank');
    expect(w.hitByBullet(u, 1, -1, 0)).toBe('front');
  });

  it('turns with the body', () => {
    const w = setup(), u = w.spawn('wader', 0, 0, Math.PI);
    expect(w.hitByBullet(u, 1, 0, -1)).toBe('core');
  });
});

describe('shooting', () => {
  const duel = (boxes: ConstructorParameters<typeof World>[0]['boxes'] = []) => {
    const w = setup(boxes), p = w.spawnPlayer(0, 10, Math.PI, 'rifle'), e = w.spawn('wader', 0, 0, Math.PI);
    return { w, p, e, cmd: { ...idleCommand(), fire: true, focus: true, aim: { x: 0, z: 0 } } };
  };

  it('kills through the trigger, from behind, with a real weapon', () => {
    const { w, e, cmd } = duel();
    run(w, 0.5, cmd);
    expect(e.state).toBe('dead');
  });

  it.each(['rifle', 'carbine', 'lmg'] as const)('%s fires at its listed rate', (id) => {
    const w = setup(), p = w.spawnPlayer(0, 10, Math.PI, id);
    p.weapon!.ammo = 1000;
    run(w, 5, { ...idleCommand(), fire: true });
    expect(p.weapon!.shots / 5).toBeCloseTo(w.tuning.weapons[id].roundsPerSecond, 0);
  });

  it('high cover stops bullets and low cover does not', () => {
    const wall = duel([{ x: 0, z: 5, w: 4, d: 0.5, h: 3 }]);
    run(wall.w, 1, wall.cmd);
    expect(wall.e.health).toBe(100);
    const low = duel([{ x: 0, z: 5, w: 4, d: 0.5, h: 0.9 }]);
    run(low.w, 1, low.cmd);
    expect(low.e.state).toBe('dead');
  });

  it('empties, reloads by itself, and draws down the reserve', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle'), full = p.weapon!.reserve;
    const cmd = { ...idleCommand(), fire: true, aim: { x: 0, z: 5 } };
    run(w, 3.1, cmd);
    expect(p.weapon!.reload).toBeGreaterThan(0);
    run(w, 2);
    expect(p.weapon!.ammo).toBe(30);
    expect(p.weapon!.reserve).toBe(full - 30);
  });

  it('bullets never hurt friendlies, and pass through to the enemy behind', () => {
    const { w, e, cmd } = duel();
    const friend = w.spawn('marine', 0, 5, 0);
    run(w, 1, cmd);
    expect(friend.health).toBe(100);
    expect(e.state).toBe('dead');
  });
});

describe('aim line', () => {
  it('reports the enemy a straight shot would hit, and nothing behind a wall or a crouched-behind barrier', () => {
    const wall = { x: 0, z: -4, w: 4, d: 0.5, h: 3 }, barrier = { ...wall, h: 0.9 };
    const see = (box: typeof wall | null, crouched = false) => {
      const w = setup(box ? [box] : []), p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), u = w.spawn('wader', 0, -4.8, 0);
      u.crouched = crouched;
      return w.trace(p, Math.PI, 45).target === u;
    };
    expect([see(null), see(wall), see(barrier), see(barrier, true)]).toEqual([true, false, true, false]);
  });
});

describe('frags', () => {
  it('lands where the marker says, held back by range and walls', () => {
    const w = setup([{ x: 0, z: -6, w: 4, d: 0.5, h: 3 }]), p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), { windUp, maxThrow } = w.tuning.units.frag;
    expect(w.fragTarget(p, { x: 40, z: 0 }).to.x).toBeCloseTo(maxThrow);
    const aim = { x: 0, z: -12 }, { to } = w.fragTarget(p, aim);
    expect(to.z).toBeGreaterThan(-6);
    w.step({ ...idleCommand(), frag: true, aim });
    run(w, windUp + 0.05);
    expect(w.frags[0]!.to).toEqual(to);
  });
  const blast = (u: (w: World) => Unit, boxes: ConstructorParameters<typeof World>[0]['boxes'] = []) => {
    const w = setup(boxes), t = u(w);
    w.explode(0, 0);
    return t;
  };
  it('ignore armor', () => expect(blast((w) => w.spawn('wader', 0, 1, 0)).state).toBe('dead'));
  it("hurt friendlies", () => expect(blast((w) => w.spawn('marine', 0, 3, 0)).health).toBeLessThan(100));
  it('are stopped by walls', () =>
    expect(blast((w) => w.spawn('wader', 0, 3, 0), [{ x: 0, z: 1.2, w: 6, d: 0.3, h: 3 }]).health).toBe(100));
  it('leave the hand after the wind-up, and no shots go off meanwhile', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle'), { windUp, followThrough } = w.tuning.units.frag;
    const cmd = { ...idleCommand(), fire: true, aim: { x: 0, z: 8 } };
    w.throwFrag(p, cmd.aim);
    expect(w.throwFrag(p, cmd.aim)).toBe(false);
    run(w, windUp - 0.05, cmd);
    expect([w.frags.length, p.frags, p.weapon!.shots]).toEqual([0, 2, 0]);
    run(w, 0.1, cmd);
    expect([w.frags.length, p.frags, p.weapon!.shots]).toEqual([1, 1, 0]);
    run(w, followThrough + 0.1, cmd);
    expect(p.weapon!.shots).toBeGreaterThan(0);
  });
  it('are not lost if the thrower goes down first', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    w.throwFrag(p, { x: 0, z: 8 });
    run(w, 0.1);
    w.hurt(p, 999);
    run(w, 1);
    expect([w.frags.length, p.frags]).toEqual([0, 2]);
  });
  it('bounce, roll and go off exactly where aimed, and rest on top of low cover', () => {
    const rest = (boxes: ConstructorParameters<typeof World>[0]['boxes']) => {
      const w = setup(boxes), p = w.spawnPlayer(0, 0, 0, 'rifle');
      w.throwFrag(p, { x: 0, z: 9 });
      const seen: unknown[] = [];
      let y = 0, bounces = 0;
      for (let i = 0; i < 150; i++) {
        w.step({ ...idleCommand(), aim: { x: 0, z: 9 } });
        if (w.frags[0]) y = w.frags[0].y;
        for (const e of w.takeEvents()) { if (e.type === 'bounce') bounces++; if (e.type === 'explosion') seen.push(e.x, e.z); }
      }
      expect(seen[0]).toBeCloseTo(0);
      expect(seen[1]).toBeCloseTo(9);
      expect(seen.length).toBe(2);
      return { y, bounces };
    };
    expect(rest([])).toEqual({ y: 0.1, bounces: 3 });
    expect(rest([{ x: 0, z: 9, w: 2, d: 1, h: 0.9 }]).y).toBeCloseTo(1);
  });
  it('go where they are thrown and use one up', () => {
    const w = setup(), p = w.spawnPlayer(0, 10, Math.PI, 'rifle'), e = w.spawn('wader', 0, 0, 0);
    w.step({ ...idleCommand(), frag: true, aim: { x: 0, z: 0 } });
    run(w, 2);
    expect(p.frags).toBe(1);
    expect(p.health).toBe(100);
    expect(e.state).toBe('dead');
  });
});

describe('player', () => {
  it.each([[{}, 4.5], [{ sprint: true }, 6.5], [{ focus: true }, 2.4], [{ sprint: true, fire: true }, 4.5]])('with %o moves at %f m/s', (extra, speed) => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    const cmd = { ...idleCommand(), moveX: 1, moveZ: 1, ...extra };
    run(w, 1, cmd);
    expect(Math.hypot(p.vx, p.vz)).toBeCloseTo(speed, 3);
  });

  it('cannot walk through walls', () => {
    const w = setup([{ x: 3, z: 0, w: 1, d: 10, h: 3 }]), p = w.spawnPlayer(0, 0, 0, 'rifle');
    run(w, 3, { ...idleCommand(), moveX: 1, sprint: true });
    expect(p.x).toBeCloseTo(2.5 - p.radius, 3);
  });

  it('heals to 50 after five quiet seconds, and no further', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    w.hurt(p, 80);
    run(w, 4.9);
    expect(p.health).toBe(20);
    run(w, 5);
    expect(p.health).toBe(50);
  });

  it('refills at a cache only when close', () => {
    const w = new World({ boxes: [], caches: [{ x: 5, z: 0 }], tuning: createTuning(), seed: 1 });
    const p = w.spawnPlayer(0, 0, 0, 'rifle');
    p.weapon!.reserve = 0;
    w.step({ ...idleCommand(), interact: true });
    expect(p.weapon!.reserve).toBe(0);
    p.x = 4;
    w.step({ ...idleCommand(), interact: true });
    expect(p.weapon!.reserve).toBe(180);
  });
});

it('replays the same fight from the same seed', () => {
  const play = (seed: number) => {
    const w = new World({ boxes: [], tuning: createTuning(), seed });
    w.spawnPlayer(0, 14, Math.PI, 'shotgun');
    const e = w.spawn('wader', 0, 0, 0);
    run(w, 1.5, { ...idleCommand(), fire: true });
    return e.health;
  };
  expect(play(123)).toBe(play(123));
  expect(new Set([1, 2, 3, 4, 5].map(play)).size).toBeGreaterThan(1);
});

it('dead waders are cleared away after 20 seconds', () => {
  const w = setup(), e = w.spawn('wader', 0, 0, 0);
  w.hurt(e, 999);
  run(w, 19.5);
  expect(w.units).toContain(e);
  run(w, 1);
  expect(w.units).not.toContain(e);
});
