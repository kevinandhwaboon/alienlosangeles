import { describe, expect, it } from 'vitest';
import { rad } from '../../src/core/math';
import { createTuning, type WeaponId } from '../../src/data';
import { armorZone, incomingAngleDeg } from '../../src/sim/armor';
import { WaderAI } from '../../src/ai/wader';
import { World } from '../../src/sim/world';
import { idleCommand, type SimEvent, type ThrowKind, type Unit } from '../../src/sim/types';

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

/** Holds the throw button for a while, lets go, and follows it to the end. */
const toss = (w: World, kind: ThrowKind, held: number, aim = { x: 0, z: -40 }) => {
  run(w, held, { ...idleCommand(), hold: kind, aim });
  const events: SimEvent[] = [];
  let to = null as null | { x: number; z: number };
  for (let i = 0; i < 240; i++) {
    const before = w.player!.throwing && !w.player!.throwing.released ? w.throwTarget(w.player!).to : null;
    w.step({ ...idleCommand(), aim });
    if (before && w.frags.length) to ??= before;
    events.push(...w.takeEvents());
  }
  return { to: to!, events };
};
const READY = (w: World) => { const f = w.tuning.units.throwing; return f.draw + f.pin + f.coil + f.swing; };

describe('crouching to shoot', () => {
  it('tightens the cone slightly, through the shots too, and not while sprinting', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle'), open = w.spreadDeg(p, false), aimed = w.spreadDeg(p, true), k = w.tuning.units.cover.crouchSpread;
    run(w, 0.5, { ...idleCommand(), crouch: true });
    expect(w.spreadDeg(p, false)).toBeCloseTo(open * k);
    expect(w.spreadDeg(p, true)).toBeCloseTo(aimed * k);
    run(w, 0.5, { ...idleCommand(), crouch: true, fire: true });
    expect([p.crouched, p.steady]).toEqual([true, true]);
    run(w, 0.5, { ...idleCommand(), sprint: true, moveX: 1 });
    expect(p.steady).toBe(false);
  });
});

describe('throwing', () => {
  it('goes further the longer the button is held, up to a limit', () => {
    const reach = (held: number) => { const w = setup(); w.spawnPlayer(0, 0, Math.PI, 'rifle'); return -toss(w, 'frag', held).to.z; };
    const { minThrow, maxThrow } = createTuning().units.throwing, d = [0.02, 0.5, 1, 1.5, 3].map(reach);
    expect(d[0]).toBeLessThan(minThrow + 1);
    expect(d[1]).toBeGreaterThan(d[0]! + 1);
    expect(d[2]).toBeGreaterThan(d[1]! + 1);
    expect(d[3]).toBeCloseTo(maxThrow);
    expect(d[4]).toBeCloseTo(maxThrow);
  });
  it('lands where the marker says, held back by walls', () => {
    const w = setup([{ x: 0, z: -6, w: 4, d: 0.5, h: 3 }]);
    w.spawnPlayer(0, 0, Math.PI, 'rifle');
    const { to, events } = toss(w, 'frag', 2), boom = events.find((e) => e.type === 'explosion');
    expect(to.z).toBeGreaterThan(-6);
    expect(boom).toMatchObject(to);
  });
  it('is put away without using one up', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle');
    run(w, 1, { ...idleCommand(), hold: 'frag' });
    expect(p.throwing).not.toBeNull();
    w.step({ ...idleCommand(), putAway: true });
    run(w, 2);
    expect([p.throwing, w.frags.length, p.pouch.frag]).toEqual([null, 0, 2]);
  });
});

const street = (seenThrough: boolean) => {
  const w = setup(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle');
  new WaderAI(w);
  w.spawn('wader', 0, -9, 0);
  if (!seenThrough) w.clouds.push({ x: 0, z: -4.5, floor: 0, age: 1 });
  return { w, p };
};
const bolts = (w: World, seconds: number) => { let n = 0; for (let i = 0; i < seconds * 60; i++) { w.step(idleCommand()); n = Math.max(n, w.bolts.length); } return n; };

describe('smoke', () => {
  it('stops aliens seeing and shooting while it lasts, and no longer', () => {
    expect(bolts(street(true).w, 6)).toBeGreaterThan(0);
    const { w } = street(false);
    for (const u of w.units) if (u.kind === 'wader') u.frozen = false;
    expect(w.sees(w.units[1]!, w.player!)).toBe(false);
    expect(w.clear(w.units[1]!, w.player!)).toBe(true);
    expect(bolts(w, 3)).toBe(0);
    run(w, w.tuning.units.smoke.seconds);
    expect(w.clouds.length).toBe(0);
  });
  it('comes from the smoke grenade, and hurts nobody', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), { to, events } = toss(w, 'smoke', 0.4);
    expect(events.some((e) => e.type === 'smoke')).toBe(true);
    expect(w.clouds[0]).toMatchObject(to);
    expect([p.pouch.smoke, p.pouch.frag, p.health]).toEqual([1, 2, 100]);
  });
});

