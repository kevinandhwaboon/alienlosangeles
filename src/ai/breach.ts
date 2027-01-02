import { STEP } from '../core/loop';
import { dist, rad, turnToward, yawOf, type Vec2 } from '../core/math';
import { stance, workOf } from '../sim/breach';
import type { Unit } from '../sim/types';
import type { World } from '../sim/world';
import type { Nav } from './nav';

/** Where a squadmate belongs while the squad is at a door. Null when there is no door. */
export function breachPost(w: World, u: Unit): Vec2 | null { return w.breach?.posts.get(u.id) ?? null; }

const routes = new WeakMap<Unit, { to: Vec2; path: Vec2[] }>();

/** One step for whoever opens the door: walk up, work on it, step aside. True while that is their job. */
export function breachWork(w: World, nav: Nav, u: Unit): boolean {
  const b = w.breach;
  if (!b || b.by !== u.id || b.phase === 'enter') return false;
  const t = w.tuning.squad, done = b.way === 'charge' && b.door.charge >= 1, to = done ? b.posts.get(u.id)! : stance(w, b), d = b.door;
  const near = w.tuning.breach.stack.near;
  u.aiming = u.sprinting = u.crouched = false;
  if (dist(u, to) > near * 0.5 && b.phase === 'stack') {
    let r = routes.get(u);
    if (!r || dist(r.to, to) > 0.05 || !r.path.length) routes.set(u, (r = { to, path: nav.path(u, to) }));
    let next = r.path[0];
    while (next && r.path.length > 1 && dist(u, next) < 0.35) { r.path.shift(); next = r.path[0]; }
    // The last step to a door is closer to it than any path would go.
    next ??= to;
    const far = Math.max(0.01, dist(u, next)), last = r.path.length <= 1, speed = last && far < 3 ? Math.min(t.walkSpeed, Math.max(0.8, far * 6)) : t.runSpeed;
    w.move(u, ((next.x - u.x) / far) * speed, ((next.z - u.z) / far) * speed, t.acceleration);
    u.sprinting = speed > t.walkSpeed;
    u.aiming = !u.sprinting;
    u.yaw = turnToward(u.yaw, far > 0.6 ? yawOf(next.x - u.x, next.z - u.z) : yawOf(d.nx, d.nz), rad(t.turnDegPerSecond) * STEP);
    return true;
  }
  w.move(u, 0, 0, t.acceleration);
  u.yaw = turnToward(u.yaw, done ? yawOf(d.x - u.x, d.z - u.z) : yawOf(d.nx, d.nz), rad(t.turnDegPerSecond) * STEP);
  if (b.way === 'charge' && !done) { d.charge = Math.min(1, d.charge + STEP / w.tuning.breach.charge.seconds); if (d.charge >= 1) { w.orders.number++; b.time = 0; } }
  u.work = workOf(w, b);
  u.aiming = u.work === null;
  return true;
}
