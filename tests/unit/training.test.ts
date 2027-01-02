import { describe, expect, it } from 'vitest';
import { Nav } from '../../src/ai/nav';
import { SquadAI } from '../../src/ai/squad';
import { WaderAI } from '../../src/ai/wader';
import { dist, yawOf, type Vec2 } from '../../src/core/math';
import { createTuning } from '../../src/data';
import { levelBoxes } from '../../src/levels/collide';
import { places, training } from '../../src/levels/training';
import { resolveCircle } from '../../src/sim/collision';
import { Training, type Beat } from '../../src/sim/training';
import { idleCommand, type PlayerCommand, type SimEvent } from '../../src/sim/types';
import { World } from '../../src/sim/world';

const camp = (course = false, seed = 1) => {
  const w = new World({ boxes: levelBoxes(training), caches: training.caches, keepClear: training.keepClear, overheads: training.overheads, tuning: createTuning(), seed });
  const ai = new WaderAI(w, training.half), squadAi = new SquadAI(w, training.half);
  return { w, squadAi, events: [] as SimEvent[], m: new Training(w, ai, { weapon: 'carbine', extra: null, course }) };
};
type Camp = ReturnType<typeof camp>;
const tick = (g: Camp, cmd: Partial<PlayerCommand> = {}) => { g.w.step({ ...idleCommand(), aim: { x: g.w.player!.x, z: g.w.player!.z - 5 }, ...cmd }); g.m.step(); g.events.push(...g.w.takeEvents()); };
const until = (g: Camp, done: () => boolean, limit: number, cmd: () => Partial<PlayerCommand> = () => ({})) => { const t = g.w.time; while (!done() && g.w.time - t < limit) tick(g, cmd()); expect(done(), `stuck in ${g.m.beat} at ${g.w.player!.x.toFixed(1)}, ${g.w.player!.z.toFixed(1)}`).toBe(true); };
const toward = (g: Camp, to: Vec2): Partial<PlayerCommand> => { const p = g.w.player!, d = Math.max(0.01, dist(p, to)); return { moveX: (to.x - p.x) / d, moveZ: (to.z - p.z) / d }; };
const go = (g: Camp, to: Vec2, more: Partial<PlayerCommand> = {}) => until(g, () => dist(g.w.player!, to) < 0.4, 30, () => ({ ...toward(g, to), ...more }));
const seen = (g: Camp) => g.m.boards.filter((b) => b.unit && !b.plan.friendly && g.w.trace(g.w.player!, yawOf(b.x - g.w.player!.x, b.z - g.w.player!.z), 30).target === b.unit).sort((a, b) => dist(a, g.w.player!) - dist(b, g.w.player!));
const shoot = (g: Camp, more: Partial<PlayerCommand> = {}) => { const at = seen(g)[0]; return at ? { aim: { x: at.x, z: at.z }, fire: Math.floor(g.w.time * 60) % 12 === 0, ...more } : more; };
const lesson = (g: Camp, beat: Beat, limit: number, cmd: () => Partial<PlayerCommand>) => until(g, () => g.m.beat === beat, limit, cmd);
/** The way round the course. */
const ROUTE: Vec2[] = [{ x: 0, z: 3 }, { x: 0, z: -3.6 }, { x: 0, z: -8 }, { x: -3.8, z: -10.4 }, { x: -3.8, z: -14 }, { x: -2, z: -20.8 }, { x: 6, z: -20.8 }, { x: 12.5, z: -22.8 }, { x: 12.5, z: -32.4 }, { x: 11, z: -35.5 }, { x: 11, z: -40.6 }, { x: 5.6, z: -40.6 }, { x: 0.4, z: -40.6 }, { x: -2, z: -37 }, { x: -12.6, z: -37.2 }, { x: -13, z: -44 }, { x: -6.6, z: -48 }, { x: -6, z: -55 }, { x: 0, z: -56 }, { x: 0, z: -62 }, { x: 0, z: -75 }];

