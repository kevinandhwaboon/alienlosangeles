import { describe, expect, it } from 'vitest';
import { WaderAI } from '../../src/ai/wader';
import { Nav } from '../../src/ai/nav';
import { dist, type Vec2 } from '../../src/core/math';
import { createTuning, type WeaponId } from '../../src/data';
import { arena } from '../../src/levels/arena';
import { levelBoxes } from '../../src/levels/collide';
import type { Box } from '../../src/sim/collision';
import { idleCommand, type PlayerCommand, type SimEvent, type Unit } from '../../src/sim/types';
import { World } from '../../src/sim/world';

const barrier: Box = { x: 0, z: 1, w: 2.4, d: 0.6, h: 0.9 };
const make = (boxes: Box[] = [], seed = 1) => {
  const w = new World({ boxes, tuning: createTuning(), seed });
  return { w, ai: new WaderAI(w) };
};
const run = (w: World, seconds: number, cmd: Partial<PlayerCommand> | (() => Partial<PlayerCommand>) = {}, until?: () => boolean) => {
  const events: (SimEvent & { at: number })[] = [], n = Math.round(seconds * 60);
  for (let i = 0; i < n && !until?.(); i++) {
    w.step({ ...idleCommand(), ...(typeof cmd === 'function' ? cmd() : cmd) });
    events.push(...w.takeEvents().map((e) => ({ ...e, at: w.time })));
  }
  return events;
};

describe('suppression', () => {
  const pinTime = (id: WeaponId) => {
    const w = new World({ boxes: [], tuning: createTuning(), seed: 1 }), e = w.spawn('wader', 0.9, 0, 0);
    // Just off the aim line: near misses alone have to do it.
    w.spawnPlayer(0, 10, Math.PI, id);
    e.health = e.maxHealth = 1e6;
    run(w, 6, { fire: true, focus: true, aim: { x: 0, z: 0 } }, () => e.pinned);
    return { w, e, time: w.time };
  };
  it('a machine gun pins in 1.0 to 1.5 s, and the target recovers after fire stops', () => {
    const { w, e, time } = pinTime('lmg');
    expect(time).toBeGreaterThan(1);
    expect(time).toBeLessThan(1.5);
    run(w, 1.5);
    expect(e.pinned).toBe(true);
    run(w, 2.5);
    expect(e.pinned).toBe(false);
  });
  it('one rifle takes about 3 s', () => expect(pinTime('rifle').time).toBeCloseTo(2.8, 0));
  it('never pins the player, but spreads their shots', () => {
    const { w } = make(), p = w.spawnPlayer(0, 0, 0, 'rifle'), calm = w.spreadDeg(p, false);
    w.suppress(p, 100);
    expect(p.pinned).toBe(false);
    expect(w.spreadDeg(p, false)).toBeGreaterThan(calm * 1.5);
  });
});

