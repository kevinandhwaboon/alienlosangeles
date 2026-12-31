import { describe, expect, it } from 'vitest';
import { SquadAI } from '../../src/ai/squad';
import { WaderAI } from '../../src/ai/wader';
import { dist, type Vec2 } from '../../src/core/math';
import { createTuning } from '../../src/data';
import type { Box } from '../../src/sim/collision';
import { idleCommand, type MateRole, type PlayerCommand, type SimEvent } from '../../src/sim/types';
import { World } from '../../src/sim/world';

const make = (boxes: Box[] = []) => {
  const w = new World({ boxes, tuning: createTuning(), seed: 1 }), ai = new WaderAI(w), squadAi = new SquadAI(w);
  w.spawnPlayer(0, 8, Math.PI, 'rifle');
  return { w, ai, squadAi };
};
const run = (w: World, seconds: number, cmd: Partial<PlayerCommand> = {}, until?: () => boolean) => {
  const events: (SimEvent & { at: number })[] = [];
  for (let i = 0; i < Math.round(seconds * 60) && !until?.(); i++) { w.step({ ...idleCommand(), ...cmd }); events.push(...w.takeEvents().map((e) => ({ ...e, at: w.time }))); }
  return events;
};
const ask = (w: World, role: MateRole, at: Vec2) => w.step({ ...idleCommand(), ability: { role, at } });
const barks = (events: SimEvent[]) => events.flatMap((e) => (e.type === 'bark' ? [e.text] : []));
const target = (w: World, x: number, z: number) => { const e = w.spawn('wader', x, z, 0); e.frozen = true; return e; };

describe('specialists', () => {
  it('answer in under 0.3 s, and the machine gunner pins an alien for as long as it fires', () => {
    const { w } = make(), e = target(w, 0, -8), g = w.spawnMate('gunner', 1.5, 9, Math.PI);
    e.health = e.maxHealth = 1e6;
    ask(w, 'gunner', e);
    expect(barks(run(w, 0.25))).toContain('Suppressing!');
    run(w, 2);
    expect(e.pinned).toBe(true);
    run(w, 4);
    expect(g.skill!.task).toBeNull();
    expect(g.skill!.wait).toBeGreaterThan(10);
    ask(w, 'gunner', e);
    expect(barks(w.takeEvents())[0]).toMatch(/seconds!/);
  });
  it('the marksman kills what the player points at, plates or not', () => {
    const { w } = make(), e = target(w, 0, -8), other = target(w, 5, -8);
    w.spawnMate('marksman', 1.5, 9, Math.PI);
    e.health = e.maxHealth = 180;
    ask(w, 'marksman', e);
    run(w, 1.2);
    expect([e.state, other.state]).toEqual(['dead', 'active']);
  });
  it('the grenadier has four, clears a group, and refuses when a friendly is in the blast', () => {
    const { w } = make(), a = target(w, -1, -8), b = target(w, 1, -8), g = w.spawnMate('grenadier', 1.5, 9, Math.PI);
    g.weapon!.ammo = g.weapon!.reserve = 0;
    ask(w, 'grenadier', { x: 0, z: -8 });
    run(w, 2.5);
    expect([a.state, b.state, g.skill!.uses]).toEqual(['dead', 'dead', 3]);
    w.spawnCivilian(1, -8, 0);
    ask(w, 'grenadier', { x: 0, z: -8 });
    expect(barks(w.takeEvents())).toContain('Friendlies too close!');
    expect(g.skill!.uses).toBe(3);
  });
  it('the rifleman fires a rocket that stops at the first alien in its way', () => {
    const { w } = make(), e = target(w, 0, -2), r = w.spawnMate('rifleman', 0, 10, Math.PI);
    w.player!.x = 6;
    ask(w, 'rifleman', { x: 0, z: -14 });
    const boom = run(w, 3).find((x) => x.type === 'explosion');
    expect(boom && Math.abs(boom.z - e.z)).toBeLessThan(1);
    expect([e.state, r.skill!.uses]).toEqual(['dead', 1]);
  });
  it('the corpsman throws smoke where asked', () => {
    const { w } = make(), c = w.spawnMate('corpsman', 0, 9, Math.PI);
    ask(w, 'corpsman', { x: 0, z: 0 });
    run(w, 4);
    expect(w.clouds.length).toBe(1);
    expect(dist(w.clouds[0]!, { x: 0, z: 0 })).toBeLessThan(0.5);
    expect(c.skill!.uses).toBe(2);
  });
  it('step out from behind a wall to take the shot, or say there is none', () => {
    const shot = (width: number) => {
      const { w } = make([{ x: 0, z: 5, w: width, d: 0.5, h: 3 }]), e = target(w, 0, -8);
      w.spawnMate('marksman', 0, 9, Math.PI);
      w.step({ ...idleCommand(), ability: { role: 'marksman', at: e } });
      const events = run(w, 5);
      return { state: e.state, said: barks(events) };
    };
    expect(shot(4).state).toBe('dead');
    expect(shot(39).said).toContain('No shot!');
  });
});

