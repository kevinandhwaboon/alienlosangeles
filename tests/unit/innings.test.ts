import { describe, expect, it } from 'vitest';
import { dist, type Vec2 } from '../../src/core/math';
import { LINE, places } from '../../src/levels/extraInnings';
import { begin, from, opener, options } from '../../src/sim/doors';
import type { Checkpoint, Save } from '../../src/sim/extraInnings';
import { idleCommand, type Entry, type PlayerCommand } from '../../src/sim/types';
import { innings, play, type Innings } from '../support/bot';

const save = (at: Checkpoint): Save => ({
  at, extra: 'ammo', lost: [], seconds: 60, kills: 4, player: { health: 100, weapon: 'carbine', ammo: 30, reserve: 150, frag: 2, smoke: 0, flash: 4 },
  squad: (['breacher', 'rifleman', 'corpsman'] as const).map((role) => ({ role, health: 100, uses: 3 })),
});
const run = ({ w, m }: Innings, seconds: number, cmd: Partial<PlayerCommand> = {}) => { for (let i = 0; i < Math.round(seconds * 60); i++) { w.step({ ...idleCommand(), ...cmd }); m.step(); w.takeEvents(); } };
const until = (g: Innings, done: () => boolean, limit: number, cmd: () => Partial<PlayerCommand> = () => ({})) => { const t = g.w.time; while (!done() && g.w.time - t < limit) run(g, 1 / 60, cmd()); return g.w.time - t; };
const foes = ({ w }: Innings) => w.units.filter((u) => u.kind === 'wader' && u.state === 'active');
const wipe = (g: Innings) => { for (const u of foes(g)) g.w.hurt(u, 1e6); };
const put = ({ w }: Innings, at: Vec2) => { const p = w.player!, dx = at.x - p.x, dz = at.z - p.z; for (const u of [p, ...w.squad]) { u.x = u.px = u.x + dx; u.z = u.pz = u.z + dz; } };
/** In front of the first door with the concourse already won. */
const atDoor = (seed = 1) => {
  const g = innings(seed, save('concourse'));
  put(g, { x: -13, z: 68.6 });
  until(g, () => { wipe(g); return g.m.beat === 'office'; }, 60);
  expect(g.m.beat).toBe('office');
  return g;
};
const aim = { x: -13, z: 63 };
const pick = (g: Innings, way: Entry) => { run(g, 1 / 60, { aim, breach: { door: 0, way } }); until(g, () => g.w.breach?.phase === 'ready', 20, () => ({ aim })); expect(g.w.breach?.phase).toBe('ready'); };

describe('the stadium', () => {
  it('can be walked from the lot to center field once the doors are open', () => {
    const { squadAi, w } = innings(1, save('field')), s = places;
    expect(w.doors.slice(0, 3).every((d) => d.open)).toBe(true);
    for (const p of [s.lotCentre, s.gateCentre, ...s.doors, ...s.exits, s.dugout, s.away, s.landing]) expect(squadAi.nav.path(s.resume.field, p).length, JSON.stringify(p)).toBeGreaterThan(0);
  });
  it('has dugouts along the foul lines, with a way out through each railing', () => {
    const { squadAi, w } = innings(1, save('field')), { front, back, from, to, gaps, rail } = LINE;
    const spot = (o: number, t: number, s = 1) => ({ x: (s * (o + t)) / 2, z: (o - t) / 2 });
    for (const s of [1, -1]) for (const [a, b] of gaps) expect(squadAi.nav.straight(spot(front + 2, (a + b) / 2, s), spot(front - 2, (a + b) / 2, s))).toBe(true);
    // Shut between the gaps, at both ends and behind.
    expect(squadAi.nav.straight(spot(front + 2, 30), spot(front - 2, 30))).toBe(false);
    for (const p of [spot(front + 2, from - 1), spot(front + 2, to + 1), spot(back + 0.5, 32)]) expect(squadAi.nav.open(p), JSON.stringify(p)).toBe(false);
    expect(w.boxes.filter((b) => b.h === 0.95 && Math.abs(b.w - rail) < 1e-9).length).toBeGreaterThan(20);
  });
  it('keeps the showers dark until somebody looks in', () => {
    const g = innings(1, save('field')), h = innings(1, save('tunnel'));
    expect([g.w.seen.has('shower'), h.w.seen.has('shower')]).toEqual([true, false]);
    expect(g.squadAi.nav.path(places.exits[2]!, { x: -5, z: 13 }).length).toBeGreaterThan(0);
    for (const d of h.w.doors.slice(2, 3)) d.sealed = true;
    put(h, { x: 2.6, z: 12.4 }); run(h, 0.1);
    expect(h.w.seen.has('shower')).toBe(true);
  });
  it('lets every alien reach the squad from wherever it starts', () => {
    const { ai } = innings(1, save('field')), s = places;
    const near = (posts: Vec2[], to: Vec2) => { for (const p of posts) { expect(ai.nav.open(p), JSON.stringify(p)).toBe(true); expect(ai.nav.path(p, to).length, JSON.stringify(p)).toBeGreaterThan(0); } };
    near([...s.lot, ...s.gate], s.start);
    near([...s.concourse.first, ...s.concourse.late, ...s.rooms.office.flat()], s.doors[0]!);
    near([...s.hall.first, ...s.hall.late, ...s.rooms.cage.flat()], s.doors[1]!);
    near([...s.tunnel.first, ...s.tunnel.late, ...s.rooms.locker.flat(), s.throne], s.doors[2]!);
    near([...s.guards, ...s.entries], s.landing);
  });
  it('sends a breacher in place of the machine gunner, and flashbangs in place of smoke', () => {
    const { w } = innings();
    expect(w.squad.map((u) => u.role)).toEqual(['breacher', 'rifleman', 'corpsman']);
    expect([w.offhand, w.player!.pouch.flash]).toEqual(['flash', w.tuning.breach.flash.count]);
  });
});

