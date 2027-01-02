import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../src/core/math';
import { grounds, spots } from '../../src/levels/highTide';
import type { Checkpoint, Save } from '../../src/sim/highTide';
import { Mortar } from '../../src/sim/mortar';
import { idleCommand, type PlayerCommand } from '../../src/sim/types';
import { play, tide, type Tide } from '../support/bot';

const save = (at: Checkpoint): Save => ({
  at, extra: 'ammo', lost: [], seconds: 60, kills: 4, player: { health: 100, weapon: 'carbine', ammo: 30, reserve: 120, frag: 1, smoke: 1 },
  squad: (['corpsman', 'gunner', 'rifleman'] as const).map((role) => ({ role, health: 100, uses: 2 })),
});
const run = ({ w, m }: Tide, seconds: number, cmd: Partial<PlayerCommand> = {}) => { for (let i = 0; i < seconds * 60; i++) { w.step({ ...idleCommand(), ...cmd }); m.step(); w.takeEvents(); } };
const until = (g: Tide, done: () => boolean, limit: number, cmd: Partial<PlayerCommand> = {}) => { const t = g.w.time; while (!done() && g.w.time - t < limit) run(g, 1 / 60, cmd); return g.w.time - t; };
const wipe = ({ w }: Tide) => { for (const u of w.units) if (u.kind === 'wader' && u.state === 'active') w.hurt(u, 1e6); };
/** The player and the squad, at a spot, on their feet. */
const put = ({ w }: Tide, at: Vec2) => { const p = w.player!, dx = at.x - p.x, dz = at.z - p.z; for (const u of [p, ...w.squad]) { if (u.state === 'down') w.heal(u); u.x = u.px = u.x + dx; u.z = u.pz = u.z + dz; } };
const foes = ({ w }: Tide) => w.units.filter((u) => u.kind === 'wader' && u.state === 'active');
/** Everyone kept alive, aliens wiped out as they come, until something happens. */
const coast = (g: Tide, done: () => boolean, limit: number) => until(g, () => { wipe(g); for (const u of g.w.units) if (u.kind === 'marine' && u.state === 'down' && !u.ally) g.w.heal(u); return done(); }, limit);

describe('the places', () => {
  it('can be walked from one end to the other', () => {
    const b = tide().squadAi.nav, c = tide(1, save('street')).squadAi.nav, s = spots;
    for (const p of [...s.beach.pods, s.beach.line, s.beach.humvee, s.beach.ramp]) expect(b.path(s.beach.start, p).length, JSON.stringify(p)).toBeGreaterThan(0);
    for (const p of [...s.colorado.marks, s.colorado.platform]) expect(c.path(s.colorado.start, p).length, JSON.stringify(p)).toBeGreaterThan(0);
  });
  it('lets every alien reach the fight from where it starts, and the squad reach every mortar', () => {
    const at = (g: Tide, from: Vec2[], to: Vec2) => { for (const p of from) expect(g.ai.nav.path(p, to).length, `${g.m.ground} ${JSON.stringify(p)}`).toBeGreaterThan(0); };
    const s = spots, beach = tide();
    at(beach, [{ x: s.beach.surf.x, z: s.beach.surf.z0 }, { x: s.beach.surf.x, z: s.beach.surf.z1 }, ...s.beach.mortars], s.beach.line);
    at(tide(1, save('street')), [...s.colorado.teams.flatMap((t) => t.posts), ...s.colorado.entries, s.colorado.mortar], s.colorado.marks[1]!);
    at(tide(1, save('bergamot')), [...s.bergamot.posts, ...s.bergamot.entries, s.bergamot.mortar], s.bergamot.centre);
    at(tide(1, save('culver')), [...s.culver.posts, ...s.culver.stairs.map((o) => o.top)], s.culver.centre);
  });
  it('follow the real order of the line', () => { expect([grounds.bergamot.name, grounds.culver.name, grounds.usc.name]).toEqual(['26th Street/Bergamot', 'Culver City', 'Expo Park/SCU']); });
});

