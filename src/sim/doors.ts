import { STEP } from '../core/loop';
import { dist, lerp, yawOf, type Vec2 } from '../core/math';
import type { DoorPlan } from '../levels/types';
import { rayBox } from './collision';
import type { Breach, Door, Entry, Unit, Work } from './types';
import type { World } from './world';

/** Everything about getting through a shut door. Who walks where is up to `ai/breach.ts`. */

const INTO = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] } as const;

export function hang(w: World, plan: DoorPlan): Door {
  const t = w.tuning.breach, [nx, nz] = INTO[plan.into];
  const d: Door = {
    id: w.doors.length, x: plan.x, z: plan.z, nx, nz, zone: plan.zone ?? null, sealed: plan.sealed ?? false,
    box: { x: plan.x, z: plan.z, w: nz ? plan.w : t.thick, d: nz ? t.thick : plan.w, h: t.height },
    open: false, by: null, charge: 0, blows: 0, rocked: Infinity, since: 0,
  };
  w.doors.push(d);
  w.boxes.push(d.box);
  for (const f of w.onGate) f(d.box, true);
  return d;
}

/** A spot by a door: `through` metres past it, `side` metres along the wall. */
export const beside = (d: Door, through: number, side: number): Vec2 => ({ x: d.x + d.nx * through + d.nz * side, z: d.z + d.nz * through - d.nx * side });
/** How far past the door someone is, and how far to the side. */
export const from = (d: Door, p: Vec2) => ({ through: (p.x - d.x) * d.nx + (p.z - d.z) * d.nz, side: (p.x - d.x) * d.nz - (p.z - d.z) * d.nx });

/** Why this door cannot be opened right now, or null. */
export function refusal(w: World, d: Door): string | null {
  const p = w.player;
  if (!p || d.open || d.sealed) return 'Nothing to open';
  const near = w.units.some((u) => u.kind === 'wader' && u.state === 'active' && !u.brain?.asleep && dist(u, d) < w.tuning.breach.quiet);
  return near ? 'Clear this side of the door first' : null;
}

/** Who would open it: the breacher, then anyone, then the player. */
export function opener(w: World): Unit | null {
  const up = w.squad.filter((u) => u.state === 'active');
  return up.find((u) => u.role === 'breacher') ?? up[0] ?? (w.player?.state === 'active' ? w.player : null);
}
/** What can be picked. Without the breacher there is only a boot. */
export function options(w: World): { way: Entry; left: number | null; off: boolean }[] {
  const u = opener(w), able = u?.role === 'breacher', left = able ? u!.skill!.uses : 0;
  return [{ way: 'charge', left, off: !able || left <= 0 }, { way: 'kick', left: null, off: !u }, { way: 'hammer', left: null, off: !able }];
}

const bark = (w: World, unit: number | undefined, text: string) => { if (unit !== undefined && unit !== w.player?.id) w.emit({ type: 'bark', unit, text }); };

export function begin(w: World, d: Door, way: Entry): void {
  const u = opener(w), why = refusal(w, d);
  if (!u) return;
  if (why) return bark(w, u.id, why);
  const option = options(w).find((o) => o.way === way)!;
  if (option.off && !(way === 'charge' && d.charge >= 1)) return bark(w, u.id, way === 'charge' && u.role === 'breacher' ? 'No charges left!' : 'I can only kick it');
  const now = w.breach;
  if (now && (now.phase === 'count' || now.phase === 'open' || now.phase === 'enter')) return;
  const t = w.tuning.breach;
  let needs = way === 'hammer' ? t.hammer.blows : 1;
  if (way === 'kick') while (needs < t.kick.most && w.rng.next() < t.kick.holds) needs++;
  w.breach = { door: d, way, phase: 'stack', time: 0, total: 0, by: u.id, needs, flashed: false, posts: new Map() };
  w.orders.type = 'follow'; w.orders.at = null; w.orders.focus = null;
  stack(w, w.breach);
  w.orders.number++;
  bark(w, u.id, way === 'charge' ? (d.charge >= 1 ? 'Charge is on' : 'Setting a charge') : way === 'kick' ? 'Kicking it in' : 'Hammer, moving up');
}

/** The order on the wheel: a charge on whichever door is nearest to the aimed spot. */
export function ask(w: World, at: Vec2): void {
  const d = w.doors.filter((o) => !o.open && !o.sealed && dist(o, at) < 4).sort((a, b) => dist(a, at) - dist(b, at))[0], u = opener(w);
  if (!d) return bark(w, u?.id, 'Look at a door');
  begin(w, d, options(w)[0]!.off ? 'hammer' : 'charge');
}