describe('low cover', () => {
  const facing = () => {
    const w = new World({ boxes: [barrier], tuning: createTuning(), seed: 1 });
    const e = w.spawn('wader', 0, 0.1, 0), p = w.spawnPlayer(0, 9, Math.PI, 'rifle');
    return { w, e, p };
  };
  it('stops bullets for a crouched unit, but only from the far side', () => {
    const { w, e, p } = facing();
    e.crouched = true;
    run(w, 1, { fire: true, focus: true, aim: { x: 0, z: 0 } });
    expect(e.health).toBe(100);
    p.x = 0; p.z = -8;
    run(w, 1, { fire: true, focus: true, aim: { x: 0, z: 0 } });
    expect(e.health).toBeLessThan(100);
  });
  it('does nothing for a unit that is standing', () => {
    const { w, e } = facing();
    run(w, 1, { fire: true, focus: true, aim: { x: 0, z: 0 } });
    expect(e.health).toBeLessThan(100);
  });
  it('protects the player only while they choose to crouch, and not while they shoot over it', () => {
    const w = new World({ boxes: [{ ...barrier, z: 0 }], tuning: createTuning(), seed: 1 });
    const p = w.spawnPlayer(0, 0.8, Math.PI, 'rifle'), e = w.spawn('wader', 0, -10, 0);
    w.tuning.units.wader.gun.spreadDeg = 0;
    const aim = { x: 0, z: -10 };
    run(w, 0.5, { aim, crouch: true });
    expect(p.crouched).toBe(true);
    w.fireBolt(e, 0);
    run(w, 1, { aim, crouch: true });
    expect(p.health).toBe(100);
    run(w, 0.1, { aim, crouch: true, fire: true });
    expect([p.crouched, w.ducked(p)]).toEqual([true, false]);
    run(w, 0.6, { aim, crouch: true });
    expect([p.crouched, w.ducked(p)]).toEqual([true, true]);
    run(w, 0.1, { aim });
    expect(p.crouched).toBe(false);
    w.fireBolt(e, 0);
    run(w, 1, { aim });
    expect(p.health).toBe(65);
  });
  it('gives nothing to a player crouched in the open, who also moves slower', () => {
    const w = new World({ boxes: [], tuning: createTuning(), seed: 1 });
    const p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), e = w.spawn('wader', 0, -10, 0);
    w.tuning.units.wader.gun.spreadDeg = 0;
    w.fireBolt(e, 0);
    run(w, 1, { crouch: true });
    expect(p.health).toBe(65);
    run(w, 1, { crouch: true, sprint: true, moveX: 1 });
    expect([p.crouched, p.vx.toFixed(2)]).toEqual([true, w.tuning.units.marine.crouchSpeed.toFixed(2)]);
  });
});

describe('coil gun', () => {
  it('warns for 0.6 s before every bolt, which flies at 18 m/s and can be sidestepped', () => {
    const { w } = make(), e = w.spawn('wader', 0, 0, 0), p = w.spawnPlayer(0, 9, Math.PI, 'rifle');
    w.cheats.noDamage = true;
    w.tuning.units.wader.gun.maxLead = 0;
    const log = run(w, 6), charges = log.filter((x) => x.type === 'charge'), bolts = log.filter((x) => x.type === 'bolt');
    expect(bolts.length).toBeGreaterThan(2);
    bolts.forEach((b, i) => expect(b.at - charges[i]!.at).toBeCloseTo(0.6, 1));
    expect(log.some((x) => x.type === 'boltHit' && x.unit === p.id)).toBe(true);
    let dir = 1;
    const dodging = run(w, 30, () => { if (Math.abs(p.x) > 4) dir = -Math.sign(p.x); return { moveX: dir }; });
    const thrown = dodging.filter((x) => x.type === 'bolt').length, hit = dodging.filter((x) => x.type === 'boltHit' && x.unit === p.id).length;
    expect(thrown).toBeGreaterThan(2);
    expect(hit / thrown).toBeLessThan(0.4);
    expect(e.state).toBe('active');
  });
});

describe('pathfinding', () => {
  const boxes = levelBoxes(arena), nav = new Nav(boxes, 0.45, { minHeight: 0.6, maxHeight: 1.35 });
  it('gets into the store and round the alley without touching a wall', () => {
    for (const [a, b] of [[{ x: 0, z: 12 }, { x: 12, z: -4 }], [{ x: 0, z: 10 }, { x: -15.4, z: -3 }]] as const) {
      const path = nav.path(a, b);
      expect(path.length).toBeGreaterThan(1);
      let at: Vec2 = a;
      for (const p of path) { expect(nav.straight(at, p)).toBe(true); at = p; }
      expect(dist(at, b)).toBeLessThan(0.01);
    }
  });
  it('finds cover on every side of the street barriers', () => expect(nav.covers.length).toBeGreaterThan(20));
});