describe('dragging', () => {
  const start = () => { const { w, squadAi } = make(); squadAi.frozen = true; const m = w.spawnMate('gunner', 0.8, 8, 0); w.hurt(m, 1000); return { w, p: w.player!, m }; };
  it('pulls a casualty at 45% speed and pauses the bleeding', () => {
    const { w, p, m } = start(), from = m.z, bleed = m.bleed;
    run(w, 3, { tend: true, moveZ: 1 });
    expect(p.z - 8).toBeCloseTo(4.5 * 0.45 * 3, 0);
    expect(m.z - from).toBeGreaterThan(4);
    expect(m.bleed).toBe(bleed);
    run(w, 1);
    expect(p.dragging).toBeNull();
    expect(m.bleed).toBeLessThan(bleed);
  });
  it('leaves a hand for the sidearm, and gives the main weapon back untouched', () => {
    const { w, p } = start(), gun = p.weapon!;
    run(w, 2, { tend: true, moveZ: 1, fire: true, aim: { x: 0, z: -20 } });
    expect(p.weapon!.id).toBe('sidearm');
    expect(p.weapon!.shots).toBeGreaterThan(4);
    run(w, 0.1);
    expect(p.weapon).toBe(gun);
    expect(gun.shots).toBe(0);
  });
});

describe('fire and maneuver', () => {
  const team = () => {
    const { w, ai } = make([{ x: -4, z: -6, w: 2.2, d: 0.6, h: 0.9 }, { x: 4, z: -6, w: 2.2, d: 0.6, h: 0.9 }]);
    w.cheats.noDamage = true;
    const all = [-3, -1, 1, 3].map((x) => { const e = w.spawn('wader', x, -15, 0); ai.alert(e, w.player!); return e; });
    return { w, ai, all };
  };
  it('splits four into two halves, and only one half fires at a time', () => {
    const { w, ai, all } = team();
    run(w, 1);
    expect(new Set(all.map((e) => e.brain!.team)).size).toBe(1);
    expect(all.filter((e) => e.brain!.element === 0).length).toBe(2);
    const roles = new Set<string>();
    run(w, 14, {}, () => { roles.add(all.map((e) => ai.teams.role(e.brain!)).join()); return false; });
    // They changed over at least once.
    expect(roles.size).toBeGreaterThanOrEqual(2);
  });
  it('pinning the half that fires stops the half that moves', () => {
    const { w, ai, all } = team();
    run(w, 10, {}, () => all.some((e) => e.brain!.state === 'advance' && ai.teams.role(e.brain!) === 'move' && e.brain!.sees));
    const firing = all.filter((e) => ai.teams.role(e.brain!) === 'fire');
    const hold = () => { for (const e of firing) w.suppress(e, 100, w.player!); return false; };
    hold();
    run(w, 0.2, {}, hold);
    const movers = all.filter((e) => !firing.includes(e)), before = movers.map((e) => e.travel);
    run(w, 2, {}, hold);
    expect(movers.every((e) => e.brain!.state !== 'advance')).toBe(true);
    expect(Math.max(...movers.map((e, i) => e.travel - before[i]!))).toBeLessThan(1);
  });
});
