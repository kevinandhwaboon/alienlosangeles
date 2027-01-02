import { STEP } from '../core/loop';
import { dist, type Vec2 } from '../core/math';
import type { Post } from '../levels/types';
import type { Horde } from './survival';
import type { MateRole, Unit } from './types';
import type { World } from './world';

/** Text with {action} where a button name goes, so it can follow the device in use. */
export type Hint = string;

/** What every mission needs to tell its story: an objective, a radio, aliens put in their places, and a count of the dead. */
export class Story {
  phase: 'play' | 'won' | 'failed' = 'play';
  objective = '';
  /** Where the objective arrow points. */
  target: Vec2 | null = null;
  hint: Hint | null = null;
  /** The line on the radio right now. */
  radio: { who: string; text: string; left: number } | null = null;
  seconds = 0;
  kills = 0;
  /** Seconds since it was won or lost. */
  since = 0;
  lost: MateRole[] = [];
  protected readonly lines: { who: string; text: string }[] = [];
  private readonly counted = new Set<number>();

  constructor(protected readonly w: World, protected readonly horde: Horde) {}

  protected get foes(): Unit[] { return this.w.units.filter((u) => u.kind === 'wader' && u.state === 'active'); }
  /** The player is dead, or down with nobody left who could get them up. */
  protected get beaten(): boolean {
    const p = this.w.player;
    return !p || p.state === 'dead' || (p.state === 'down' && !this.w.squad.some((u) => u.role === 'corpsman' && u.state === 'active'));
  }

  protected say(who: string, text: string): void { this.lines.push({ who, text }); }
  /** A line from whoever in the squad can say it. */
  protected call(role: MateRole, text: string): void {
    const up = this.w.squad.filter((u) => u.state === 'active'), who = up.find((u) => u.role === role) ?? up[0];
    if (who) this.say(this.w.tuning.squad.roles[who.role as MateRole].name, text);
  }
  protected aim(text: string, target: Vec2 | null): void {
    if (text === this.objective) { this.target = target; return; }
    this.objective = text; this.target = target;
    this.w.emit({ type: 'objective' });
  }
  protected place(posts: readonly Post[], awake: boolean): Unit[] {
    const p = this.w.player;
    return posts.map((at) => {
      const u = this.w.spawn('wader', at.x, at.z, at.yaw);
      // Alerting it gives it a mind. Then it can be told to sleep.
      this.horde.alert(u, p ?? at);
      if (!awake) { u.brain!.asleep = true; u.brain!.known = null; }
      return u;
    });
  }
  protected cleared(units: Unit[]): boolean { return units.every((u) => u.state !== 'active'); }
  protected near(at: Vec2, within: number): boolean { return dist(this.w.player!, at) <= within; }

  protected radioStep(): void {
    const t = this.w.tuning.mission.radio;
    if (this.radio && (this.radio.left -= STEP) > -t.gap) return;
    this.radio = null;
    const next = this.lines.shift();
    if (!next) return;
    this.radio = { ...next, left: t.base + next.text.length * t.perLetter };
    this.w.emit({ type: 'say', ...next });
  }

  /** Keeps the tally of everyone who died since the last step. */
  protected count(): void {
    for (const u of this.w.units) {
      if (u.state !== 'dead' || this.counted.has(u.id)) continue;
      this.counted.add(u.id);
      if (u.kind === 'wader') this.kills++;
      else if (u.ally) continue;
      else if (u.role && u.role !== 'leader' && !this.lost.includes(u.role)) this.lost.push(u.role);
      else if (u.kind === 'civilian') this.civilianLost();
    }
  }
  protected civilianLost(): void {}
}