describe('a shut door', () => {
  it('stops people, paths and sight until it opens, and nobody is behind it before that', () => {
    const g = atDoor(), { w, squadAi } = g, out = { x: -13, z: 66 }, room = { x: -13, z: 60 };
    expect([w.clear(out, room), squadAi.nav.path(out, room).length, w.seen.has('office'), foes(g).length]).toEqual([false, 0, false, 0]);
    pick(g, 'hammer');
    expect(foes(g).length).toBe(0);
    run(g, 1 / 60, { aim, interact: true });
    until(g, () => w.doors[0]!.open, 6);
    expect([w.clear(out, room), squadAi.nav.path(out, room).length > 0, w.seen.has('office')]).toEqual([true, true, true]);
    expect(foes(g).length).toBeGreaterThanOrEqual(3);
  });
  it('hides a different room on different runs', () => {
    const rooms = new Set([1, 2, 3, 4, 5, 6].map((seed) => { const g = atDoor(seed); pick(g, 'kick'); run(g, 1 / 60, { aim, interact: true }); until(g, () => g.w.doors[0]!.open, 8); return foes(g).length + ':' + foes(g)[0]!.x.toFixed(0); }));
    expect(rooms.size).toBeGreaterThan(1);
  }, 30_000);
  it('waits for the word: the squad stacks up on both sides and stays there', () => {
    const g = atDoor(), { w } = g;
    pick(g, 'charge');
    const sides = w.squad.map((u) => from(w.doors[0]!, u));
    expect(sides.some((s) => s.side > 1) && sides.some((s) => s.side < -1)).toBe(true);
    run(g, 5, { aim });
    expect([w.breach!.phase, w.doors[0]!.open]).toEqual(['ready', false]);
  });
  it('cannot be worked on while aliens are still shooting at the squad', () => {
    const g = innings(1, save('concourse')), { w } = g;
    put(g, { x: -13, z: 68.6 }); run(g, 0.2);
    for (const u of foes(g)) u.brain!.asleep = false;
    begin(w, w.doors[0]!, 'kick');
    expect(w.breach).toBe(null);
  });
  it('can only be kicked in without the breacher', () => {
    const g = atDoor(), { w } = g;
    w.hurt(w.squad.find((u) => u.role === 'breacher')!, 1e6);
    expect(options(w).filter((o) => !o.off).map((o) => o.way)).toEqual(['kick']);
    expect(opener(w)?.role).not.toBe('breacher');
  });
});

describe('the three ways in', () => {
  const enter = (way: Entry, seed = 1) => {
    const g = atDoor(seed), { w } = g, uses = opener(w)!.skill!.uses, heard: string[] = [];
    pick(g, way);
    w.step({ ...idleCommand(), aim, interact: true });
    const t = w.time;
    while (!w.doors[0]!.open && w.time - t < 8) { w.step({ ...idleCommand(), aim }); g.m.step(); for (const e of w.takeEvents()) if (e.type === 'doorHit' || e.type === 'doorBlast') heard.push(e.type); }
    return { g, seconds: w.time - t, heard, spent: uses - opener(w)!.skill!.uses };
  };
  it('a charge opens on zero, stuns the room, is used up, and leaves the stacked squad alone', () => {
    const { g, seconds, heard, spent } = enter('charge'), t = g.w.tuning.breach;
    expect(seconds).toBeCloseTo(t.count, 1);
    expect([heard, spent]).toEqual([['doorBlast'], 1]);
    expect(foes(g).some((u) => u.stun > 0)).toBe(true);
    expect(g.w.squad.every((u) => u.health === 100 && u.stun === 0)).toBe(true);
  });
  it('a hammer always opens on the second blow, and wakes the room', () => {
    const { g, seconds, heard, spent } = enter('hammer'), t = g.w.tuning.breach;
    expect(seconds).toBeCloseTo(t.count + t.hammer.gap, 1);
    expect([heard.length, spent]).toEqual([2, 0]);
    expect(foes(g).every((u) => !u.brain!.asleep)).toBe(true);
  });
  it('a kick can hold, but not for more than a set number of tries', () => {
    const blows = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => enter('kick', s).heard.length);
    expect(Math.min(...blows)).toBe(1);
    expect(Math.max(...blows)).toBeGreaterThan(1);
    expect(Math.max(...blows)).toBeLessThanOrEqual(innings().w.tuning.breach.kick.most);
  }, 30_000);
});