/** Shoulder to the wall, both sides of the door, out of the way of whatever comes through. */
function stack(w: World, b: Breach): void {
  const t = w.tuning.breach.stack, off = -(w.tuning.breach.thick / 2 + t.off);
  // The breacher steps aside to the first place on the right once the charge is on.
  const places = [beside(b.door, off, -t.from), beside(b.door, off, t.from), beside(b.door, off, -t.from - t.gap), beside(b.door, off, t.from + t.gap)];
  const free = places.filter((p) => !w.boxes.some((o) => Math.abs(p.x - o.x) < o.w / 2 + 0.34 && Math.abs(p.z - o.z) < o.d / 2 + 0.34));
  const crew = [w.byId(b.by)!, ...w.squad.filter((u) => u.id !== b.by && u.state === 'active')].filter((u) => u !== w.player);
  crew.forEach((u, i) => { const p = free[i % Math.max(1, free.length)] ?? beside(b.door, off - 1.6, (i - 1) * 1.1); b.posts.set(u.id, p); });
}

/** Where whoever opens it stands to do so. */
export const stance = (w: World, b: Breach): Vec2 => beside(b.door, -w.tuning.breach[b.way].stand, 0);

export function cancel(w: World): void {
  const b = w.breach;
  if (!b || b.phase === 'count' || b.phase === 'open') return;
  w.breach = null;
}

/** The player says go. True if there was something to say it to. */
export function go(w: World): boolean {
  const b = w.breach;
  if (!b || (b.phase !== 'ready' && b.phase !== 'stack')) return false;
  if (b.phase === 'stack') { bark(w, b.by, 'Not set yet'); return true; }
  enter(w, b, 'count');
  return true;
}

function enter(w: World, b: Breach, phase: Breach['phase']): void { b.phase = phase; b.time = 0; w.orders.number++; }

/** When blow number `i` lands, in seconds after the order to go. */
export const landsAt = (w: World, b: Breach, i: number): number => w.tuning.breach.count + (b.way === 'charge' ? 0 : i * w.tuning.breach[b.way].gap);

/** What the one at the door is doing with their hands. */
export function workOf(w: World, b: Breach): Work | null {
  const t = w.tuning.breach;
  if (b.way === 'charge') return b.phase === 'stack' ? (b.door.charge < 1 ? { kind: 'plant', k: b.door.charge } : null) : b.phase === 'ready' ? { kind: 'trigger', k: 0 } : b.phase === 'count' ? { kind: 'trigger', k: Math.min(1, b.time / t.count) } : null;
  const s = t[b.way], rest: Work | null = b.way === 'hammer' && (b.phase === 'ready' || b.phase === 'count') ? { kind: 'hammer', k: 0 } : null;
  if (b.phase !== 'count' && b.phase !== 'open') return rest;
  // After the last blow there is still the follow-through.
  const clock = b.phase === 'count' ? b.time : landsAt(w, b, b.needs - 1) + b.time;
  for (let i = 0; i < b.needs; i++) { const k = (clock - landsAt(w, b, i)) / s.seconds + s.hitAt; if (k >= 0 && k < 1) return { kind: b.way, k }; }
  return rest;
}

/** Call once per step, after everyone has moved. */
export function step(w: World): void {
  for (const d of w.doors) { d.rocked += STEP; if (d.open) d.since += STEP; }
  const b = w.breach, t = w.tuning.breach;
  if (!b) return;
  const d = b.door, before = b.time, who = w.byId(b.by);
  b.time += STEP; b.total += STEP;
  if (!d.open && who?.state !== 'active') { w.breach = null; w.orders.number++; return; }
  if (b.phase === 'stack') {
    const working = b.way === 'charge' && d.charge < 1, home = b.way === 'charge' && who !== w.player ? b.posts.get(b.by)! : stance(w, b);
    const late = b.total > t.stack.patience + (b.way === 'charge' ? t.charge.seconds : 0);
    const set = !working && who !== undefined && dist(who, home) < t.stack.near;
    if (set && (late || [...b.posts].every(([id, p]) => id === b.by || w.byId(id)?.state !== 'active' || dist(w.byId(id)!, p) < t.stack.near))) {
      // Alone, there is nobody to give the word to.
      enter(w, b, who === w.player ? 'count' : 'ready');
      bark(w, b.by, 'Set. On you');
    } else if (b.total > t.walkTimeout * 2) { w.breach = null; w.orders.number++; bark(w, b.by, "Can't get to it"); }
    return;
  }
  if (b.phase === 'count') {
    const beat = t.count / t.beats;
    for (let i = 0; i < t.beats; i++) if (before <= i * beat && b.time > i * beat) w.emit({ type: 'count', left: t.beats - i });
    for (let i = 0; i < b.needs; i++) {
      const at = landsAt(w, b, i);
      if (before >= at || b.time < at) continue;
      const gave = i === b.needs - 1;
      d.blows++; d.rocked = 0;
      if (b.way !== 'charge') w.emit({ type: 'doorHit', door: d.id, way: b.way, x: d.x, z: d.z, nx: d.nx, nz: d.nz, gave });
      if (!gave) { if (b.way === 'kick') bark(w, b.by, "It's holding!"); continue; }
      if (b.way === 'charge' && who?.skill) w.spend(who);
      open(w, d, b.way);
      enter(w, b, 'open');
      return;
    }
    return;
  }
  const s = t.enter, p = w.player, flying = w.frags.some((g) => g.kind === 'flash');
  if (b.phase === 'open') {
    const ready = p?.throwing?.kind === 'flash', inside = p !== null && from(d, p).through > 0.5;
    if (!(b.time > 0.4 && inside) && !(b.flashed && !flying) && !(b.time > s.wait && !flying && !ready) && b.time < s.most) return;
    enter(w, b, 'enter');
    [...b.posts.keys()].forEach((id, i) => { const q = s.spots[i % s.spots.length]!; b.posts.set(id, inwards(w, d, q.in, q.side)); });
    bark(w, b.by, 'Going in!');
    return;
  }
  const foes = w.units.some((u) => u.kind === 'wader' && u.state === 'active' && !u.brain?.asleep && dist(u, d) < t.quiet);
  const along = p !== null && p.state === 'active' && from(d, p).through > 1.5;
  if ((along && b.time > s.withPlayer) || (!foes && b.time > s.seconds) || b.time > s.longest) { w.breach = null; w.orders.number++; }
}

