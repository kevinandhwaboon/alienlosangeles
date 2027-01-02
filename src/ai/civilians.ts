import { STEP } from '../core/loop';
import { dist, rad, turnToward, yawOf, type Vec2 } from '../core/math';
import type { Unit } from '../sim/types';
import type { World } from '../sim/world';
import { Nav } from './nav';

interface Mind { slot: Vec2 | null; path: Vec2[]; delay: number; cower: number; nerve: number; stuck: number; best: number }

/** Moves the civilians as one group from safe point to safe point. They only go when called. */
export class CivilianAI {
  readonly nav: Nav;
  /** Where the group is, or is heading. */
  post: Vec2 | null = null;
  private readonly minds = new Map<number, Mind>();

  constructor(world: World, half?: Vec2) {
    const u = world.tuning.units;
    this.nav = new Nav(world.boxes, u.civilian.radius, { minHeight: u.cover.minHeight, maxHeight: u.muzzleHeight }, half);
    world.minds.push((w) => this.think(w));
  }

  private group(w: World): Unit[] { return w.units.filter((u) => u.kind === 'civilian' && u.state === 'active' && !u.riding); }

  /** True once everyone still alive has reached the spot. */
  settled(w: World): boolean { return this.group(w).every((u) => !(this.minds.get(u.id)?.path.length)); }

  /** Sends everyone, or only some of them, to a spot, each to a place of their own around it. */
  send(w: World, to: Vec2, spacing = w.tuning.mission.civilians.spacing, group = this.group(w)): void {
    const t = w.tuning.mission.civilians, slots: Vec2[] = [];
    this.post = { x: to.x, z: to.z };
    for (let i = 0; i < 160 && slots.length < group.length; i++) {
      const a = i * 2.39996, r = spacing * Math.sqrt(i), s = { x: to.x + Math.sin(a) * r, z: to.z + Math.cos(a) * r };
      if (this.nav.open(s) && this.nav.straight(to, s) && !slots.some((o) => dist(o, s) < spacing * 0.8)) slots.push(s);
    }
    // Those already nearest go first, so the group stretches instead of tangling.
    group.sort((a, b) => dist(a, to) - dist(b, to)).forEach((u, i) => {
      const slot = slots[i] ?? to;
      this.minds.set(u.id, { slot, path: this.nav.path(u, slot), delay: i * t.stagger, cower: 0, nerve: 0, stuck: 0, best: Infinity });
    });
  }

  private think(w: World): void {
    const group = this.group(w);
    if (!group.length) return;
    const left = (u: Unit) => {
      const m = this.minds.get(u.id);
      if (!m?.path.length) return 0;
      let d = dist(u, m.path[0]!);
      for (let i = 1; i < m.path.length; i++) d += dist(m.path[i - 1]!, m.path[i]!);
      return d;
    };
    const last = Math.max(...group.map(left)), alarm = w.units.some((o) => o.kind === 'wader' && o.state === 'active' && !o.brain?.asleep && group.some((u) => dist(o, u) < w.tuning.mission.civilians.fear));
    for (const u of group) this.one(w, u, left(u), last, alarm);
  }

  private one(w: World, u: Unit, left: number, last: number, alarm: boolean): void {
    const t = w.tuning.mission.civilians;
    let m = this.minds.get(u.id);
    if (!m) this.minds.set(u.id, (m = { slot: null, path: [], delay: 0, cower: 0, nerve: 0, stuck: 0, best: Infinity }));
    m.nerve = Math.max(0, m.nerve - STEP);
    m.cower = Math.max(0, m.cower - STEP);
    m.delay = Math.max(0, m.delay - STEP);
    // Fire close by puts them on the ground for a moment. Then they find their feet and run.
    if (u.sinceSuppressed < 0.1 && m.nerve <= 0) { m.cower = w.rng.range(t.cowerMin, t.cowerMax); m.nerve = m.cower + t.nerveSeconds; }
    let next = m.path[0];
    while (next && dist(u, next) < (m.path.length > 1 ? 0.4 : 0.2)) { m.path.shift(); next = m.path[0]; }
    if (!next || m.cower > 0 || m.delay > 0 || u.stun > 0) {
      w.move(u, 0, 0, t.acceleration);
      u.sprinting = false;
      u.crouched = m.cower > 0 || (!next && (alarm || u.sinceSuppressed < 4));
      return;
    }
    u.crouched = false;
    const scared = u.sinceSuppressed < 4 || alarm, d = dist(u, next);
    // The front slows for the back, so they arrive together.
    const speed = Math.min((scared ? t.runSpeed : t.walkSpeed) * (last - left > t.stretch ? t.waitSpeed : 1), Math.max(1, left * 5));
    w.move(u, ((next.x - u.x) / d) * speed, ((next.z - u.z) / d) * speed, t.acceleration);
    u.sprinting = scared;
    u.yaw = turnToward(u.yaw, yawOf(next.x - u.x, next.z - u.z), rad(t.turnDegPerSecond) * STEP);
    // Being jostled is not progress. Only getting closer is.
    if (left < m.best - 0.25) { m.best = left; m.stuck = 0; } else m.stuck += STEP;
    if (m.stuck > t.repathSeconds && m.slot) {
      m.stuck = 0; m.best = Infinity;
      // Someone may already be standing there. Near enough will do.
      m.path = left < t.nearEnough ? [] : this.nav.path(u, m.slot);
    }
  }
}