describe('flashbangs', () => {
  const bang = (boxes: ConstructorParameters<typeof World>[0]['boxes'] = []) => {
    const w = setup(boxes), p = w.spawnPlayer(0, 3, Math.PI, 'rifle'), a = w.spawn('wader', 2, 0, 0), m = w.spawn('marine', -2, 0, 0), far = w.spawn('wader', 0, -12, 0);
    w.flashbang(0, 0);
    return { w, p, stuns: [a, m, p, far].map((u) => u.stun > 0), health: [a, m, p].map((u) => u.health) };
  };
  it('stun aliens and Marines nearby alike, and do no damage', () => {
    const { w, p, stuns, health } = bang();
    expect(stuns).toEqual([true, true, true, false]);
    expect(health).toEqual([100, 100, 100]);
    run(w, 0.5, { ...idleCommand(), fire: true });
    expect(p.weapon!.shots).toBe(0);
    run(w, 5);
    expect(w.units.every((u) => u.stun === 0)).toBe(true);
  });
  it('are stopped by walls', () => expect(bang([{ x: 0, z: 1.5, w: 6, d: 0.3, h: 3 }]).stuns[2]).toBe(false));
});

describe('frags', () => {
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
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle'), windUp = READY(w), followThrough = w.tuning.units.throwing.follow;
    const cmd = { ...idleCommand(), fire: true, aim: { x: 0, z: 8 } };
    w.throwAt(p, 'frag', cmd.aim);
    expect(w.throwAt(p, 'frag', cmd.aim)).toBe(false);
    run(w, windUp - 0.05, cmd);
    expect([w.frags.length, p.pouch.frag, p.weapon!.shots]).toEqual([0, 2, 0]);
    run(w, 0.1, cmd);
    expect([w.frags.length, p.pouch.frag, p.weapon!.shots]).toEqual([1, 1, 0]);
    run(w, followThrough + 0.1, cmd);
    expect(p.weapon!.shots).toBeGreaterThan(0);
  });
  it('are not lost if the thrower goes down first', () => {
    const w = setup(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    w.throwAt(p, 'frag', { x: 0, z: 8 });
    run(w, 0.1);
    w.hurt(p, 999);
    run(w, 1);
    expect([w.frags.length, p.pouch.frag]).toEqual([0, 2]);
  });
  it('bounce, roll and go off exactly where aimed, and rest on top of low cover', () => {
    const rest = (boxes: ConstructorParameters<typeof World>[0]['boxes']) => {
      const w = setup(boxes), p = w.spawnPlayer(0, 0, 0, 'rifle');
      w.throwAt(p, 'frag', { x: 0, z: 9 });
      const seen: unknown[] = [];
      let y = 0, bounces = 0;
      for (let i = 0; i < 240; i++) {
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
    w.throwAt(p, 'frag', e);
    run(w, 4);
    expect(p.pouch.frag).toBe(1);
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
    w.step({ ...idleCommand(), interact: true, tend: true });
    expect(p.weapon!.reserve).toBe(0);
  });
  it('fills pouches one item at a time while the button is held, magazines first, and keeps what was taken', () => {
    const w = new World({ boxes: [], caches: [{ x: 5, z: 0 }], tuning: createTuning(), seed: 1 }), t = w.tuning.units.stocking;
    const p = w.spawnPlayer(4, 0, 0, 'rifle'), held = { ...idleCommand(), tend: true, fire: true, moveX: -1 };
    p.weapon!.reserve = 0; p.pouch.frag = p.pouch.smoke = 0;
    run(w, t.magazine * 2 + 0.1, held);
    expect([p.weapon!.reserve, p.pouch.frag, p.weapon!.shots]).toEqual([60, 0, 0]);
    run(w, 0.5);
    expect([p.stocking, p.weapon!.reserve]).toEqual([null, 60]);
    run(w, t.magazine * 4 + t.frag + 0.1, held);
    expect([p.weapon!.reserve, p.pouch.frag, p.pouch.smoke]).toEqual([180, 1, 0]);
    run(w, t.frag + t.smoke * 2 + 0.1, held);
    expect([p.pouch.frag, p.pouch.smoke, w.missing(p)]).toEqual([2, 2, null]);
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

describe('hit marks', () => {
  const marks = (w: World) => w.takeEvents().filter((e) => e.type === 'mark');
  it("tell the player about their own hits, where they landed, and the kill", () => {
    const w = new World({ boxes: [], tuning: createTuning(), seed: 2 }), p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), u = w.spawn('wader', 0, -6, 0), seen: ReturnType<typeof marks> = [];
    u.frozen = true;
    for (let i = 0; i < 1200 && u.state === 'active'; i++) { w.takeEvents(); w.step({ ...idleCommand(), aim: { x: 0, z: -20 }, fire: true }); p.weapon!.reserve = 90; seen.push(...marks(w)); }
    expect(u.state).toBe('dead');
    expect(seen.filter((e) => e.type === 'mark' && e.kill)).toHaveLength(1);
    expect(seen.length).toBeGreaterThan(3);
    for (const e of seen) if (e.type === 'mark') expect(Math.hypot(e.x - u.x, e.z - u.z)).toBeLessThan(u.radius + 0.05);
  });
  it('stay quiet for anyone else, for friends and for walls', () => {
    const w = new World({ boxes: [], tuning: createTuning(), seed: 2 }), p = w.spawnPlayer(0, 0, 0, 'rifle'), u = w.spawn('wader', 3, 0, 0);
    w.takeEvents();
    w.explode(1.5, 0, 'frag', u);
    expect(marks(w)).toHaveLength(0);
    w.heal(p); w.heal(u);
    w.explode(1.5, 0, 'frag', p);
    expect(marks(w)).toMatchObject([{ unit: u.id }]);
  });
});
