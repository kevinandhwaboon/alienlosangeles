import { describe, expect, it } from 'vitest';
import { dist } from '../../src/core/math';
import { lastStop, places } from '../../src/levels/lastStop';
import type { Huey } from '../../src/sim/huey';
import type { Checkpoint, Save } from '../../src/sim/lastStop';
import { idleCommand, type PlayerCommand } from '../../src/sim/types';
import { mission, play } from '../support/bot';

type Game = ReturnType<typeof mission>;
const save = (at: Checkpoint, o: Partial<Save> = {}): Save => ({
  at, extra: null, lost: [], seconds: 60, kills: 4, player: { health: 100, weapon: 'carbine', ammo: 30, reserve: 90, frag: 1, smoke: 1 },
  squad: (['corpsman', 'gunner', 'rifleman'] as const).map((role) => ({ role, health: 100, uses: 1 })),
  civilians: at === 'bus' ? [] : Array(10).fill(60), ...o,
});
const run = ({ w, m }: Game, seconds: number, cmd: Partial<PlayerCommand> = {}) => { for (let i = 0; i < seconds * 60; i++) { w.step({ ...idleCommand(), ...cmd }); m.step(); w.takeEvents(); } };
const wipe = ({ w }: Game) => { for (const u of w.units) if (u.kind === 'wader' && u.state === 'active') w.hurt(u, 1e6); };
const put = ({ w }: Game, at: { x: number; z: number }) => { const p = w.player!; p.x = p.px = at.x; p.z = p.pz = at.z; };

describe('the map', () => {
  it('can be walked from the drop-off to the field, by the squad and by the civilians', () => {
    const { squadAi, civ } = mission(), stops = [places.start, places.cornerCentre, places.yard, places.busStop, ...places.walk.map((l) => l.at)];
    for (let i = 1; i < stops.length; i++) expect(squadAi.nav.path(stops[i - 1]!, stops[i]!).length, `stop ${i}`).toBeGreaterThan(0);
    for (let i = 1; i < places.walk.length; i++) expect(civ.nav.path(places.walk[i - 1]!.at, places.walk[i]!.at).length).toBeGreaterThan(0);
  });
  it('lets every Wader reach the squad from where it starts', () => {
    const { ai } = mission(), to = (at: { x: number; z: number }, goal: { x: number; z: number }) => ai.nav.path(at, goal).length;
    for (const e of [places.lone, ...places.corner]) expect(to(e, places.start)).toBeGreaterThan(0);
    for (const e of [...places.ambush, ...places.bus, ...places.busLate]) expect(to(e, places.yard)).toBeGreaterThan(0);
    for (const l of places.walk) for (const e of [...l.ahead, ...l.late]) expect(to(e, l.at), JSON.stringify(e)).toBeGreaterThan(0);
    for (const e of places.entries) expect(to(e, places.walk[3]!.at)).toBeGreaterThan(0);
  });
  it('has an alley that comes out on the weak side of the corner', () => {
    const { squadAi } = mission(), p = squadAi.nav.path({ x: 0, z: 78 }, { x: -20.5, z: 60 });
    expect(p.every((q) => q.x < 0 && q.z > 56)).toBe(true);
  });
  it('stays inside its own bounds', () => { for (const p of lastStop.props) expect(Math.abs(p.x) <= 32 && (Math.abs(p.z) <= 120 || (p.z - p.d / 2 > 120 && p.z < 120 + lastStop.roadIn!.length)), JSON.stringify(p)).toBe(true); });
});

