import { STEP } from '../core/loop';
import { dist, type Vec2 } from '../core/math';
import { places, training, triggers } from '../levels/training';
import { Board } from './boards';
import { muster, pack, unpack, type Loadout, type SquadSave } from './checkpoint';
import { Story } from './story';
import type { Horde } from './survival';
import type { Unit } from './types';
import type { World } from './world';

export type Checkpoint = 'course';
export interface Save extends SquadSave { at: Checkpoint }
export type Lesson = 'walk' | 'sprint' | 'line' | 'shoot' | 'sight' | 'reload' | 'wire' | 'low' | 'duck' | 'team' | 'hold' | 'focus' | 'sweep' | 'follow';
export type Beat = Lesson | 'ready' | 'course' | 'done';
export interface Result { time: number; missed: number; friendly: number; total: number; rank: string | null }

const HEAD = 'Instructor';

/** The tutorial: one lesson at a time, then an obstacle course against the clock. Nobody can lose it. */
export class Training extends Story {
  beat: Beat = 'walk';
  save: Save | null = null;
  readonly boards = training.boards!.map((p) => new Board(p));
  /** Time on the course so far. */
  clock = 0;
  result: Result | null = null;
  private time = 0;
  private sprinted = 0;
  private reloading = false;
  /** The board the squad was last told to shoot, and whether the machine gunner has been asked. */
  private marked: number | null = null;
  private asked = false;
  /** The order that has already been answered, so nobody is told the same thing twice. */
  private answered = -1;
  private told = false;
  private readonly sets = new Set<string>();
  private redo: { b: Board; left: number }[] = [];

  constructor(w: World, horde: Horde, start: (Loadout & { /** Leaves out the lessons. */ course?: boolean }) | Save) {
    super(w, horde);
    // The boards do not shoot back, and the player's own grenades should not end a lesson.
    w.cheats.noDamage = true;
    for (const at of places.staff) { const u = w.spawnAlly('rifleman', at.x, at.z, at.yaw); u.frozen = true; u.aiming = false; }
    if ('at' in start) {
      unpack(w, start, places.resume);
      this.seconds = start.seconds;
      this.save = start;
      this.enter('ready');
      return;
    }
    if (start.course) { muster(w, start, places.resume); this.enter('ready'); return; }
    w.spawnPlayer(places.start.x, places.start.z, places.start.yaw, start.weapon);
    w.roster.forEach((role, i) => { const at = places.squad[i % places.squad.length]!; w.spawnMate(role, at.x, at.z, at.yaw); });
    this.stand(true);
    this.enter('walk');
  }

  private set(id: string): Board[] { return this.boards.filter((b) => b.plan.set === id); }
  private raise(id: string): void { for (const b of this.set(id)) b.raise(this.w); }
  private done(id: string): boolean { return this.set(id).every((b) => b.hit); }
  /** Course boards that count, and how many are down. */
  get foesAll(): Board[] { return this.boards.filter((b) => b.plan.set in triggers && !b.plan.friendly); }
  get downed(): number { return this.foesAll.filter((b) => b.hit).length; }

  /** The squad stands by, out of the lesson, or falls in again. */
  private stand(by: boolean): void {
    for (const u of this.w.units) if (u.kind === 'marine' && u !== this.w.player && u.skill) { u.ally = by; u.vx = u.vz = 0; u.sprinting = u.crouched = false; if (by) u.aiming = false; }
  }