describe('Camp Pendleton', () => {
  it('has every board standing free, and a course with one way through: under the wire', () => {
    const boxes = levelBoxes(training), t = createTuning();
    for (const b of training.boards!) for (const at of [b, b.to ?? b]) { const p = { x: at.x, z: at.z }; resolveCircle(p, t.units.target.radius, boxes); expect(dist(p, at), JSON.stringify(b)).toBeLessThan(0.01); }
    const cover = { minHeight: t.units.cover.minHeight, maxHeight: t.units.muzzleHeight }, r = t.units.marine.radius;
    const open = new Nav(boxes, r, cover, training.half), shut = new Nav([...boxes, ...training.overheads!], r, cover, training.half);
    const end = { x: 0, z: -75 };
    expect(open.path(places.start, end).length).toBeGreaterThan(0);
    for (const [a, b] of [[places.start, places.team], [places.gate, end]] as const) expect(shut.path(a, b)).toEqual([]);
    for (const at of [...places.squad, places.hold, places.low, places.line, places.walk, places.sprint, places.resume]) expect(open.open(at), JSON.stringify(at)).toBe(true);
  });

  it('stops anyone standing at the low wire, and keeps a crouched Marine down until they are through', () => {
    const g = camp(), p = g.w.player!;
    p.x = p.px = places.wire.x; p.z = p.pz = places.wire.z;
    for (let i = 0; i < 120; i++) tick(g, { moveZ: -1 });
    expect(p.z).toBeGreaterThan(59);
    for (let i = 0; i < 60; i++) tick(g, { moveZ: -1, crouch: true });
    expect(g.w.under(p)).toBe(true);
    tick(g, { moveZ: -1 });
    expect(p.crouched).toBe(true);
    for (let i = 0; i < 240; i++) tick(g, { moveZ: -1 });
    expect(p.crouched).toBe(false);
    expect(p.z).toBeLessThan(51);
  });

  it('teaches every lesson in turn, and only the right way counts', () => {
    const g = camp(), { w, m } = g, p = w.player!;
    expect(w.squad).toHaveLength(0);
    go(g, places.walk); expect(m.beat).toBe('sprint');
    // Walking there is not enough.
    go(g, places.sprint); expect(m.beat).toBe('sprint');
    go(g, places.walk, { sprint: true });
    go(g, places.sprint, { sprint: true }); expect(m.beat).toBe('line');
    go(g, places.line); expect(m.beat).toBe('shoot');
    lesson(g, 'sight', 10, () => shoot(g));
    // Shot from the hip, it comes back up.
    until(g, () => m.boards.find((b) => b.plan.set === 'far')!.unit === null, 10, () => shoot(g));
    expect(m.beat).toBe('sight');
    until(g, () => m.boards.find((b) => b.plan.set === 'far')!.up, 3);
    lesson(g, 'reload', 10, () => shoot(g, { focus: true }));
    expect(p.weapon!.ammo).toBeLessThanOrEqual(6);
    lesson(g, 'wire', 5, () => ({ reload: true }));
    expect(p.weapon!.ammo).toBe(30);
    go(g, { x: 0, z: 62 }); go(g, places.wire); go(g, places.wireOut, { crouch: true }); expect(m.beat).toBe('low');
    go(g, places.low); tick(g); expect(m.beat).toBe('low');
    lesson(g, 'duck', 2, () => ({ crouch: true }));
    until(g, () => m.boards.some((b) => b.plan.set === 'low' && !b.up), 10, () => shoot(g));
    for (let i = 0; i < 90; i++) tick(g, { crouch: true });
    expect(m.boards.filter((b) => b.plan.set === 'low' && b.up)).toHaveLength(3);
    lesson(g, 'team', 15, () => shoot(g, { crouch: true }));
    go(g, { x: -3.6, z: 46 }); go(g, { x: -1, z: 38 }); until(g, () => m.beat === 'hold', 10, () => toward(g, places.team));
    expect(w.squad).toHaveLength(3);
    tick(g, { order: { type: 'hold', at: { x: -12, z: 30 } } });
    for (let i = 0; i < 300; i++) tick(g);
    expect(m.beat).toBe('hold');
    tick(g, { order: { type: 'hold', at: places.hold } });
    lesson(g, 'focus', 12, () => ({}));
    // The squad leaves the boards alone until told.
    for (let i = 0; i < 180; i++) tick(g);
    expect(m.boards.filter((b) => b.plan.set === 'mark' && b.up)).toHaveLength(2);
    const board = m.boards.find((b) => b.plan.set === 'mark')!;
    tick(g, { order: { type: 'focus', at: { x: board.x, z: board.z } } });
    lesson(g, 'sweep', 8, () => ({}));
    tick(g, { ability: { role: 'gunner', at: { x: -2.2, z: 13.6 } } });
    lesson(g, 'follow', 15, () => ({}));
    expect(m.boards.filter((b) => b.plan.set === 'gun' && b.hit).length).toBeGreaterThan(1);
    tick(g, { order: { type: 'follow' } });
    expect(m.beat).toBe('ready');
    expect(g.events.some((e) => e.type === 'checkpoint')).toBe(false);
    tick(g);
    expect(m.save?.at).toBe('course');
  });

  it('runs the course clean: every target drops with one hit, and a quick run qualifies', () => {
    const g = camp(true), { m, w } = g;
    for (const at of ROUTE) until(g, () => dist(w.player!, at) < 0.5 || m.phase === 'won', 30, () => {
      // Stops for each board in sight, the way a careful player would.
      const up = seen(g).filter((b) => dist(b, w.player!) < 15)[0];
      const crouch = w.player!.z < -23 && w.player!.z > -32.4 && w.player!.x > 9;
      if (up) { const fire = w.player!.weapon!.reload === 0 && up.rise >= 1 && Math.abs(Math.sin((yawOf(up.x - w.player!.x, up.z - w.player!.z) - w.player!.yaw) / 2)) < 0.02 && Math.floor(w.time * 60) % 10 === 0; return { aim: { x: up.x, z: up.z }, fire, crouch }; }
      return { ...toward(g, at), crouch };
    });
    expect(m.phase).toBe('won');
    expect(m.result!.missed).toBe(0);
    expect(m.result!.friendly).toBe(0);
    expect(m.result!.rank).not.toBeNull();
    // The squad stayed out of it.
    expect(w.squad).toHaveLength(0);
  });

  it('charges for missed targets and friendlies, and a friendly gives no hit mark', () => {
    const g = camp(true), { m, w } = g, t = w.tuning.training, n = m.foesAll.length;
    go(g, { x: 0, z: 3 });
    const friend = m.boards.find((b) => b.plan.friendly)!;
    friend.raise(w);
    g.events.length = 0;
    w.hurt(friend.unit!, 1); tick(g);
    expect(g.events.filter((e) => e.type === 'plate')).toEqual([{ type: 'plate', x: friend.x, z: friend.z, friendly: true }]);
    expect(g.events.some((e) => e.type === 'mark' || e.type === 'death')).toBe(false);
    w.player!.x = w.player!.px = 0; w.player!.z = w.player!.pz = -74.5; tick(g);
    expect(m.phase).toBe('won');
    expect(m.result).toMatchObject({ missed: n, friendly: 1 });
    expect(m.result!.total).toBeCloseTo(m.result!.time + n * t.missSeconds + t.friendlySeconds, 5);
  });
});