describe('the mortar', () => {
  const set = () => { const g = tide(3); g.m.mortars.push(new Mortar(g.w, -24, 24, 1.5)); return g; };
  it('shows where every shell will land well before it does, and never hurts aliens', () => {
    const g = set(), { w } = g, m = g.m.mortars[0]!;
    until(g, () => w.frags.length > 0, 20);
    const shell = w.frags[0]!, health = m.crew.map((u) => u.health);
    expect([shell.blast, shell.flight - shell.age > 2]).toEqual(['shell', true]);
    w.explode(m.x, m.z, 'shell');
    expect(m.crew.map((u) => u.health)).toEqual(health);
  });
  it('hits whoever stays in the ring, and misses whoever walks out of it', () => {
    const t = tide().w.tuning.units.shell, hurtAt = (away: number) => { const g = tide(), p = g.w.player!; g.w.lob('shell', { x: p.x - 20, z: p.z }, 1, { x: p.x - away, z: p.z }, 1, 10, -1); run(g, 1.2); return p.maxHealth - p.health; };
    expect(hurtAt(0)).toBeGreaterThan(30);
    expect(hurtAt(t.radius + 0.6)).toBe(0);
  });
  it('falls silent with its crew, and takes root again when only the feeder is left', () => {
    const g = set(), { w } = g, m = g.m.mortars[0]!;
    until(g, () => m.phase === 'fire', 10);
    w.hurt(m.anchor, 1e6);
    run(g, 1 / 60);
    expect(m.phase).toBe('down');
    until(g, () => m.phase === 'fire', 10);
    expect(m.phase).toBe('fire');
    w.hurt(m.feeder, 1e6);
    run(g, 1);
    expect(m.alive).toBe(false);
  });
});

describe('the beach', () => {
  it('opens with three pods to inspect, then they come out of the water', () => {
    const g = tide(), { m } = g;
    for (const pod of spots.beach.pods) { expect(m.beat).toBe('pods'); put(g, { x: pod.x + 2, z: pod.z }); run(g, 1.5); }
    expect([m.beat, m.save?.at]).toEqual(['hold', 'hold']);
    until(g, () => foes(g).length > 0, 20);
    const first = foes(g)[0]!;
    // Under water nothing can hit them.
    g.w.hurt(first, 1e6);
    expect([first.riding!.y < -1, first.state]).toEqual([true, 'active']);
    until(g, () => !first.riding, 15);
    expect(first.x).toBeGreaterThan(-29);
  });
  it('keeps Bravo out of the squad and on their feet until the vehicle comes', () => {
    const g = tide(2, save('hold')), { w } = g, bravo = w.units.filter((u) => u.ally);
    expect([bravo.length, w.squad.length]).toEqual([4, 3]);
    for (let i = 0; i < 12; i++) { for (const u of bravo) w.hurt(u, 60); run(g, 1); }
    run(g, 5);
    expect(bravo.map((u) => u.state)).toEqual(Array(4).fill('active'));
  });
  it('has three waves, then a vehicle that kills Bravo and nobody else', () => {
    const g = tide(2, save('hold')), { w, m } = g, seen = new Set<number>();
    coast(g, () => { seen.add(m.wave); return m.beat === 'vehicle'; }, 200);
    expect([...seen]).toEqual([0, 1, 2, 3]);
    until(g, () => m.watching, 30);
    if (!m.watching) { put(g, spots.beach.line); until(g, () => m.watching, 10); }
    expect(w.units.filter((u) => u.ally && u.state === 'active').length).toBe(4);
    until(g, () => m.beat === 'retreat', 30);
    expect([m.beat, m.save?.at, m.jammed, w.units.some((u) => u.ally && u.state !== 'dead'), w.player!.health]).toEqual(['retreat', 'retreat', true, false, 100]);
    expect(w.squad.every((u) => u.state === 'active')).toBe(true);
  });
  it('lets Bravo look and move for itself, whatever the player does', () => {
    const faces = (yaw: number) => { const g = tide(2, save('hold')), { w } = g, p = w.player!; const out: number[] = []; for (let i = 0; i < 5 * 60; i++) { run(g, 1 / 60, { aim: { x: p.x + Math.sin(yaw) * 9, z: p.z + Math.cos(yaw) * 9 } }); if (i % 30 === 0) out.push(...w.units.filter((u) => u.ally).map((u) => u.yaw)); } return out; };
    const east = faces(Math.PI / 2);
    // The same watch kept, to the last digit, with the player turned the other way. And it is kept over the water.
    expect(east).toEqual(faces(-Math.PI / 2));
    expect(east.every((yaw) => Math.sin(yaw) < 0)).toBe(true);
  });
  it('turns everyone back at the Humvee, and the train operator cannot be hurt', () => {
    const g = tide(2, save('retreat')), { w, m } = g;
    put(g, spots.beach.humvee); run(g, 0.2);
    expect(m.objective).toContain('ramp');
    w.hurt(m.operator!, 1e6);
    expect(m.operator!.state).toBe('active');
    put(g, spots.beach.ramp); run(g, 2);
    expect(m.next?.at).toBe('street');
  });
});