  private enter(beat: Beat): void {
    const { w } = this, p = w.player!, gun = p.weapon!, t = w.tuning.training;
    this.beat = beat; this.time = 0; this.told = false; this.answered = w.orders.number;
    this.lines.length = 0;
    // The last lesson is over, so nobody has to hear the end of it.
    this.radio = null;
    const say = (text: string) => this.say(HEAD, text);
    switch (beat) {
      case 'walk':
        this.aim('Walk to mark 1', places.walk); this.hint = '{WASD|Left stick}: move';
        return say('Welcome to Camp Pendleton, Team Leader. We start easy. Walk to the first mark.');
      case 'sprint':
        this.aim('Sprint to mark 2', places.sprint); this.hint = '{Hold Shift|Click the left stick}: sprint';
        return say('Now run. You cannot shoot at a sprint, so save it for open ground.');
      case 'line':
        this.aim('Walk to the firing line', places.line); this.hint = null;
        return say('Good legs. Step up to the firing line.');
      case 'shoot':
        this.aim('Shoot all three targets', null); this.hint = '{Mouse|Right stick}: aim. {fire}: fire'; this.raise('near');
        return say('Line the cone up with a target. When it turns orange, you are on. One hit drops it.');
      case 'sight':
        this.aim('Shoot the far target with focus aim', null); this.hint = 'Hold {focus}: focus aim. {fire}: fire'; this.raise('far');
        return say('One more, further out. Hold focus aim and watch the cone close up.');
      case 'reload':
        gun.ammo = Math.min(gun.ammo, t.lightMagazine);
        gun.reserve = Math.max(gun.reserve, w.tuning.weapons[gun.id].magazine * 2);
        this.reloading = gun.reload > 0;
        this.aim('Reload', null); this.hint = '{reload}: reload';
        return say('You are nearly dry. Reload while it is quiet, not when it is loud.');
      case 'wire':
        this.aim('Get under the low wire', places.wire); this.hint = '{crouch}: crouch, and again to stand';
        return say('Next, the low wire. You will not fit standing up. Crouch and keep moving.');
      case 'low':
        this.aim('Crouch behind the sandbags', places.low); this.hint = '{crouch}: crouch, and again to stand';
        return say('Get down behind those sandbags. Low cover only hides you while you crouch.');
      case 'duck':
        this.aim('Stay crouched and shoot all three', null); this.hint = 'Stay crouched. {fire}: fire'; this.raise('low');
        return say('Stay low and shoot over the top. Crouching steadies your aim too.');
      case 'team':
        this.aim('Meet your fire team', places.team); this.hint = '{crouch}: stand up';
        return say('That is you sorted. Now the part that wins fights. Go and meet your squad.');
      case 'hold':
        this.stand(false);
        this.aim('Send the squad to the sandbags', places.hold); this.hint = 'Aim at mark 6. {holdHere}: hold there';
        return say('They go where you point. Aim at the sandbags by mark 6 and give the hold order.');
      case 'focus':
        this.aim('Order the squad to shoot a target', null); this.hint = 'Aim at a target. {Q|Click the right stick}: focus fire'; this.raise('mark');
        return say('See how they took cover? Now pick a target for them. You keep your finger off the trigger.');
      case 'sweep':
        this.asked = false;
        for (const u of w.squad) if (u.skill) u.skill.wait = 0;
        this.aim('Have the machine gunner sweep the group', null); this.hint = 'Aim at them. {1|Hold Y, push the left stick up, let go}: machine gunner'; this.raise('gun');
        return say('Each of them has a special job. Put the machine gunner on that group.');
      case 'follow':
        for (const b of this.boards) b.lower(w);
        this.aim('Call the squad back to you', null); this.hint = '{follow}: follow me';
        return say('That is how you pin a crowd. Now bring your people back in.');
      case 'ready':
        gun.ammo = w.tuning.weapons[gun.id].magazine;
        gun.reserve = Math.max(gun.reserve, gun.ammo * w.tuning.weapons[gun.id].spareMagazines);
        this.aim('Cross the start line', places.gate); this.hint = 'The clock starts at the line. Do not shoot the blue boards';
        say('Last one is the obstacle course, and you run it alone. Every target drops with one hit.');
        return say('A target you leave standing costs four seconds. Shoot a blue one and it costs five.');
      case 'course':
        this.stand(true);
        this.aim('Run the course', null); this.hint = null;
        return say('Go, go, go!');
      case 'done': {
        for (const b of this.boards) b.lower(w);
        const missed = this.foesAll.length - this.downed, friendly = this.boards.filter((b) => b.plan.friendly && b.hit).length, total = this.clock + missed * t.missSeconds + friendly * t.friendlySeconds;
        this.result = { time: this.clock, missed, friendly, total, rank: t.ranks.find((r) => total <= r.within)?.name ?? null };
        this.phase = 'won';
        this.hint = null;
        w.emit({ type: 'waveClear', wave: 0 });
      }
    }
  }

  /** Someone did it the wrong way: say so once, and put the board up again. */
  private again(b: Board, text: string): void {
    b.hit = false;
    this.redo.push({ b, left: this.w.tuning.training.againAfter });
    if (!this.told) this.say(HEAD, text);
    this.told = true;
  }