describe('the flashbang', () => {
  const thrown = (release: (g: Innings) => boolean) => {
    const g = atDoor(4), { w } = g;
    pick(g, 'hammer');
    run(g, 1 / 60, { aim, interact: true });
    let best = 0, mates = 0, gone = false;
    until(g, () => { best = Math.max(best, foes(g).filter((u) => u.stun > 1).length); mates = Math.max(mates, ...w.squad.map((u) => u.stun)); return (w.doors[0]!.open && w.doors[0]!.since > 2) || w.time > 90; }, 9, () => ({ aim, hold: (gone ||= release(g)) ? null : 'flash' as const }));
    expect(w.player!.pouch.flash).toBe(3);
    return { best, mates };
  };
  it('goes through the doorway and stuns the room when let go as the door opens', () => {
    const { best, mates } = thrown((g) => g.w.doors[0]!.open);
    expect(best).toBeGreaterThanOrEqual(2);
    expect(mates).toBe(0);
  });
  it('bounces off the door when let go too soon', () => { expect(thrown((g) => g.w.breach!.time > 0.4).best).toBe(0); });
});

describe('the commander, the beacon and the way home', () => {
  it('waits behind the third door, tougher than the rest', () => {
    const g = innings(2, save('tunnel')), { w } = g;
    put(g, { x: 11, z: 30.6 });
    until(g, () => { wipe(g); return g.m.beat === 'locker'; }, 60);
    expect(g.m.commander).toBe(null);
    begin(w, w.doors[2]!, 'hammer');
    until(g, () => w.breach?.phase === 'ready', 20);
    run(g, 1 / 60, { interact: true });
    until(g, () => w.doors[2]!.open, 6);
    expect(g.m.commander!.health).toBe(w.tuning.units.commander.health);
    expect(w.doors[3]!.open).toBe(false);
    until(g, () => { wipe(g); return g.m.beat === 'dugout'; }, 5);
    expect([w.doors[3]!.open, g.m.save!.at]).toEqual([true, 'field']);
  });
  it('takes C4 planted by hand, then a helicopter to center field', () => {
    const g = innings(1, save('field')), { w, m } = g;
    w.cheats.noDamage = true;
    put(g, places.dugout);
    until(g, () => { wipe(g); return m.beat === 'field'; }, 20);
    put(g, { x: w.site!.x, z: w.site!.z + 1.7 });
    run(g, 0.5); expect(w.site!.done).toBe(0);
    until(g, () => m.fuse !== null, 12, () => ({ tend: true }));
    expect(w.player!.work?.kind === 'c4' || m.fuse !== null).toBe(true);
    put(g, places.away);
    until(g, () => m.beat === 'hold', 12);
    expect(w.site!.blown).toBe(true);
    put(g, places.landing);
    const took = until(g, () => { wipe(g); return m.hueys[0]!.phase === 'down'; }, 90);
    expect(took).toBeGreaterThan(50);
    expect(dist(m.hueys[0]!, places.pad)).toBeLessThan(1);
  });
  it('picks up at every checkpoint', () => {
    for (const [at, beat, open] of [['concourse', 'concourse', 0], ['hall', 'hall', 1], ['tunnel', 'tunnel', 2], ['field', 'dugout', 4]] as const) {
      const g = innings(1, save(at));
      run(g, 0.1);
      expect([g.m.beat, g.w.doors.filter((d) => d.open).length, g.w.squad.length]).toEqual([beat, open, 3]);
      expect(g.squadAi.nav.open(g.w.player!)).toBe(true);
    }
  });
});

describe('the whole mission', () => {
  it('can be won by a plain player who tries again from the checkpoints', () => {
    let g = innings(7), tries = 1;
    for (play(g, 900); g.m.phase !== 'won' && tries < 8; play(g, 900)) g = innings(700 + tries++, g.m.save ?? undefined);
    expect([g.m.phase, g.m.breached]).toEqual(['won', 3]);
  }, 120_000);
});
