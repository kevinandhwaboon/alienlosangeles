import { CivilianAI } from '../../src/ai/civilians';
import { SquadAI } from '../../src/ai/squad';
import { WaderAI } from '../../src/ai/wader';
import { dist, yawOf, type Vec2 } from '../../src/core/math';
import { createTuning } from '../../src/data';
import { levelBoxes } from '../../src/levels/collide';
import { lastStop } from '../../src/levels/lastStop';
import { extraInnings } from '../../src/levels/extraInnings';
import { grounds } from '../../src/levels/highTide';
import { groundOf, HighTide, type Save as TideSave } from '../../src/sim/highTide';
import { ExtraInnings, type Save as InningsSave } from '../../src/sim/extraInnings';
import { LastStop, type Loadout, type Save } from '../../src/sim/lastStop';
import { idleCommand, type MateRole, type PlayerCommand } from '../../src/sim/types';
import { World } from '../../src/sim/world';

export const mission = (seed = 1, start: Loadout | Save = { weapon: 'carbine', extra: 'ammo', onFoot: true }) => {
  const w = new World({ boxes: levelBoxes(lastStop), caches: lastStop.caches, keepClear: lastStop.keepClear, tuning: createTuning(), seed });
  const ai = new WaderAI(w, lastStop.half), squadAi = new SquadAI(w, lastStop.half), civ = new CivilianAI(w, lastStop.half);
  return { w, ai, squadAi, civ, m: new LastStop(w, ai, civ, start) };
};
/** One place of High Tide, from a start or a save. */
export const tide = (seed = 1, start: Loadout | TideSave = { weapon: 'carbine', extra: 'ammo', onFoot: true }) => {
  const level = grounds[groundOf(start)], w = new World({ boxes: levelBoxes(level), caches: level.caches, keepClear: level.keepClear, tuning: createTuning(), seed });
  const ai = new WaderAI(w, level.half), squadAi = new SquadAI(w, level.half), civ = new CivilianAI(w, level.half);
  const m = new HighTide(w, { horde: ai, walker: civ, lead: (orders) => { new SquadAI(w, level.half, { nav: squadAi.nav, orders }); } }, start);
  return { w, ai, squadAi, civ, m };
};
export const innings = (seed = 1, start: Loadout | InningsSave = { weapon: 'carbine', extra: 'ammo', onFoot: true }) => {
  const w = new World({ boxes: levelBoxes(extraInnings), caches: extraInnings.caches, keepClear: extraInnings.keepClear, tuning: createTuning(), seed });
  const ai = new WaderAI(w, extraInnings.half), squadAi = new SquadAI(w, extraInnings.half);
  return { w, ai, squadAi, m: new ExtraInnings(w, ai, start) };
};
type Last = ReturnType<typeof mission>;
export type Tide = ReturnType<typeof tide>;
export type Innings = ReturnType<typeof innings>;
export type Game = Last | Tide | Innings;

/** A plain player: walks to the objective, shoots what it sees from cover, calls for help, and asks for abilities. */
export class Bot {
  private path: Vec2[] = [];
  private goal: Vec2 | null = null;
  private think = 0;
  private ability = 0;
  private on = 0;
  private seen = 0;
  constructor(private readonly g: Game) {}