  /** Call after every world step. */
  step(): void {
    const { w } = this, p = w.player, t = w.tuning.training;
    this.radioStep();
    if (!p) return;
    this.time += STEP;
    const order = w.orders, near = (at: Vec2, within = t.near) => dist(p, at) <= within;
    if (order.focus) this.marked = order.focus.target;
    // Grenades are live, but nobody gets hurt here.
    for (const u of w.units) if (u.kind === 'marine' && u.state === 'down') w.heal(u);
    for (const r of this.redo) if ((r.left -= STEP) <= 0) r.b.raise(w);
    this.redo = this.redo.filter((r) => r.left > 0);
    for (const b of this.boards) { const id = b.unit?.id; if (b.step(w)) this.struck(b, p, id!); }
    if (this.phase !== 'play') { this.since += STEP; return; }
    this.seconds += STEP;

    switch (this.beat) {
      case 'walk': if (near(places.walk)) this.enter('sprint'); return;
      case 'sprint':
        if (p.sprinting) this.sprinted += STEP;
        if (this.sprinted >= t.sprintSeconds && near(places.sprint, t.near * 2)) return this.enter('line');
        if (near(places.sprint) && !this.told) { this.told = true; this.say(HEAD, 'That was a walk. Run a lap and come back to this mark.'); }
        return;
      case 'line': if (near(places.line)) this.enter('shoot'); return;
      case 'shoot': if (this.done('near')) this.enter('sight'); return;
      case 'sight': if (this.done('far')) this.enter('reload'); return;
      case 'reload': {
        const on = p.weapon!.reload > 0;
        if (this.reloading && !on) this.enter('wire');
        this.reloading = on;
        return;
      }
      case 'wire': if (near(places.wireOut)) this.enter('low'); return;
      case 'low': if (near(places.low) && p.crouched) this.enter('duck'); return;
      case 'duck': if (this.done('low')) this.enter('team'); return;
      case 'team': if (near(places.team, t.near * 1.5)) this.enter('hold'); return;
      case 'hold': {
        if (order.type !== 'hold' || !order.at) { this.time = 0; return; }
        if (dist(order.at, places.hold) > t.holdWithin) {
          this.time = 0;
          if (this.answered !== order.number) { this.answered = order.number; this.say(HEAD, 'Not there. Aim closer to mark 6 and order it again.'); }
          return;
        }
        // They are on their way. The next lesson waits until they are set.
        this.aim('Wait for the squad to take cover', places.hold); this.hint = null;
        if (this.time > t.arriveSeconds || w.squad.every((u) => dist(u, order.at!) < t.arriveWithin && Math.hypot(u.vx, u.vz) < 0.2)) this.enter('focus');
        return;
      }
      case 'focus': if (this.set('mark').some((b) => b.hit)) this.enter('sweep'); return;
      case 'sweep': {
        const gunner = w.squad.find((u) => u.role === 'gunner'), busy = gunner?.skill?.task != null;
        if (busy) { this.asked = true; this.hint = null; }
        if (!gunner || (this.asked && !busy && (gunner.skill!.wait > 0 || this.done('gun')))) return this.enter('follow');
        // They could not find a shot. Ask again.
        if (this.asked && !busy) { this.asked = false; this.hint = 'Aim at them. {1|Hold Y, push the left stick up, let go}: machine gunner'; }
        return;
      }
      case 'follow': if (order.type === 'follow') this.enter('ready'); return;
      case 'ready': {
        if (!this.save) { this.save = { at: 'course', ...pack(w, [], this.seconds, 0) }; w.emit({ type: 'checkpoint' }); }
        // The squad stays behind once it has had a moment to come up.
        if (near(places.gate, t.startReach) && w.squad.length) this.stand(true);
        if (p.z <= places.gate.z && p.pz > places.gate.z && Math.abs(p.x - places.gate.x) < 6) this.enter('course');
        return;
      }
      case 'course': {
        this.clock += STEP;
        for (const [id, b] of Object.entries(triggers)) if (!this.sets.has(id) && Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.z - b.z) <= b.d / 2) { this.sets.add(id); this.raise(id); }
        if (p.z <= places.finish.z) this.enter('done');
      }
    }
  }

  /** A round found a board. */
  private struck(b: Board, p: Unit, id: number): void {
    const on = b.plan.set;
    if (on === 'far' && !p.sighted) return this.again(b, 'Good hit, but use focus aim. Hold it, then shoot.');
    if (on === 'low' && !p.crouched) return this.again(b, 'You stood up. Stay crouched and hit it again.');
    if (on === 'mark' && this.marked !== id) return this.again(b, 'Leave it to them. Aim at it and give the focus fire order.');
    if (on === 'gun' && !this.asked) return this.again(b, 'Not you. Put the machine gunner on them.');
    if (b.plan.friendly && this.beat === 'course') { this.lines.length = 0; this.radio = null; this.say(HEAD, 'That was a friendly! Five seconds!'); }
  }
}