describe('the drive in', () => {
  const drive = () => mission(1, { weapon: 'carbine', extra: 'ammo' });
  const until = (g: Game, done: () => boolean, limit: number, cmd: Partial<PlayerCommand> = {}) => { const t = g.w.time; while (!done() && g.w.time - t < limit) run(g, 1 / 60, cmd); return g.w.time - t; };
  it('carries all four up the road, and nobody walks, shoots or gives orders on the way', () => {
    const g = drive(), { w, m } = g, all = w.units.filter((u) => u.kind === 'marine');
    run(g, 2, { moveX: 1, sprint: true, hold: 'frag', order: { type: 'hold', at: { x: 0, z: 100 } } });
    expect(all.length).toBe(4);
    expect(all.every((u) => u.riding !== null && dist(u, m.ride!) < 2.5)).toBe(true);
    expect([w.player!.throwing, w.orders.type, m.objective]).toEqual([null, 'follow', '']);
  });
  it('has the player on their feet within 7 seconds and everyone out within 10', () => {
    const g = drive(), { w, m } = g, boxes = w.boxes.length;
    expect(until(g, () => !m.ride!.carrying, 20)).toBeLessThan(7);
    expect(m.objective).toBe('Move up the street');
    expect(until(g, () => w.squad.every((u) => !u.riding), 20)).toBeLessThan(3.5);
    // Nobody lands inside anything.
    for (const u of w.squad) expect(w.boxes.every((b) => Math.abs(u.x - b.x) > b.w / 2 || Math.abs(u.z - b.z) > b.d / 2)).toBe(true);
    // Then it backs away, even with the whole squad standing about behind it.
    expect(until(g, () => m.ride === null, 40)).toBeLessThan(20);
    expect(w.boxes.length).toBe(boxes);
  });
  it('never runs over someone standing behind it', () => {
    const g = drive(), { w, m } = g;
    until(g, () => m.ride!.phase === 'out', 20);
    let closest = Infinity;
    for (let i = 0; i < 60 * 30 && m.ride; i++) {
      if (i < 120) put(g, { x: m.ride.x, z: m.ride.z + 3.4 });
      run(g, 1 / 60);
      const b = m.ride && w.boxes.at(-1)!;
      if (b) for (const u of w.units) if (u.kind === 'marine') closest = Math.min(closest, Math.max(Math.abs(u.x - b.x) - b.w / 2, Math.abs(u.z - b.z) - b.d / 2));
    }
    expect(m.ride).toBe(null);
    expect(closest).toBeGreaterThan(0.1);
  });
  it('can be skipped', () => {
    const g = drive();
    run(g, 0.5);
    g.w.step({ ...idleCommand(), interact: true }); g.m.step();
    expect(g.w.units.some((u) => u.riding)).toBe(false);
    expect(g.w.player!.z).toBeLessThan(110);
    run(g, 20);
    expect(g.m.ride).toBe(null);
  });
  it('is left out after a checkpoint', () => { expect(mission(1, save('bus')).m.ride).toBe(null); });
});