describe('wader brain', () => {
  it('leaves the open for cover and shoots from there', () => {
    const { w } = make([barrier]), e = w.spawn('wader', 3, -4, 0);
    w.spawnPlayer(0, 11, Math.PI, 'rifle');
    w.cheats.noDamage = true;
    const log = run(w, 12);
    expect(w.besideCover(e)).toBe(true);
    expect(e.z).toBeLessThan(1);
    expect(log.filter((x) => x.type === 'bolt').length).toBeGreaterThan(3);
  });
  it('turns at 120 degrees a second at most, and 40 when pinned', () => {
    const { w } = make(), e = w.spawn('wader', 0, 0, Math.PI);
    w.spawnPlayer(0, 8, Math.PI, 'rifle');
    w.cheats.noDamage = true;
    const turned = () => { const y = e.yaw; run(w, 0.5); return Math.abs(Math.atan2(Math.sin(e.yaw - y), Math.cos(e.yaw - y))) * 57.2958; };
    expect(turned()).toBeLessThanOrEqual(60.01);
    e.yaw = Math.PI;
    w.suppress(e, 100);
    const slow = turned();
    expect(slow).toBeGreaterThan(18);
    expect(slow).toBeLessThanOrEqual(20.01);
  });
  it('stays pinned behind cover, then gets back into the fight', () => {
    const { w } = make([barrier]), e = w.spawn('wader', 0, 0.1, 0);
    w.spawnPlayer(0, 9, Math.PI, 'rifle');
    w.cheats.noDamage = true;
    run(w, 1);
    w.suppress(e, 100);
    run(w, 1);
    expect([e.brain!.state, e.crouched]).toEqual(['pinned', true]);
    run(w, 5);
    expect(e.brain!.state).not.toBe('pinned');
  });
  it('hunts a marine who breaks line of sight', () => {
    const w = new World({ boxes: levelBoxes(arena), tuning: createTuning(), seed: 2 });
    new WaderAI(w);
    const e = w.spawn('wader', 0, -6, 0), p = w.spawnPlayer(0, 6, Math.PI, 'rifle');
    w.cheats.noDamage = true;
    run(w, 3);
    p.x = -15.4; p.z = 3;
    expect(w.clear(e, p)).toBe(false);
    run(w, 30, {}, () => e.brain!.sees);
    expect(e.brain!.sees).toBe(true);
  });
});

/** Milestone 2's promise, played out by two scripted players against one Wader behind a barrier. */
describe('pin, then flank', () => {
  type Plan = 'hose' | 'peek' | 'flank';
  const fight = (seed: number, plan: Plan) => {
    const { w } = make([barrier], seed), e = w.spawn('wader', 0, 0.1, 0), p = w.spawnPlayer(0, 9, Math.PI, 'carbine');
    w.cheats.noDamage = true;
    let going = false;
    const act = (u: Unit): Partial<PlayerCommand> => {
      const aim = { x: e.x, z: e.z }, shoot = { aim, fire: true, focus: true };
      if (plan === 'hose') return shoot;
      // The best frontal play: save rounds until it stands up.
      if (plan === 'peek') return { ...shoot, fire: !e.crouched };
      if (e.pinned) going = true;
      if (!going) return shoot;
      const dx = u.x - e.x, dz = u.z - e.z, d = Math.hypot(dx, dz), facing = (Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / d;
      if (facing < -0.55 || (d < 3 && !e.pinned)) return shoot;
      const spot = u.z > 1 ? { x: -3.2, z: 0.6 } : { x: -1.6, z: -2.6 }, far = dist(u, spot);
      return { aim, sprint: true, moveX: (spot.x - u.x) / far, moveZ: (spot.z - u.z) / far };
    };
    const log = run(w, 60, () => act(p), () => e.state === 'dead');
    return { time: w.time, taken: log.filter((x) => x.type === 'boltHit' && x.unit === p.id).length, won: e.state === 'dead' };
  };
  it('beats every way of fighting from the front', () => {
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const play = (plan: Plan) => {
      const all = Array.from({ length: 20 }, (_, i) => fight(i + 1, plan)), r = { time: mean(all.map((x) => x.time)), taken: mean(all.map((x) => x.taken)), won: all.every((x) => x.won) };
      console.info(`${plan}: ${r.time.toFixed(1)} s, ${r.taken.toFixed(1)} hits taken`);
      return r;
    };
    const hose = play('hose'), peek = play('peek'), flank = play('flank');
    expect(flank.won).toBe(true);
    expect(flank.time).toBeLessThan(hose.time * 0.75);
    expect(flank.time).toBeLessThan(peek.time * 0.75);
    expect(flank.taken).toBeLessThan(hose.taken);
  });
});
