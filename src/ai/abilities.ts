import { STEP } from '../core/loop';
import { dist, rad, turnToward, wrap, yawOf, type Vec2 } from '../core/math';
import { rayWalls } from '../sim/collision';
import type { MateRole, Unit } from '../sim/types';
import type { World } from '../sim/world';
import type { Nav } from './nav';

/** Can something be put on `at` from here? A spot just inside a wall still counts. */
const reaches = (w: World, from: Vec2, at: Vec2, min: number, max: number): boolean => {
  const d = dist(from, at);
  return d >= min && d <= max && (d < 0.1 || rayWalls(from.x, from.z, (at.x - from.x) / d, (at.z - from.z) / d, w.boxes, w.tuning.units.muzzleHeight, d) >= d - 0.8);
};

/** The nearest place this one can do the job from, starting with where they stand. */
function findSpot(w: World, nav: Nav, u: Unit, at: Vec2, min: number, max: number): Vec2[] | null {
  if (reaches(w, u, at, min, max)) return [];
  const move = w.tuning.squad.abilityMove, spots: Vec2[] = nav.covers.filter((c) => dist(c, u) <= move);
  for (const r of [1.5, 3, 4.5, 6]) for (let i = 0; i < 12; i++) spots.push({ x: u.x + Math.sin((i / 6) * Math.PI) * r, z: u.z + Math.cos((i / 6) * Math.PI) * r });
  spots.sort((a, b) => dist(a, u) - dist(b, u));
  for (const s of spots) {
    if (!nav.open(s) || !reaches(w, s, at, min, max)) continue;
    const path = nav.path(u, s);
    // Close as the crow flies can still be a long way round.
    if (path.length && path.length <= 3) return path;
  }
  return null;
}

/** One step of the job the player asked for. False once there is nothing left to do. */
export function perform(w: World, nav: Nav, u: Unit): boolean {
  const s = u.skill!, k = s.task!, t = w.tuning.squad, role = u.role as MateRole, a = t.abilities[role];
  const say = (text: string) => w.emit({ type: 'bark', unit: u.id, text });
  const quit = (text: string) => { say(text); s.task = null; return false; };
  k.time += STEP;
  const target = k.target === null ? null : w.byId(k.target);
  if (k.target !== null) {
    if (target?.state !== 'active') return quit('Target down');
    k.at = { x: target.x, z: target.z };
  }

  if (role === 'corpsman') {
    u.pouch.smoke = 1;
    if (!w.throwAt(u, 'smoke', k.at)) return quit('Not now!');
    w.spend(u);
    say('Smoke out!');
    return false;
  }

  if (!k.spot) {
    const path = findSpot(w, nav, u, k.at, a.minRange, a.maxRange);
    if (!path) return quit(dist(u, k.at) < a.minRange ? 'Too close!' : 'No shot!');
    k.path = path;
    k.spot = path[path.length - 1] ?? { x: u.x, z: u.z };
    say(role === 'gunner' ? 'Suppressing!' : role === 'marksman' ? 'I see it' : role === 'grenadier' ? 'Grenade out!' : 'Rocket, clear!');
  }

  let next = k.path[0];
  while (next && dist(u, next) < 0.3) { k.path.shift(); next = k.path[0]; }
  if (next) {
    if (k.time > t.abilityTimeout) return quit('No shot!');
    const d = dist(u, next);
    w.move(u, ((next.x - u.x) / d) * t.runSpeed, ((next.z - u.z) / d) * t.runSpeed, t.acceleration);
    u.sprinting = true; u.crouched = u.aiming = false;
    u.yaw = turnToward(u.yaw, yawOf(next.x - u.x, next.z - u.z), rad(t.turnDegPerSecond) * STEP);
    return true;
  }
  w.move(u, 0, 0, t.acceleration);
  u.sprinting = u.crouched = false;
  u.aiming = u.sighted = true;
  // The gun sweeps across the width of the spot.
  const sweep = role === 'gunner' ? Math.atan2(a.width * Math.sin(k.time * 2.6), Math.max(2, dist(u, k.at))) : 0;
  const want = yawOf(k.at.x - u.x, k.at.z - u.z) + sweep;
  u.yaw = turnToward(u.yaw, want, rad(t.turnDegPerSecond) * STEP);
  if (Math.abs(wrap(want - u.yaw)) > rad(t.fireWithinDeg)) return true;
  k.lined += STEP;
  if (k.lined < a.aimSeconds) return true;

  if (role === 'gunner') {
    const gun = u.weapon!;
    // A fresh belt before a long burst, never a reload in the middle of one.
    if (k.left === a.seconds) { const n = Math.min(w.tuning.weapons[gun.id].magazine - gun.ammo, gun.reserve); gun.ammo += n; gun.reserve -= n; gun.reload = 0; }
    k.left -= STEP;
    w.fire(u, true, u.yaw);
    if (k.left <= 0) w.spend(u);
    return true;
  }
  if (role === 'marksman') {
    if (!reaches(w, u, k.at, a.minRange, a.maxRange)) {
      if (k.time > t.abilityTimeout) return quit('Lost it!');
      k.spot = null; k.lined = 0;
      return true;
    }
    w.priorityShot(u, target!);
  } else {
    const blast = role === 'rifleman' ? 'rocket' as const : 'frag' as const;
    // Someone may have walked in since.
    if (w.dangerClose(k.at, blast)) return quit('Friendlies too close!');
    w.launch(u, k.at, blast);
  }
  w.spend(u);
  return true;
}