/** A place inside, pulled back toward the door until it is clear of the furniture. */
function inwards(w: World, d: Door, through: number, side: number): Vec2 {
  const inside = beside(d, 1, 0);
  for (const k of [1, 0.8, 0.6, 0.4, 0.2]) {
    const q = beside(d, lerp(1, through, k), side * k);
    if (w.clear(inside, q) && !w.boxes.some((o) => Math.abs(q.x - o.x) < o.w / 2 + 0.36 && Math.abs(q.z - o.z) < o.d / 2 + 0.36)) return q;
  }
  return inside;
}

/** The door gives way. A charge also hits whoever stands too near, on both sides. */
export function open(w: World, d: Door, way: Entry | null): void {
  if (d.open) return;
  d.open = true; d.by = way; d.since = 0;
  const at = w.boxes.indexOf(d.box);
  if (at >= 0) w.boxes.splice(at, 1);
  for (const f of w.onGate) f(d.box, false);
  w.onDoor?.(d);
  if (way !== 'charge') return;
  const c = w.tuning.breach.charge, lit = beside(d, 0.3, 0);
  w.emit({ type: 'doorBlast', door: d.id, x: d.x, z: d.z, nx: d.nx, nz: d.nz });
  for (const u of [...w.units]) {
    if (u.state !== 'active') continue;
    const { through, side } = from(d, u), away = dist(u, d);
    if (through > 0) {
      if (away > c.radius || !w.clear(lit, u)) continue;
      u.stun = Math.max(u.stun, c.stun * lerp(1, 0.5, away / c.radius) * (u.boss ? w.tuning.units.commander.stun : 1));
      if (away < c.hurtWithin) w.hurt(u, c.damage);
    } else if (-through < c.backWithin && Math.abs(side) < c.backWidth) { u.stun = Math.max(u.stun, c.backStun); w.hurt(u, c.backDamage); }
  }
}

/** The player opens it alone. False if they walk off instead. */
export function onPlayer(w: World, p: Unit, moving: number): boolean {
  const b = w.breach!;
  if (b.phase === 'enter' || b.phase === 'open') return false;
  if (b.phase === 'stack' && moving > 0.5) { w.breach = null; return false; }
  const at = stance(w, b), d = dist(p, at), v = d < 0.05 ? 0 : Math.min(w.tuning.units.marine.walkSpeed, d * 8) / d;
  w.move(p, (at.x - p.x) * v, (at.z - p.z) * v, w.tuning.units.marine.acceleration);
  p.yaw = yawOf(b.door.nx, b.door.nz);
  p.aiming = p.sprinting = p.crouched = false;
  p.work = workOf(w, b);
  return true;
}

/** How far to throw a flashbang that is meant to go through a door: a few metres past it, however long the button was held. */
export function reachPast(w: World, u: Unit): number | null {
  const b = w.breach;
  if (!b || b.phase === 'enter' || u !== w.player || u.throwing?.kind !== 'flash') return null;
  const d = rayBox(u.x, u.z, Math.sin(u.throwing.yaw), Math.cos(u.throwing.yaw), b.door.box);
  return d === Infinity ? null : d + w.tuning.breach.flash.past;
}

