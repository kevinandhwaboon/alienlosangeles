import { describe, expect, it } from 'vitest';
import { SquadAI } from '../../src/ai/squad';
import { WaderAI } from '../../src/ai/wader';
import { dist } from '../../src/core/math';
import { createTuning } from '../../src/data';
import { arena } from '../../src/levels/arena';
import { levelBoxes } from '../../src/levels/collide';
import { Survival } from '../../src/sim/survival';
import { idleCommand, type MateRole, type PlayerCommand, type SimEvent } from '../../src/sim/types';
import { toEdge, viewCentre } from '../../src/sim/view';
import { World } from '../../src/sim/world';

const make = (level = false, seed = 1) => {
  const w = new World({ boxes: level ? levelBoxes(arena) : [], caches: arena.caches, tuning: createTuning(), seed });
  return { w, ai: new WaderAI(w), squadAi: new SquadAI(w) };
};
const run = (w: World, seconds: number, cmd: Partial<PlayerCommand> = {}, each?: () => void) => {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) { w.step({ ...idleCommand(), ...cmd }); events.push(...w.takeEvents()); each?.(); }
  return events;
};

describe('casualties', () => {
  it('a Marine bleeds out in 45 s and is then lost, and the body is cleared away', () => {
    const { w } = make(), m = w.spawnMate('rifleman', 0, 0, 0);
    w.hurt(m, 1000);
    expect(m.state).toBe('down');
    run(w, 44.9);
    expect(m.state).toBe('down');
    expect(run(w, 0.2).some((e) => e.type === 'lost' && e.unit === m.id)).toBe(true);
    expect(m.state).toBe('dead');
    run(w, 25);
    expect(w.squad).toEqual([]);
  });
  it('the player revives in 8 s by holding the button, and the bleeding stops meanwhile', () => {
    const { w } = make(), p = w.spawnPlayer(0, 0, 0, 'rifle'), m = w.spawnMate('gunner', 0.8, 0, 0);
    w.hurt(m, 1000);
    run(w, 1);
    const bleed = m.bleed;
    run(w, 7.9, { tend: true, fire: true });
    expect([m.state, m.bleed, p.weapon!.shots]).toEqual(['down', bleed, 0]);
    run(w, 0.2, { tend: true });
    expect([m.state, m.health]).toEqual(['active', w.tuning.squad.reviveHealth]);
  });
  it('letting go loses the progress bit by bit', () => {
    const { w } = make(), m = (w.spawnPlayer(0, 0, 0, 'rifle'), w.spawnMate('gunner', 0.8, 0, 0));
    w.hurt(m, 1000);
    run(w, 4, { tend: true });
    expect(m.revive).toBeCloseTo(0.5);
    run(w, 2);
    expect(m.revive).toBe(0);
  });
  it('the corpsman comes when the player calls, and revives them in 4 s', () => {
    const { w } = make(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    w.spawnMate('corpsman', 0, 1, 0);
    w.hurt(p, 1000);
    w.step({ ...idleCommand(), interact: true });
    run(w, 3.9);
    expect(p.state).toBe('down');
    run(w, 0.8);
    expect(p.state).toBe('active');
  });
  it('someone else steps in, more slowly, when the corpsman is out', () => {
    const { w } = make(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    w.hurt(w.spawnMate('corpsman', 6, 6, 0), 1000);
    w.spawnMate('rifleman', 0, 1, 0);
    w.hurt(p, 1000);
    w.step({ ...idleCommand(), interact: true });
    run(w, 7.5);
    expect(p.state).toBe('down');
    run(w, 1.5);
    expect(p.state).toBe('active');
  });
  it('nobody goes to a casualty without an order, and the order can be called off', () => {
    const { w } = make(), help = { ...idleCommand(), order: { type: 'revive' as const, at: { x: 0, z: -9 } } };
    w.spawnPlayer(0, 0, Math.PI, 'rifle');
    w.spawnMate('corpsman', 1, 2, 0); w.spawnMate('rifleman', -1, 2, 0);
    const m = w.spawnMate('gunner', 0, -9, 0);
    w.hurt(m, 1000);
    run(w, 10);
    expect([m.revive, w.squad.some((u) => u.state === 'active' && dist(u, m) < 5)]).toEqual([0, false]);
    w.step(help);
    expect(w.orders.revive?.patient).toBe(m.id);
    w.step(help);
    expect(w.orders.revive).toBeNull();
    w.step(help);
    run(w, 9);
    expect(m.state).toBe('active');
    expect(w.orders.revive).toBeNull();
  });
  it('the rifleman flashes a knot of aliens, but not with a Marine beside them', () => {
    const go = (friend: boolean) => {
      const { w, ai } = make(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle');
      ai.frozen = true;
      w.spawnMate('rifleman', 1, 1, Math.PI);
      for (const x of [-1, 1]) { const e = w.spawn('wader', x, -11, 0); e.health = e.maxHealth = 1e6; }
      if (friend) w.spawn('marine', 0, -9, 0).frozen = true;
      return { p, flashes: run(w, 5).filter((e) => e.type === 'flash').length };
    };
    expect(go(false).flashes).toBe(1);
    expect(go(false).p.stun).toBe(0);
    expect(go(true).flashes).toBe(0);
  });
  it('friendly bullets do nothing to the squad, and the player frag does', () => {
    const { w, squadAi } = make(), m = (w.spawnPlayer(0, 0, 0, 'rifle'), w.spawnMate('gunner', 0, 3, 0));
    squadAi.frozen = true;
    run(w, 1, { fire: true, aim: { x: 0, z: 10 } });
    expect(m.health).toBe(100);
    w.explode(0, 3);
    expect(m.state).toBe('down');
  });
});

describe('orders', () => {
  it('follows, holds near the spot, and comes back when called', () => {
    const { w } = make(true), p = w.spawnPlayer(0, 14, Math.PI, 'rifle'), far = () => Math.max(...w.squad.map((u) => dist(u, w.orders.at ?? p)));
    w.spawnSquad(p, Math.PI);
    run(w, 5, { moveZ: -1 });
    run(w, 3);
    expect(far()).toBeLessThan(16);
    w.step({ ...idleCommand(), order: { type: 'hold', at: { x: 0, z: 12 } } });
    run(w, 6, { moveZ: -1 });
    expect(w.squad.every((u) => dist(u, { x: 0, z: 12 }) <= w.tuning.squad.holdRadius)).toBe(true);
    w.step({ ...idleCommand(), order: { type: 'follow' } });
    run(w, 8);
    expect(far()).toBeLessThan(16);
  });
  it('spreads out into cover, stays there, and moves up only when about to leave the screen', () => {
    const { w } = make(true), p = w.spawnPlayer(0, 8, Math.PI, 'rifle'), c = w.tuning.camera;
    w.spawnSquad(p, Math.PI);
    const places = () => w.squad.map((u) => ({ x: u.x, z: u.z })), walk = { moveZ: -1, aim: { x: 0, z: -40 } }, look = { aim: { x: 0, z: -40 } };
    run(w, 6, look);
    for (const u of w.squad) for (const o of [p, ...w.squad]) if (o !== u) expect(dist(u, o)).toBeGreaterThan(2);
    expect(w.squad.filter((u) => u.mate!.cover).length).toBeGreaterThanOrEqual(2);
    // A small step moves nobody, and neither does a look around.
    const before = places();
    run(w, 0.15, walk);
    run(w, 2, look);
    run(w, 0.3, { aim: { x: 0, z: 40 } });
    run(w, 1, look);
    w.squad.forEach((u, i) => expect(dist(u, before[i]!)).toBeLessThan(0.5));
    run(w, 3, walk);
    run(w, 5, look);
    for (const [i, u] of w.squad.entries()) { expect(dist(u, before[i]!)).toBeGreaterThan(2); expect(toEdge(c, viewCentre(c, p), u)).toBeLessThan(0.95); }
  });
  it('shifts to the other side of cover when an alien comes at it from behind', () => {
    const w = new World({ boxes: [{ x: 7, z: 0, w: 2.4, d: 0.6, h: 0.9 }], tuning: createTuning(), seed: 1 }), ai = new WaderAI(w);
    new SquadAI(w); ai.frozen = true;
    w.spawnPlayer(0, 0, Math.PI, 'rifle');
    const m = w.spawnMate('corpsman', 3, 1, Math.PI), look = { aim: { x: 0, z: -40 } };
    const foe = (z: number) => { const e = w.spawn('wader', 7, z, 0); e.health = e.maxHealth = 1e6; return e; };
    const a = foe(-11);
    run(w, 4, look);
    expect([m.z > 0.3, w.shieldedAt(m, m.radius, a.x, a.z) < Infinity]).toEqual([true, true]);
    w.hurt(a, 1e7);
    const b = foe(11);
    run(w, 4, look);
    expect([m.z < -0.3, w.shieldedAt(m, m.radius, b.x, b.z) < Infinity]).toEqual([true, true]);
  });
  it('closes up when it is time to climb aboard', () => {
    const { w } = make(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), far = () => Math.max(...w.squad.map((u) => dist(u, p)));
    w.spawnSquad(p, Math.PI);
    run(w, 5);
    expect(far()).toBeGreaterThan(6);
    w.muster = true;
    run(w, 5);
    expect(far()).toBeLessThan(5);
  });
  it('focus fire puts every gun with a view on one alien, then ends', () => {
    const { w, ai } = make(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle');
    ai.frozen = true;
    w.spawnSquad(p, Math.PI);
    w.spawn('wader', -3, -8, 0);
    const e = w.spawn('wader', 5, -14, 0);
    e.health = e.maxHealth = 1e6;
    w.step({ ...idleCommand(), order: { type: 'focus', at: { x: 5, z: -14 } } });
    run(w, 1);
    expect(w.squad.map((u) => u.mate!.target)).toEqual(Array(3).fill(e.id));
    run(w, 5.5);
    expect(w.orders.focus).toBeNull();
  });
  it('leaves the blast area of a frag', () => {
    const { w } = make(), p = w.spawnPlayer(0, 0, Math.PI, 'rifle'), m = w.spawnMate('gunner', 0, -5, 0);
    void p;
    w.orders = { type: 'hold', at: { x: 0, z: -5 }, focus: null, revive: null, number: 1 };
    run(w, 1);
    const events = run(w, 4, { aim: { x: 0, z: -7 } }, () => { if (w.time < 1.02) w.throwAt(w.player!, 'frag', { x: 0, z: -7 }); });
    expect(events.some((e) => e.type === 'explosion')).toBe(true);
    expect(m.health).toBeGreaterThan(60);
  });
  it('never shoves the player aside', () => {
    const { w, squadAi } = make(), p = w.spawnPlayer(0, 0, 0, 'rifle');
    w.spawnMate('gunner', 0.3, 0, 0);
    squadAi.frozen = true;
    run(w, 0.5);
    expect([p.x, p.z]).toEqual([0, 0]);
  });
});

describe('survival', () => {
  const survive = (seed = 1) => {
    const { w, ai } = make(true, seed), at = arena.survivalSpawn, p = w.spawnPlayer(at.x, at.z, at.yaw, 'carbine');
    w.spawnSquad(at, at.yaw);
    return { w, p, ai, s: new Survival(w, ai, arena.entries) };
  };
  const wipe = (w: World) => { for (const u of w.units) if (u.kind === 'wader' && u.state === 'active') w.hurt(u, 1e6); };

  it('grows every wave, and keeps the number on the street in check', () => {
    const { w, s } = survive(), t = w.tuning.survival, sizes: number[] = [];
    w.cheats.noDamage = true;
    let most = 0;
    for (let i = 0; i < 60 * 400 && s.wave < 9; i++) {
      w.step(idleCommand()); s.step();
      if (s.phase === 'fight' && sizes.length < s.wave) sizes.push(s.left);
      most = Math.max(most, w.units.filter((u) => u.kind === 'wader' && u.state === 'active').length);
      if (i % 120 === 0) wipe(w);
      for (const u of w.squad) if (u.state !== 'active') w.heal(u);
    }
    expect(sizes.length).toBe(9);
    expect(sizes.every((n, i) => i === 0 || n > sizes[i - 1]!)).toBe(true);
    expect(most).toBeLessThanOrEqual(t.aliveMax);
  });
  it('ends when the player is down and nobody is left to help, not before', () => {
    const { w, p, s } = survive();
    w.hurt(p, 1000);
    w.step(idleCommand()); s.step();
    expect(s.phase).toBe('break');
    for (const u of w.squad) w.hurt(u, 1000);
    w.step(idleCommand()); s.step();
    expect(s.phase).toBe('over');
  });
  it('a squadmate who bled out stays gone in later waves', () => {
    const { w, s } = survive(), lost = w.squad[2]!;
    lost.state = 'dead'; lost.stateTime = 0;
    w.cheats.noDamage = true;
    for (let i = 0; i < 60 * 120 && s.wave < 3; i++) { w.step(idleCommand()); s.step(); if (i % 60 === 0) wipe(w); }
    expect(s.wave).toBe(3);
    expect(w.squad.some((u) => u.role === lost.role)).toBe(false);
  });
  it('a run can always be played to its end without the fight stalling', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const { w, s } = survive(seed);
      while (s.phase !== 'over' && w.time < 900) { w.step({ ...idleCommand(), crouch: true }); s.step(); }
      expect(s.phase).toBe('over');
    }
  });
});

describe('a Wader facing a crouched Marine', () => {
  it('goes round the cover instead of shooting it forever', () => {
    const w = new World({ boxes: [{ x: 0, z: 0, w: 2.4, d: 0.6, h: 0.9 }], tuning: createTuning(), seed: 1 });
    new WaderAI(w);
    const p = w.spawnPlayer(0, 0.8, Math.PI, 'rifle');
    w.spawn('wader', 0, -9, 0);
    run(w, 40, { crouch: true });
    expect(p.state).not.toBe('active');
  });
});

describe('getting up', () => {
  it('takes a moment after a revive, for the player and the squad, before anyone moves or shoots', () => {
    const w = new World({ boxes: [], tuning: createTuning(), seed: 4 }), p = w.spawnPlayer(0, 0, Math.PI, 'carbine');
    new SquadAI(w);
    const m = w.spawnMate('gunner', 6, 0, 0), go = (s: number) => { for (let i = 0; i < s * 60; i++) w.step({ ...idleCommand(), moveX: -1, fire: true, aim: { x: 0, z: -20 } }); };
    for (const u of [p, m]) { w.hurt(u, 1000); w.heal(u); }
    const at = m.x;
    go(w.tuning.squad.riseSeconds - 0.1);
    expect([p.x, p.weapon!.shots, m.x]).toEqual([0, 0, at]);
    go(0.5);
    expect([p.x < -0.5, p.weapon!.shots > 0, p.rising, m.rising]).toEqual([true, true, 0, 0]);
  });
});

describe('squad ammo', () => {
  const setup = (caches = [{ x: 8, z: 0 }], roles: MateRole[] = ['rifleman', 'gunner']) => {
    const w = new World({ boxes: [], caches, tuning: createTuning(), seed: 4 }); new SquadAI(w);
    w.spawnPlayer(0, 0, Math.PI, 'carbine');
    const go = (seconds: number, cmd: Partial<PlayerCommand> = {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) w.step({ ...idleCommand(), aim: { x: 0, z: -20 }, ...(i ? {} : cmd) }); };
    return { w, squad: w.spawnSquad({ x: 0, z: 0 }, Math.PI, roles), go };
  };
  it('runs out', () => {
    const { w, squad: [u] } = setup([], ['rifleman']), gun = u!.weapon!;
    let shots = 0;
    for (let i = 0; i < 60 * 60; i++) { if (w.fire(u!, false)) shots++; w.step(idleCommand()); }
    expect([shots, gun.ammo, gun.reserve]).toEqual([210, 0, 0]);
    expect(w.supplies(u!).ammo).toBe(0);
  });
  it('sends one below 20% to a crate alone, fills them up over time and brings them back', () => {
    const { w, squad: [u, other], go } = setup();
    u!.weapon!.reserve = 20; u!.weapon!.ammo = 20; other!.weapon!.reserve = 100;
    go(1);
    expect([u!.mate!.crate, other!.mate!.crate]).toEqual([{ x: 8, z: 0 }, null]);
    go(3);
    expect(w.supplies(u!).ammo).toBeLessThan(1);
    go(12);
    expect([w.supplies(u!), w.missing(u!), u!.mate!.crate]).toEqual([{ ammo: 1, grenades: 1 }, null, null]);
    expect(Math.hypot(u!.x, u!.z)).toBeLessThan(5);
    expect(other!.weapon!.reserve).toBe(100);
  });
  it('goes for grenades and rockets as well', () => {
    const { w, squad: [u], go } = setup();
    u!.pouch.flash = 0; u!.skill!.uses = 0;
    go(12);
    expect(w.supplies(u!).grenades).toBe(1);
  });
  it('stays away from a crate with aliens round it, and borrows a magazine instead', () => {
    const { w, squad: [u, other], go } = setup();
    w.spawn('wader', 12, 0, 0).frozen = true;
    w.units.at(-1)!.stun = 99;
    u!.weapon!.reserve = 0; u!.weapon!.ammo = 5; other!.weapon!.reserve = 300;
    go(0.5);
    expect(u!.mate!.crate).toBe(null);
    expect(u!.weapon!.reserve + u!.weapon!.ammo).toBeGreaterThan(20);
    expect(other!.weapon!.reserve).toBeLessThan(300);
  });
  it('all fill up to 100% on the order, and another order calls them back', () => {
    const { w, squad, go } = setup();
    for (const u of squad) { u.weapon!.reserve -= w.tuning.weapons[u.weapon!.id].magazine; u.weapon!.ammo -= 5; }
    go(0.1);
    go(1, { order: { type: 'supply', at: { x: 8, z: 0 } } });
    expect(squad.every((u) => u.mate!.crate)).toBe(true);
    go(0.1, { order: { type: 'follow' } });
    expect(squad.some((u) => u.mate!.crate)).toBe(false);
    go(14, { order: { type: 'supply', at: { x: 8, z: 0 } } });
    for (const u of squad) expect([w.supplies(u), u.mate!.crate]).toEqual([{ ammo: 1, grenades: 1 }, null]);
  });
});
