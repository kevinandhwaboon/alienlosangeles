import { STEP } from '../core/loop';
import { dist } from '../core/math';
import type { Unit, WaderBrain } from '../sim/types';
import type { World } from '../sim/world';

interface Team {
  id: number;
  members: Unit[];
  /** The half that is firing. The other half moves. */
  firing: 0 | 1;
  since: number;
  swapAt: number;
  /** The moving half has set off since the last swap. */
  moved: boolean;
}

const out = (u: Unit) => u.pinned || u.stun > 0 || u.brain?.state === 'cut';

/** Splits Waders into teams of up to four, each in two halves: one fires while the other moves. */
export class Teams {
  private teams = new Map<number, Team>();
  private next = 1;

  /** What this one's half is doing. Null when it fights alone. */
  role(b: WaderBrain): 'fire' | 'move' | null {
    const t = b.team === null ? undefined : this.teams.get(b.team);
    return !t || t.members.length < 2 ? null : t.firing === b.element ? 'fire' : 'move';
  }

  /** True when the other half is pinned and nobody is covering this one. */
  uncovered(b: WaderBrain): boolean {
    const t = b.team === null ? undefined : this.teams.get(b.team);
    if (!t || t.members.length < 2) return false;
    const others = t.members.filter((o) => o.brain!.element !== b.element);
    return others.length > 0 && others.every(out);
  }

  update(w: World): void {
    const a = w.tuning.units.wader.ai;
    for (const t of this.teams.values()) {
      t.members = t.members.filter((u) => u.state === 'active' && u.brain?.team === t.id);
      if (!t.members.length) this.teams.delete(t.id);
    }
    for (const u of w.units) {
      const b = u.brain;
      if (!b || u.kind !== 'wader' || u.state !== 'active' || u.frozen || u.serving) continue;
      // The last one of a team looks for another to join.
      const own = b.team === null ? undefined : this.teams.get(b.team);
      if (own && own.members.length > 1) continue;
      const join = [...this.teams.values()].find((t) => t !== own && t.members.length < a.teamMax && t.members.some((o) => dist(o, u) < a.teamJoin));
      if (join) {
        if (own) this.teams.delete(own.id);
        b.team = join.id;
        b.element = join.members.filter((o) => o.brain!.element === 0).length > join.members.length / 2 ? 1 : 0;
        join.members.push(u);
      } else if (!own) {
        b.team = this.next++;
        b.element = 0;
        this.teams.set(b.team, { id: b.team, members: [u], firing: 0, since: 0, swapAt: w.rng.range(a.swapMin, a.swapMax), moved: false });
      }
    }
    for (const t of this.teams.values()) if (t.members.length > 1) this.run(w, t);
  }

  private run(w: World, t: Team): void {
    const a = w.tuning.units.wader.ai, half = (e: number) => t.members.filter((u) => u.brain!.element === e);
    // Losses can empty one half. Someone changes over.
    for (const e of [0, 1] as const) if (!half(e).length) t.members[0]!.brain!.element = e;
    // What one has seen, all of them know.
    const seen = t.members.find((u) => u.brain!.sees)?.brain!.known;
    if (!seen) return;
    for (const u of t.members) if (!u.brain!.known && !u.brain!.asleep) u.brain!.known = { ...seen };

    t.since += STEP;
    const movers = half(1 - t.firing), moving = movers.some((u) => u.brain!.state === 'advance');
    t.moved ||= moving;
    const lost = half(t.firing).every(out) && !movers.every(out);
    if (!lost && !(t.since >= t.swapAt && !moving) && !(t.moved && !moving && t.since > 1)) return;
    t.firing = t.firing ? 0 : 1;
    t.since = 0;
    t.moved = false;
    t.swapAt = w.rng.range(a.swapMin, a.swapMax);
  }
}