describe('the train', () => {
  it('carries everyone in with the doors shut, and puts them out on the platform', () => {
    const g = tide(2, save('bergamot')), { w, m } = g, all = [w.player!, ...w.squad];
    run(g, 1);
    expect(all.every((u) => u.riding && Math.abs(u.x - m.train!.x) < 14)).toBe(true);
    expect(until(g, () => m.beat === 'clear', 30)).toBeLessThan(14);
    until(g, () => w.squad.every((u) => !u.riding), 6);
    expect(all.every((u) => !u.riding && u.z > m.train!.z + 1.4)).toBe(true);
  });
  it('has six waiting at both stations, and sends a guard along with the gun', () => {
    for (const at of ['bergamot', 'culver'] as const) expect(foes(tide(1, save(at))).length, at).toBe(6);
    const g = tide(1, save('bergamot'));
    until(g, () => g.m.beat === 'clear', 30);
    until(g, () => { for (const u of foes(g)) if (!g.m.mortars.length) g.w.kill(u); return g.m.mortars.length > 0; }, 90);
    expect([foes(g).filter((u) => u.serving).length, foes(g).filter((u) => !u.serving).length]).toEqual([2, 1]);
  });
  it('can be hurried along', () => { const g = tide(2, save('culver')); run(g, 0.5); run(g, 1 / 60, { interact: true }); expect(until(g, () => g.m.beat === 'clear', 10)).toBeLessThan(5); });
  it('brings more up the stairs at Culver City', () => {
    const g = tide(2, save('culver')), { m } = g;
    until(g, () => m.beat === 'clear', 20);
    wipe(g); run(g, 0.1);
    expect(until(g, () => foes(g).some((u) => u.riding && u.riding.y < -1 && Math.abs(u.x) > 31), 12)).toBeLessThan(12);
  });
  it('waits for the whole squad, the wounded too, then leaves for the next stop', () => {
    const g = tide(2, save('bergamot')), { w, m } = g;
    coast(g, () => m.beat === 'board', 90);
    w.hurt(w.squad[0]!, 1e6);
    put(g, { x: m.train!.doorway(1).x, z: m.train!.doorway(1).z + 1 });
    for (let i = 0; i < 20 * 60 && !m.next; i++) { const p = w.player!; if (!p.riding && !w.squad.some((u) => !u.riding)) { const d = m.train!.doorway(1); p.x = d.x; p.z = d.z; } run(g, 1 / 60); }
    expect([m.next?.at, m.next?.squad.length, m.next?.squad.every((s) => s.health === 100)]).toEqual(['culver', 3, true]);
    expect(m.root!.grown).toBe(0);
  });
});

describe('the power-up', () => {
  it('starts once the operator is in the cab with the door shut, and keeps him at the controls', () => {
    const g = tide(2, save('station')), { w, m } = g, o = m.operator!;
    put(g, spots.colorado.platform);
    until(g, () => m.hold !== null, 30);
    expect([o.riding?.work, Math.abs(o.x - m.train!.x - w.tuning.hightide.train.cab) < 0.1, foes(g).length]).toEqual([true, true, 0]);
    coast(g, () => m.power > 0.5, 40);
    expect([m.train!.doors, o.riding?.work, w.player!.riding]).toEqual([0, true, null]);
    coast(g, () => m.beat === 'board', 40);
    expect(until(g, () => m.train!.ready, 3)).toBeLessThan(3);
    expect(m.train!.only).toBe(null);
  });
});