describe('beats', () => {
  it('sleeping Waders leave the squad alone until someone comes close', () => {
    const g = mission();
    run(g, 8);
    expect([g.m.beat, g.w.units.filter((u) => u.kind === 'wader').every((u) => u.brain!.asleep), g.w.squad.some((u) => u.weapon!.shots > 0)]).toEqual(['dropoff', true, false]);
  });
  it('the ambush takes the rifleman down, and the checkpoint waits until they are up', () => {
    const g = mission();
    wipe(g); run(g, 0.1);
    expect(g.m.beat).toBe('store');
    wipe(g); run(g, 0.1);
    expect(g.m.beat).toBe('mandown');
    put(g, { x: 0, z: places.ambushAt - 1 });
    run(g, 0.05);
    const hit = g.w.squad.find((u) => u.role === 'rifleman')!;
    expect(hit.state).toBe('down');
    wipe(g); run(g, 0.5);
    expect([g.m.beat, g.m.save]).toEqual(['mandown', null]);
    g.w.heal(hit);
    run(g, 0.1);
    expect([g.m.beat, g.m.save?.at]).toEqual(['bus', 'bus']);
  });
  it('civilians wait for the call, then all arrive', () => {
    const g = mission(1, save('walk'));
    wipe(g);
    run(g, 3);
    const far = () => Math.max(...g.m.civilians.map((u) => dist(u, places.walk[0]!.at)));
    expect(far()).toBeGreaterThan(15);
    put(g, places.walk[0]!.at);
    g.w.step({ ...idleCommand(), interact: true }); g.m.step();
    run(g, 16);
    expect(g.m.leg).toBe(1);
    expect(far()).toBeLessThan(7);
  });
  it('can be called from beside the bus once the way is clear, and nothing jumps them before the player gets there', () => {
    const g = mission(1, save('walk')), { m } = g;
    wipe(g);
    run(g, 0.1);
    expect([m.canCall, m.objective]).toEqual([true, 'Call the civilians up']);
    expect(m.callPrompt).toBe('{interact}: call them up to the next safe point');
    run(g, 1 / 60, { interact: true });
    run(g, 20);
    expect(Math.max(...m.civilians.map((u) => dist(u, places.walk[0]!.at)))).toBeLessThan(7);
    expect(m.leg).toBe(0);
    put(g, places.walk[0]!.at);
    run(g, 0.5);
    expect(m.leg).toBe(1);
  });
  it('says why when they cannot be called yet, and points at what is in the way', () => {
    const g = mission(1, save('walk')), { w, m } = g;
    run(g, 0.5);
    expect([m.canCall, m.target]).toEqual([false, places.walk[0]!.at]);
    run(g, 1 / 60, { interact: true });
    expect(m.hint).toBe('Not yet. 2 aliens are still on the way. Follow the arrow');
    expect(w.units.find((u) => u === m.target)?.kind).toBe('wader');
    w.cheats.noDamage = true;
    run(g, w.tuning.mission.civilians.refusalSeconds + 0.1);
    expect([m.hint, m.target]).toEqual([null, places.walk[0]!.at]);
  });
  it('can be called beside the ammo crate at the bus with full pouches', () => {
    const g = mission(1, save('walk')), { w, m } = g;
    wipe(g);
    const crate = w.caches.reduce((a, b) => (dist(a, places.busStop) < dist(b, places.busStop) ? a : b));
    put(g, { x: crate.x, z: crate.z + 1 });
    while (w.missing(w.player!)) run(g, 1, { interact: true, tend: true });
    run(g, 0.1);
    expect(w.nearCache(w.player!)).toBe(true);
    run(g, 1 / 60, { interact: true });
    expect(m.objective).toBe('Cover the civilians');
  });
  it('reminds a player who leaves them waiting for a minute with no aliens about', () => {
    const g = mission(1, save('walk')), { w, m } = g, wait = w.tuning.mission.civilians.remindAfter;
    // Aliens still about: no reminder, however long it takes.
    run(g, 5);
    wipe(g);
    run(g, wait - 2);
    expect(m.callPrompt).not.toContain('still waiting');
    run(g, 3);
    expect(m.callPrompt).toBe('The civilians are still waiting. {interact}: call them up to the next safe point');
    expect(m.radio?.text).toContain('waiting for your call');
  });
  it('aliens shoot at Marines before civilians', () => {
    const g = mission(1, save('field')), { w } = g, e = w.spawn('wader', -9.5, -70, Math.PI);
    g.ai.alert(e, w.player!);
    // Civilians are closer, but the player is in sight.
    put(g, { x: -3, z: -78 });
    run(g, 0.5);
    expect(w.byId(e.brain!.target!)?.kind).toBe('marine');
  });
});

