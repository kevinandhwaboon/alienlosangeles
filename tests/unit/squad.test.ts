import { describe, expect, it } from 'vitest';
import { SquadAI } from '../../src/ai/squad';
import { WaderAI } from '../../src/ai/wader';
import { dist } from '../../src/core/math';
import { createTuning } from '../../src/data';
import { arena } from '../../src/levels/arena';
import { levelBoxes } from '../../src/levels/collide';
import { Survival } from '../../src/sim/survival';
import { idleCommand, type PlayerCommand, type SimEvent } from '../../src/sim/types';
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
    run(w, 7.9, { tend: true, moveX: 1, fire: true });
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
    w.spawnMate('marksman', 0, 1, 0);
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
    w.spawnMate('corpsman', 1, 2, 0); w.spawnMate('marksman', -1, 2, 0);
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
    expect(far()).toBeLessThan(7);
    w.step({ ...idleCommand(), order: { type: 'hold', at: { x: 0, z: 12 } } });
    run(w, 6, { moveZ: -1 });
    expect(w.squad.every((u) => dist(u, { x: 0, z: 12 }) <= w.tuning.squad.holdRadius)).toBe(true);
    w.step({ ...idleCommand(), order: { type: 'follow' } });
    run(w, 8);
    expect(far()).toBeLessThan(7);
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
    expect(w.squad.map((u) => u.mate!.target)).toEqual(Array(5).fill(e.id));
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
    const { w, s } = survive(), lost = w.squad[4]!;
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