describe('the last stop', () => {
  it('drops aliens from the sky onto the closed roof, then they swing in before it pulls in, and nothing can hit them', () => {
    const g = tide(2, save('usc')), { w, m } = g, roof = w.tuning.hightide.breach.roof, before = foes(g).map((u) => u.riding!.y);
    expect(Math.min(...before)).toBeGreaterThan(20);
    const stood = new Set<number>();
    let open = false;
    until(g, () => { for (const u of foes(g)) if (Math.abs(u.riding!.y - roof) < 0.31) stood.add(u.id); if (!m.train!.closed && foes(g).some((u) => u.riding!.y > 0)) open = true; return m.train!.broken; }, 9);
    expect([stood.size, open, m.train!.broken, m.train!.closed, m.train!.moving]).toEqual([before.length, false, true, false, true]);
    until(g, () => !m.train!.moving, 14);
    const back = m.train!.x - w.tuning.hightide.train.car.length / 2;
    for (const u of foes(g)) { w.hurt(u, 1e6); expect([u.state, u.riding!.y, u.x < back]).toEqual(['active', 0, true]); }
  });
  it('brings the train operator off the train and into the base', () => {
    const g = tide(1, save('usc')), { m } = g;
    play(g, 150);
    expect(m.phase).toBe('won');
    expect(m.operator!.riding).toBe(null);
    expect(Math.hypot(m.operator!.x - spots.usc.gate.x, m.operator!.z - spots.usc.gate.z)).toBeLessThan(6);
  });
  it('gets there just the same when the ride is skipped', () => {
    const g = tide(2, save('usc')), { m } = g;
    run(g, 0.3); run(g, 1 / 60, { interact: true });
    until(g, () => m.beat === 'base', 8);
    expect([m.beat, m.train!.broken]).toEqual(['base', true]);
    expect(until(g, () => foes(g).every((u) => !u.riding), 6)).toBeLessThan(6);
  });
  it('is held by the base even if the squad never fires', () => {
    const g = tide(3, save('usc')), { w, m } = g;
    until(g, () => m.beat === 'base', 20);
    put(g, { x: 6.4, z: 14.6 });
    const shots = new Set<number>();
    for (let i = 0; i < 60 * 90 && m.phase === 'play' && !(m.objective.startsWith('Walk')); i++) { for (const u of [w.player!, ...w.squad]) { u.weapon!.ammo = u.weapon!.reserve = 0; u.health = u.maxHealth; } w.step(idleCommand()); m.step(); for (const e of w.takeEvents()) if (e.type === 'shot' && w.byId(e.unit)?.ally) shots.add(e.unit); }
    expect(shots.size).toBeGreaterThanOrEqual(4);
    expect([m.objective, foes(g).length]).toEqual(['Walk your squad into the base', 0]);
  });
});

describe('from start to finish', () => {
  // A plain player gets through every place. Each has its own checkpoint, as in the game.
  for (const [at, to] of [['hold', 'street'], ['street', 'bergamot'], ['bergamot', 'culver'], ['culver', 'usc']] as const) it(`a plain player gets from ${at} to ${to}`, () => {
    let reached: string | undefined;
    for (let seed = 1; seed <= 3 && !reached; seed++) { const g = tide(seed * 7 + 100, save(at)); play(g, 420); reached = g.m.next?.at; }
    expect(reached).toBe(to);
  }, 60_000);
  it('ends inside the base', () => { const g = tide(1, save('usc')); play(g, 150); expect([g.m.phase, g.m.lost]).toEqual(['won', []]); });
  it('a save survives being stored', () => { const g = tide(1, JSON.parse(JSON.stringify(save('station'))) as Save); run(g, 1); expect([g.m.beat, g.w.squad.length, g.m.operator !== null]).toEqual(['station', 3, true]); });
  it('is lost when the player is down with no corpsman to help', () => { const g = tide(1, save('hold')); g.w.kill(g.w.squad.find((u) => u.role === 'corpsman')!); g.w.hurt(g.w.player!, 1e6); run(g, 0.1); expect(g.m.phase).toBe('failed'); });
});
