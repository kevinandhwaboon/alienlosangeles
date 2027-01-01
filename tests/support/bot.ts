import { CivilianAI } from '../../src/ai/civilians';
import { SquadAI } from '../../src/ai/squad';
import { WaderAI } from '../../src/ai/wader';
import { dist, yawOf, type Vec2 } from '../../src/core/math';
import { createTuning } from '../../src/data';
import { levelBoxes } from '../../src/levels/collide';
import { lastStop } from '../../src/levels/lastStop';
import { LastStop, type Loadout, type Save } from '../../src/sim/lastStop';
import { idleCommand, type MateRole, type PlayerCommand } from '../../src/sim/types';
import { World } from '../../src/sim/world';

export const mission = (seed = 1, start: Loadout | Save = { weapon: 'carbine', extra: 'ammo', onFoot: true }) => {
  const w = new World({ boxes: levelBoxes(lastStop), caches: lastStop.caches, keepClear: lastStop.keepClear, tuning: createTuning(), seed });
  const ai = new WaderAI(w, lastStop.half), squadAi = new SquadAI(w, lastStop.half), civ = new CivilianAI(w, lastStop.half);
  return { w, ai, squadAi, civ, m: new LastStop(w, ai, civ, start) };
};
export type Game = ReturnType<typeof mission>;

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
    c.interact = m.canCall && foes.length === 0;
    if (down && !w.orders.revive && w.squad.some((u) => u.role === 'corpsman' && u.state === 'active') && Math.floor(w.time * 60) % 90 === 0) c.order = { type: 'revive', at: down };
    if (foe) {
      // Hands that wander, bursts rather than a held trigger, and a moment to notice.
      if (foe.id !== this.on) { this.on = foe.id; this.seen = 0; }
      this.seen += 1 / 60;
      const off = Math.sin(w.time * 2.3) * 0.075 + Math.sin(w.time * 5.1) * 0.04, a = yawOf(foe.x - p.x, foe.z - p.z) + off, d = dist(foe, p);
      c.aim = { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d };
      if (d < 19 && this.seen > 0.6) c.fire = w.time % 1.1 < 0.65;
      if (this.ability <= 0) {
        this.ability = 6;
        const roles = (['gunner', 'marksman', 'grenadier', 'rifleman'] as MateRole[]).filter((r) => w.squad.some((u) => u.role === r && u.state === 'active' && u.skill!.uses > 0 && u.skill!.wait <= 0));
        const role = roles[Math.floor(w.time / 3) % Math.max(1, roles.length)];
        if (role) c.ability = { role, at: { x: foe.x, z: foe.z } };
      }
    } else if (w.nearCache(p) && p.weapon!.reserve < 150) c.interact = true;
    const medicGone = !w.squad.some((u) => u.role === 'corpsman' && u.state === 'active');
    let to = m.beat === 'field' && m.huey.phase !== 'down' ? { x: -1.4, z: -85.7 } : m.target;
    if (down && medicGone && !foe) to = down;
    if (down && medicGone && !foe && dist(down, p) < 1.3) { c.tend = true; return c; }
    if (!to) return c;
    if (this.think <= 0) {
      this.think = 0.5;
      if (foe) {
        // Nearest cover from it, not walking into its arms.
        const covers = squadAi.nav.covers.filter((q) => dist(q, p) < 8 && dist(q, foe) > 7 && w.shieldedAt(q, p.radius, foe.x, foe.z) < Infinity).sort((a, b) => dist(a, p) - dist(b, p));
        this.goal = covers[0] ?? null;
      } else this.goal = to;
      this.path = this.goal ? squadAi.nav.path(p, this.goal) : [];
    }
    let next = this.path[0];
    while (next && dist(p, next) < 0.35) { this.path.shift(); next = this.path[0]; }
    if (next) { const a = yawOf(next.x - p.x, next.z - p.z); c.moveX = Math.sin(a); c.moveZ = Math.cos(a); if (!foe) c.aim = { x: p.x + c.moveX * 5, z: p.z + c.moveZ * 5 }; }
    else if (foe) c.crouch = p.weapon!.reload > 0 || p.health < 45;
    if (foe && p.weapon!.ammo === 0) c.crouch = true;
    return c;
  }
}

/** Plays until the end, or until `limit` seconds. */
export const play = (g: Game, limit: number, each?: () => void) => {
  const bot = new Bot(g);
  while (g.m.phase === 'play' && g.w.time < limit) { g.w.step(bot.command()); g.m.step(); g.w.takeEvents(); each?.(); }
};