  command(): PlayerCommand {
    const { w, m, squadAi } = this.g, p = w.player, c = idleCommand();
    if (!p) return c;
    this.think -= 1 / 60; this.ability -= 1 / 60;
    if (p.state === 'down') { c.interact = Math.floor(w.time * 60) % 60 === 0; return c; }
    const foes = w.units.filter((u) => u.kind === 'wader' && u.state === 'active' && dist(u, p) < 22 && w.sees(p, u)).sort((a, b) => dist(a, p) - dist(b, p));
    const foe = foes[0], down = w.squad.filter((u) => u.state === 'down').sort((a, b) => dist(a, p) - dist(b, p))[0];
    c.interact = 'canCall' in m && m.canCall && foes.length === 0;
    if (down && !w.orders.revive && w.squad.some((u) => u.role === 'corpsman' && u.state === 'active') && Math.floor(w.time * 60) % 90 === 0) c.order = { type: 'revive', at: down };
    if (m.objective === 'Get on the train') foes.length = 0;
    if (foe) {
      // Hands that wander, bursts rather than a held trigger, and a moment to notice.
      if (foe.id !== this.on) { this.on = foe.id; this.seen = 0; }
      this.seen += 1 / 60;
      const off = Math.sin(w.time * 2.3) * 0.075 + Math.sin(w.time * 5.1) * 0.04, a = yawOf(foe.x - p.x, foe.z - p.z) + off, d = dist(foe, p);
      c.aim = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
      if (d < 19 && this.seen > 0.6) c.fire = w.time % 1.1 < 0.65;
      if (this.ability <= 0) {
        this.ability = 6;
        const roles = (['gunner', 'rifleman'] as MateRole[]).filter((r) => w.squad.some((u) => u.role === r && u.state === 'active' && u.skill!.uses > 0 && u.skill!.wait <= 0));
        const role = roles[Math.floor(w.time / 3) % Math.max(1, roles.length)];
        if (role) c.ability = { role, at: { x: foe.x, z: foe.z } };
      }
    } else if (w.nearCache(p) && p.weapon!.reserve < 150) c.interact = true;
    // Doors: pick a way in, give the word, and throw as it opens.
    const b = w.breach, door = w.doors.find((d) => !d.open && !d.sealed && dist(d, p) < 7);
    if (w.offhand === 'flash') {
      if (p.throwing || (b && b.phase === 'count' && p.pouch.flash > 0)) { const d = b?.door ?? w.doors[0]!; c.aim = { x: d.x, z: d.z }; if (b?.phase === 'count') c.hold = 'flash'; c.crouch = false; return c; }
      if (b?.phase === 'ready' && !foe) { c.aim = { x: b.door.x, z: b.door.z }; c.interact = Math.floor(w.time * 60) % 30 === 0; }
      else if (!b && door && !foe && Math.floor(w.time * 60) % 60 === 0) c.breach = { door: door.id, way: (['charge', 'kick', 'hammer'] as const)[door.id % 3]! };
      if (b && b.phase !== 'enter' && !foe) return c;
      if ('fuse' in m && m.fuse === null && m.beat === 'field' && w.site && dist(p, w.site) < w.site.reach && !foe) { c.tend = true; return c; }
    }
    const medicGone = !w.squad.some((u) => u.role === 'corpsman' && u.state === 'active');
    let to = 'landed' in m && m.beat === 'field' && !m.landed ? { x: -1.4, z: -85.7 } : m.target;
    // Out from under anything about to come down.
    const shell = w.frags.find((g) => (g.blast === 'shell' || g.blast === 'lance') && dist(g.to, p) < w.tuning.units[g.blast].radius + 0.8);
    if (shell && p.stun <= 0) {
      const a = yawOf(p.x - shell.to.x, p.z - shell.to.z);
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) { const q = { x: p.x + Math.sin(a + turn) * 2.5, z: p.z + Math.cos(a + turn) * 2.5 }; if (squadAi.nav.straight(p, q) && squadAi.nav.open(q)) { c.moveX = Math.sin(a + turn); c.moveZ = Math.cos(a + turn); this.think = 0; return c; } }
    }
    if (down && medicGone && !foe) to = down;
    if (down && medicGone && !foe && dist(down, p) < 1.3) { c.tend = true; return c; }
    if (!to) return c;
    if (this.think <= 0) {
      this.think = 0.5;
      if (foes.length && foe) {
        // Nearest cover from it, not walking into its arms.
        const covers = squadAi.nav.covers.filter((q) => dist(q, p) < 8 && dist(q, foe) > 7 && w.shieldedAt(q, p.radius, foe.x, foe.z) < Infinity).sort((a, b) => dist(a, p) - dist(b, p));
        this.goal = covers[0] ?? null;
      } else this.goal = to;
      this.path = this.goal ? squadAi.nav.path(p, this.goal) : [];
    }
    let next = this.path[0];
    while (next && dist(p, next) < 0.35) { this.path.shift(); next = this.path[0]; }
    if (next) { const a = yawOf(next.x - p.x, next.z - p.z); c.moveX = Math.sin(a); c.moveZ = Math.cos(a); if (!foe) c.aim = { x: p.x + c.moveX * 5, z: p.z + c.moveZ * 5 }; }
    else if (foes.length) c.crouch = p.weapon!.reload > 0 || p.health < 45;
    if (foe && p.weapon!.ammo === 0) c.crouch = true;
    return c;
  }
}

/** Plays until the end, or until `limit` seconds. */
export const play = (g: Game, limit: number, each?: () => void) => {
  const bot = new Bot(g);
  while (g.m.phase === 'play' && !('next' in g.m && g.m.next && g.m.leaving > 0.1) && g.w.time < limit) { g.w.step(bot.command()); g.m.step(); g.w.takeEvents(); each?.(); }
};