describe('winning and losing', () => {
  it('fails when the player goes down with no working corpsman, and not before', () => {
    const g = mission();
    g.w.hurt(g.w.player!, 1e3); run(g, 0.1);
    expect(g.m.phase).toBe('play');
    g.w.hurt(g.w.squad.find((u) => u.role === 'corpsman')!, 1e3); run(g, 0.1);
    expect([g.m.phase, g.m.failure]).toEqual(['failed', 'squad']);
  });
  it('fails below six civilians', () => {
    const g = mission(1, save('walk')), c = g.m.civilians;
    for (const u of c.slice(0, 4)) g.w.hurt(u, 1e3);
    run(g, 0.1);
    expect([g.m.phase, g.m.alive]).toEqual(['play', 6]);
    g.w.hurt(c[4]!, 1e3); run(g, 0.1);
    expect([g.m.phase, g.m.failure]).toEqual(['failed', 'civilians']);
  });
  it('a checkpoint gives back two magazines and a frag, keeps the lost lost, and survives storage', () => {
    const s = save('field', { lost: ['rifleman'], civilians: Array(8).fill(40) });
    s.squad.pop();
    s.player = { ...s.player, ammo: 0, reserve: 3, frag: 0 };
    const g = mission(1, JSON.parse(JSON.stringify(s)) as Save), p = g.w.player!;
    expect(p.weapon!.ammo + p.weapon!.reserve).toBeGreaterThanOrEqual(60);
    expect(p.pouch.frag).toBe(1);
    expect(g.w.squad.map((u) => u.role)).toEqual(['corpsman', 'gunner']);
    expect([g.m.alive, g.m.lost]).toEqual([8, ['rifleman']]);
  });
  it('two helicopters land after three minutes and everyone climbs in: civilians, then the squad, then the player', () => {
    const g = mission(1, save('field')), { w, m } = g, seen: string[] = [];
    w.cheats.noDamage = true;
    // Smoke marks both spots from the first moment, and blocks nobody's view.
    expect(m.signals).toEqual(places.pads.map((p) => ({ x: p.x, z: p.z, blown: 0 })));
    expect(w.clouds.length).toBe(0);
    expect(m.glance).toEqual(places.smoke);
    let landed = 0, shots = 0;
    for (let i = 0; i < 60 * 230 && m.phase === 'play'; i++) {
      if (i % 20 === 0 && !landed) wipe(g);
      for (const u of w.units) if (u.faction === 'marine' && !u.riding) w.heal(u);
      if (m.landed && !landed) { landed = w.time; put(g, { x: 2, z: -95 }); }
      if (m.objective === 'Get aboard' && !w.player!.riding) put(g, { x: m.target!.x, z: m.target!.z + 0.5 });
      w.step({ ...idleCommand(), interact: landed > 0 }); m.step();
      for (const e of w.takeEvents()) if (e.type === 'shot' && w.crew.some((u) => u.id === e.unit)) shots++;
      for (const u of w.units) if (u.riding) { const who = u === w.player ? 'player' : u.kind; if (!seen.includes(who)) seen.push(who); }
      // Nobody in the squad sets off before the last civilian has sat down.
      if (seen.includes('marine')) expect(w.units.filter((u) => u.kind === 'civilian').every((u) => u.riding?.sit === 1)).toBe(true);
    }
    expect(landed).toBeCloseTo(180, 0);
    expect([m.signals, m.glance]).toEqual([[], null]);
    expect([m.phase, m.aboard, seen]).toEqual(['won', 10, ['civilian', 'marine', 'player']]);
    expect(shots).toBeGreaterThan(20);
    // Five civilians and half the squad to each, every one on a seat of their own.
    const riders = w.units.filter((u) => u.riding);
    expect(riders.length).toBe(10 + 1 + w.squad.length);
    for (const h of m.hueys) expect(riders.filter((u) => u.kind === 'civilian' && dist(u, h) < 3).length).toBe(5);
    for (const [i, u] of riders.entries()) for (const o of riders.slice(i + 1)) expect(dist(u, o)).toBeGreaterThan(0.25);
    // They lift, turn north and fly out side by side. Blades and tails never touch: the blades reach 6.5 m, the tail 9.6 m.
    const [a, b] = m.hueys as [Huey, Huey], tail = (h: Huey) => h.at(0, -w.tuning.mission.huey.size.tail);
    for (let i = 0; i < 60 * w.tuning.mission.huey.out.seconds; i++) {
      run(g, 1 / 60);
      expect(dist(a, b)).toBeGreaterThan(2 * 6.5 + 2);
      expect(Math.min(dist(a, tail(b)), dist(b, tail(a)))).toBeGreaterThan(6.5 + 1);
    }
    for (const h of m.hueys) {
      expect(h.y).toBeGreaterThan(8);
      expect(h.yaw).toBeCloseTo(Math.PI);
      expect(h.x).toBeCloseTo(h.pad.x);
      expect(h.z).toBeLessThan(h.pad.z - 35);
    }
    expect(w.player!.riding!.y).toBeGreaterThan(8);
    // Plays more than three minutes of fighting, which a busy machine needs longer for.
  }, 30_000);
});

it('can be played from start to finish', () => {
  let start: Save | undefined;
  for (let i = 0; i < 6; i++) {
    const g = mission(20 + i, start ?? { weapon: 'carbine', extra: 'ammo' });
    play(g, 700);
    if (g.m.phase === 'won') { expect(g.m.alive).toBeGreaterThanOrEqual(6); return; }
    // Losing is allowed. Getting stuck is not.
    expect(g.m.phase).toBe('failed');
    start = g.m.save ?? undefined;
  }
  throw new Error('never won');
}, 120_000);
