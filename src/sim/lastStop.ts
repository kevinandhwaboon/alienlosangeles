import { STEP } from '../core/loop';
import { clamp, dist, lerp, yawOf, type Vec2 } from '../core/math';
import type { WeaponId } from '../data';
import { places, type Post } from '../levels/lastStop';
import { Ride } from './ride';
import type { Horde } from './survival';
import type { MateRole, Unit } from './types';
import type { World } from './world';

export type Beat = 'dropoff' | 'store' | 'mandown' | 'bus' | 'walk' | 'field';
export type Checkpoint = 'bus' | 'walk' | 'field';

/** Everything a checkpoint keeps. Plain data, so it can be stored. */
export interface Save {
  at: Checkpoint;
  player: { health: number; weapon: WeaponId; ammo: number; reserve: number; frag: number; smoke: number };
  extra: World['extra'];
  squad: { role: MateRole; health: number; uses: number; /** Missing from older saves. */ ammo?: number }[];
  lost: MateRole[];
  /** Health of each civilian still alive. Empty before they are off the bus. */
  civilians: number[];
  seconds: number; kills: number;
}

export interface Loadout { weapon: WeaponId; extra: World['extra']; /** Leaves out the drive in. */ onFoot?: boolean }

/** What the mission needs from whoever moves the civilians. */
export interface Shepherd { send(w: World, to: Vec2, spacing?: number): void; settled(w: World): boolean }

export interface Huey { x: number; y: number; z: number; yaw: number; phase: 'away' | 'in' | 'down' | 'out'; time: number }

/** Text with {action} where a button name goes, so it can follow the device in use. */
export type Hint = string;

const COMMAND = 'Command', DRIVER = 'Ines, bus driver';

/** Mission 1 from the drop-off to the helicopter. Knows the rules of each beat and nothing about the screen. */
export class LastStop {
  beat: Beat = 'dropoff';
  phase: 'play' | 'won' | 'failed' = 'play';
  failure: 'squad' | 'civilians' | null = null;
  objective = '';
  /** Where the objective arrow points. */
  target: Vec2 | null = null;
  hint: Hint | null = null;
  /** The line on the radio right now. */
  radio: { who: string; text: string; left: number } | null = null;
  /** Interact would bring the civilians up now. */
  canCall = false;
  callPrompt: Hint = '';
  /** Seconds left to hold the field. Null outside the last beat. */
  hold: number | null = null;
  readonly huey: Huey = { x: 0, y: 0, z: 0, yaw: 0, phase: 'away', time: 0 };
  /** The Humvee, from the drive in until it has backed away. */
  ride: Ride | null = null;
  aboard = 0;
  seconds = 0;
  kills = 0;
  /** Seconds since it was won or lost. */
  since = 0;
  lost: MateRole[] = [];
  save: Save | null = null;
  /** Which stretch of the walk they are on. */
  leg = 0;
  private stage = 0;
  private time = 0;
  private people = false;
  private group: Unit[] = [];
  private lateDone = false;
  /** Seconds the street has been empty of aliens with the civilians still waiting for the call. */
  private quiet = 0;
  /** Seconds left of telling the player why the civilians will not come yet. */
  private refused = 0;
  private nextWave = 0;
  private readonly lines: { who: string; text: string }[] = [];
  private readonly counted = new Set<number>();

  constructor(private readonly w: World, private readonly horde: Horde, private readonly civ: Shepherd, start: Loadout | Save) {
    const t = w.tuning.mission;
    w.medics = 'corpsman';
    w.extra = start.extra;
    w.squadPower = t.squadPower;
    horde.maxShooters = t.shooters;
    horde.tempo = t.tempo;
    if ('at' in start) this.resume(start);
    else {
      w.spawnPlayer(places.start.x, places.start.z, places.start.yaw, start.weapon);
      const gun = w.player!.weapon!;
      if (start.extra === 'ammo') gun.reserve = Math.round(gun.reserve * w.tuning.units.loadout.extraAmmo);
      w.restock(w.player!);
      w.spawnSquad(places.start, places.start.yaw);
      if (!start.onFoot) this.ride = new Ride(w);
      this.begin('dropoff');
    }
  }

  get civilians(): Unit[] { return this.w.units.filter((u) => u.kind === 'civilian' && u.state === 'active'); }
  /** Civilians still alive, on the ground or in the helicopter. All ten until they leave the bus. */
  get alive(): number { return this.people ? this.civilians.length + this.aboard : this.w.tuning.mission.civilians.count; }
  private get foes(): Unit[] { return this.w.units.filter((u) => u.kind === 'wader' && u.state === 'active'); }

  /* ---------- checkpoints ---------- */

  private resume(s: Save): void {
    const { w } = this, t = w.tuning.mission.checkpoint, at = places.resume[s.at], p = w.spawnPlayer(at.x, at.z, at.yaw, s.player.weapon), gun = p.weapon!;
    p.health = Math.max(t.health, s.player.health);
    const mag = w.tuning.weapons[gun.id].magazine;
    gun.ammo = Math.max(s.player.ammo, mag);
    gun.reserve = Math.max(s.player.reserve, mag * (t.magazines - 1));
    p.pouch.frag = Math.max(s.player.frag, t.frags);
    p.pouch.smoke = s.player.smoke;
    for (const u of w.spawnSquad(at, at.yaw, s.squad.map((m) => m.role).filter((role) => role in w.tuning.squad.roles))) {
      const m = s.squad.find((o) => o.role === u.role)!;
      u.health = Math.max(t.health, m.health);
      if (Number.isFinite(u.skill!.uses)) u.skill!.uses = m.uses;
      const own = u.weapon!, clip = w.tuning.weapons[own.id].magazine;
      if (m.ammo !== undefined) own.reserve = Math.min(own.reserve, Math.max(m.ammo - clip, clip * (t.magazines - 1)));
    }
    // A save from when the squad was larger may name others.
    this.lost = s.lost.filter((role) => role in w.tuning.squad.roles);
    this.seconds = s.seconds; this.kills = s.kills;
    this.save = s;
    if (s.civilians.length) {
      this.people = true;
      const from = s.at === 'walk' ? places.busDoor : places.walk[places.walk.length - 1]!.at;
      s.civilians.forEach((health, i) => { w.spawnCivilian(from.x - 2.5 + (i % 5) * 1.05, from.z + Math.floor(i / 5) * 0.9, 0).health = health; });
      this.civ.send(w, from);
    }
    this.begin(s.at);
  }

  private checkpoint(at: Checkpoint): void {
    const { w } = this, p = w.player!, gun = (p.slung ?? p.weapon)!;
    this.save = {
      at, extra: w.extra, lost: [...this.lost], seconds: this.seconds, kills: this.kills,
      player: { health: p.health, weapon: gun.id, ammo: gun.ammo, reserve: gun.reserve, frag: p.pouch.frag, smoke: p.pouch.smoke },
      // JSON has no infinity. Jobs without a limit do not read this back.
      squad: w.squad.filter((u) => u.state !== 'dead' && u.role && u.role !== 'leader').map((u) => ({ role: u.role as MateRole, health: u.health, uses: Number.isFinite(u.skill!.uses) ? u.skill!.uses : 0, ammo: u.weapon!.ammo + u.weapon!.reserve })),
      civilians: this.civilians.map((u) => u.health),
    };
    w.emit({ type: 'checkpoint' });
  }

  /* ---------- small tools ---------- */

  private say(who: string, text: string): void { this.lines.push({ who, text }); }
  /** A line from whoever in the squad can say it. */
  private call(role: MateRole, text: string): void {
    const up = this.w.squad.filter((u) => u.state === 'active'), who = up.find((u) => u.role === role) ?? up[0];
    if (who) this.say(this.w.tuning.squad.roles[who.role as MateRole].name, text);
  }
  private aim(text: string, target: Vec2 | null): void {
    if (text === this.objective) { this.target = target; return; }
    this.objective = text; this.target = target;
    this.w.emit({ type: 'objective' });
  }
  private place(posts: readonly Post[], awake: boolean): Unit[] {
    const p = this.w.player;
    return posts.map((at) => {
      const u = this.w.spawn('wader', at.x, at.z, at.yaw);
      // Alerting it gives it a mind. Then it can be told to sleep.
      this.horde.alert(u, p ?? at);
      if (!awake) { u.brain!.asleep = true; u.brain!.known = null; }
      return u;
    });
  }
  private cleared(units: Unit[]): boolean { return units.every((u) => u.state !== 'active'); }
  private near(at: Vec2, within: number): boolean { return dist(this.w.player!, at) <= within; }

  private radioStep(): void {
    const t = this.w.tuning.mission.radio;
    if (this.radio && (this.radio.left -= STEP) > -t.gap) return;
    this.radio = null;
    const next = this.lines.shift();
    if (!next) return;
    this.radio = { ...next, left: t.base + next.text.length * t.perLetter };
    this.w.emit({ type: 'say', ...next });
  }

  /* ---------- running ---------- */

  /** Call after every world step. */
  step(): void {
    const { w } = this;
    this.radioStep();
    if (this.ride && this.driveIn(this.ride)) return;
    for (const u of w.units) {
      if (u.state !== 'dead' || this.counted.has(u.id)) continue;
      this.counted.add(u.id);
      if (u.kind === 'wader') this.kills++;
      else if (u.role && u.role !== 'leader' && !this.lost.includes(u.role)) this.lost.push(u.role);
      else if (u.kind === 'civilian' && this.phase === 'play') this.say(COMMAND, `We just lost a civilian. ${this.alive} left.`);
    }
    if (this.phase !== 'play') { this.since += STEP; this.fly(); return; }
    this.seconds += STEP;
    this.time += STEP;
    this.canCall = false;
    if (this.lose()) return;
    switch (this.beat) {
      case 'dropoff': return this.dropoff();
      case 'store': return this.store();
      case 'mandown': return this.mandown();
      case 'bus': return this.bus();
      case 'walk': return this.walk();
      case 'field': return this.field();
    }
  }

  private lose(): boolean {
    const { w } = this, p = w.player, medic = w.squad.some((u) => u.role === 'corpsman' && u.state === 'active');
    this.failure = !p || p.state === 'dead' || (p.state === 'down' && !medic) ? 'squad' : this.alive < w.tuning.mission.civilians.needed ? 'civilians' : null;
    if (!this.failure) return false;
    this.phase = 'failed';
    this.hint = null;
    w.emit({ type: 'over' });
    return true;
  }

  private begin(beat: Beat): void {
    this.beat = beat;
    this.stage = 0;
    this.time = 0;
    this.hint = null;
    this.lateDone = false;
    switch (beat) {
      case 'dropoff':
        this.group = this.place([places.lone], false);
        if (this.ride) this.hint = '{interact}: skip the ride';
        else this.aim('Move up the street', places.lone);
        this.say(COMMAND, 'A city bus is stranded inside the evacuation line, four blocks north of you. Ten people aboard.');
        this.say(DRIVER, "This is the 9 bus. I've got nine passengers and the doors shut. There are things in the street.");
        return;
      case 'store':
        this.group = this.place(places.corner, false);
        this.aim('Clear the corner by the market', places.cornerCentre);
        return;
      case 'mandown':
        this.aim('Move up past the church', places.yard);
        this.say(DRIVER, "I can hear shooting. Is that you? We're just past the church.");
        return;
      case 'bus':
        this.group = this.place(places.bus, false);
        this.aim('Clear the bus stop', places.busStop);
        this.call('rifleman', 'Bus ahead. Two teams of them around it. Ammo crate on the left.');
        return;
      case 'walk':
        this.say(DRIVER, "You came. Okay. Everybody, stay together and do what they say.");
        this.say(COMMAND, 'A helicopter can reach the school field, three blocks north. The street is shut, so cut through the market lot.');
        return this.startLeg(0);
      case 'field': {
        const t = this.w.tuning.mission.field;
        this.hold = t.holdSeconds;
        this.nextWave = t.firstWave;
        this.leg = places.walk.length;
        this.aim('Hold the field until the helicopter lands', places.pad);
        this.say(COMMAND, 'Your ride is three minutes out. Hold that field.');
        this.call('gunner', 'Get everyone behind something. Ammo is by the shed.');
      }
    }
  }

  /* 0. The ride in. True while the player is still aboard. */
  private driveIn(r: Ride): boolean {
    const was = r.phase, aboard = r.carrying;
    if (aboard && this.w.called) r.skip();
    r.step();
    if (was === 'in' && r.phase !== 'in') {
      const first = this.w.squad[0];
      if (first) this.w.emit({ type: 'bark', unit: first.id, text: 'Out! Go, go!' });
      this.lines.unshift({ who: 'Humvee driver', text: "This is as far as I can take you. I'll be back behind the line." });
    }
    if (aboard && !r.carrying) { this.hint = null; this.aim('Move up the street', places.lone); }
    if (r.phase === 'gone') this.ride = null;
    return r.carrying;
  }

  /* 1. One Wader with its back turned. */
  private dropoff(): void {
    const e = this.group[0]!, p = this.w.player!;
    if (this.stage === 0 && dist(p, e) < 21) {
      this.stage = 1;
      this.call('rifleman', "One by the burned car. It hasn't seen us. Shoot the light on its back.");
      this.hint = 'Plates stop most rounds from the front. The glowing core on its back does not';
    }
    if (e.state !== 'active' || p.z < e.z - 8) this.begin('store');
  }

  /* 2. Three hold a crossroads. Hold, pin, go round. */
  private store(): void {
    const awake = this.group.some((u) => u.brain && !u.brain.asleep);
    if (this.stage === 0 && (awake || this.near(places.cornerCentre, 27))) {
      this.stage = 1; this.time = 0;
      this.call('gunner', "Three at the corner. Put us behind something and we'll keep their heads down.");
      this.hint = '{holdHere}: the squad holds where you aim';
    }
    if (this.stage === 1 && (this.w.orders.type === 'hold' || this.time > 10)) { this.stage = 2; this.time = 0; this.hint = '{ability}: ask the machine gunner to suppress them'; }
    if (this.stage === 2 && (this.w.squad.some((u) => u.role === 'gunner' && u.skill!.wait > 0) || this.time > 10)) { this.stage = 3; this.time = 0; this.hint = 'The alley on the left comes out beside them. Go round while they are pinned'; }
    if (this.stage === 3 && this.time > 14) this.hint = null;
    if (this.cleared(this.group)) this.begin('mandown');
  }

  /* 3. The ambush. Someone goes down in the open. */
  private mandown(): void {
    const { w } = this, p = w.player!;
    if (this.stage === 0) {
      if (w.orders.type === 'hold' && this.time > 4) this.hint = '{follow}: call the squad back to you';
      else this.hint = null;
      if (p.z > places.ambushAt) return;
      this.stage = 1; this.time = 0;
      this.group = this.place(places.ambush, true);
      const up = w.squad.filter((u) => u.state === 'active');
      const hit = up.find((u) => u.role === 'rifleman') ?? up.find((u) => u.role !== 'corpsman');
      if (hit) {
        w.emit({ type: 'boltHit', x: hit.x, z: hit.z, dirX: -1, dirZ: 0, unit: hit.id });
        w.hurt(hit, hit.health);
        this.call('corpsman', `Contact right! ${w.tuning.squad.roles[hit.role as MateRole].name} is down! Send me and I'll go.`);
      } else this.call('corpsman', 'Contact right!');
      this.aim('Beat the ambush and get your Marine up', places.yard);
    }
    const down = w.squad.some((u) => u.state === 'down');
    this.hint = !down ? null : w.orders.revive ? '{smoke}: smoke hides the corpsman while they work' : Math.floor(this.time / 6) % 2 ? 'Hold {interact} and walk to drag a casualty behind cover' : '{sendHelp}: send the corpsman to the casualty';
    if (!this.cleared(this.group)) return;
    if (down) return this.aim('Get your Marine up', w.squad.find((u) => u.state === 'down')!);
    this.begin('bus');
    this.checkpoint('bus');
  }

  /* 4. Two teams around the bus. */
  private bus(): void {
    if (this.stage === 0 && this.near(places.busStop, 24)) {
      this.stage = 1; this.time = 0;
      this.hint = '{ability}: every specialist has a job. Grenades and rockets clear a crowd';
    }
    if (this.stage === 1 && this.time > 14) this.hint = null;
    if (!this.lateDone && this.group.filter((u) => u.state === 'active').length <= 2) {
      this.lateDone = true;
      this.group.push(...this.place(places.busLate, true));
      this.call('rifleman', 'Another team, coming up the side street!');
    }
    if (!this.cleared(this.group)) return;
    if (this.stage < 2) {
      this.stage = 2; this.time = 0;
      this.hint = null;
      this.people = true;
      const { x, z } = places.busDoor;
      for (let i = 0; i < this.w.tuning.mission.civilians.count; i++) this.w.spawnCivilian(x - 1.6 + (i % 5) * 0.8, z + Math.floor(i / 5) * 0.8, 0);
      this.civ.send(this.w, { x: places.busStop.x + 2, z: places.busStop.z + 2.4 });
    }
    this.begin('walk');
    this.checkpoint('walk');
  }

  /* 5. Clear the way, then call them up. */
  private startLeg(i: number): void {
    const leg = places.walk[i]!;
    this.leg = i;
    this.stage = this.quiet = this.refused = 0;
    this.lateDone = false;
    this.group = this.place(leg.ahead, false);
    this.aim(['Clear the way to the passage on the left', 'Clear the market lot', 'Cross the side street', 'Reach the school field'][i]!, leg.at);
    if (i === 0) this.hint = 'The civilians wait until you call them. Clear the way first';
    if (i === 1) this.call('rifleman', 'Lot looks busy. Leave them in the passage till it is clear.');
    if (i === 3) this.say(COMMAND, 'The school is right in front of you. Shed on the left side of the field.');
  }

  private walk(): void {
    const { w } = this, t = w.tuning.mission.civilians, leg = places.walk[this.leg]!;
    if (this.stage === 0) {
      const before = this.quiet, left = this.foes, here = this.near(leg.at, t.callWithin), up = w.player!.state === 'active';
      this.quiet = left.length ? 0 : before + STEP;
      // With the way clear they can be called from anywhere. Before that, only from the safe point itself.
      this.canCall = up && (here || !left.length);
      if (!left.length) this.aim('Call the civilians up', leg.at);
      if (before < t.remindAfter && this.quiet >= t.remindAfter) this.say(DRIVER, "It's gone quiet. We're still waiting for your call.");
      this.callPrompt = `${this.quiet >= t.remindAfter ? 'The civilians are still waiting. ' : ''}{interact}: call them up to ${here ? 'you' : 'the next safe point'}`;
      if (this.canCall) this.hint = null;
      else if (w.called) {
        // Never leave the button without an answer.
        this.refused = t.refusalSeconds;
        this.hint = `Not yet. ${left.length === 1 ? 'One alien is' : `${left.length} aliens are`} still on the way. Follow the arrow`;
      }
      if (this.refused > 0 && left.length) {
        this.refused -= STEP;
        this.target = this.refused > 0 ? left.reduce((a, b) => (dist(a, w.player!) < dist(b, w.player!) ? a : b)) : leg.at;
        if (this.refused <= 0) this.hint = null;
      }
      if (!this.canCall || !w.called) return;
      this.stage = 1; this.time = 0;
      this.hint = null;
      this.civ.send(w, leg.at);
      this.aim('Cover the civilians', leg.at);
      const lead = w.squad.find((u) => u.state === 'active');
      if (lead) w.emit({ type: 'bark', unit: lead.id, text: 'Come up! Now!' });
      return;
    }
    // Called from a distance, they run on ahead. The next aliens wait until someone is there to cover them.
    if (!this.lateDone && this.time > 2.5 && this.near(leg.at, t.escortWithin)) {
      this.lateDone = true;
      if (leg.late.length) { this.group.push(...this.place(leg.late, true)); this.call('gunner', 'More of them, coming in on the side!'); }
    }
    if (this.time < 1 || !this.lateDone || !this.civ.settled(w)) return;
    // Nobody moves on with aliens at their backs.
    if (!this.cleared(this.group)) return this.aim('Finish off the last of them', this.group.find((u) => u.state === 'active')!);
    if (this.leg + 1 < places.walk.length) return this.startLeg(this.leg + 1);
    this.begin('field');
    this.checkpoint('field');
  }

  /* 6. Three minutes, then everyone aboard. */
  private field(): void {
    const { w } = this, t = w.tuning.mission.field, h = w.tuning.mission.huey, p = w.player!;
    const before = this.hold!, k = clamp(1 - before / t.holdSeconds, 0, 1);
    this.hold = Math.max(0, before - STEP);
    this.horde.maxShooters = Math.round(lerp(w.tuning.mission.shooters, t.shootersLast, k));
    this.horde.tempo = lerp(w.tuning.mission.tempo, t.tempoLast, k);
    this.nextWave -= STEP;
    if (this.nextWave <= 0) {
      const landed = this.huey.phase === 'down', room = Math.round(landed ? t.loadingAlive : lerp(t.alive, t.aliveLast, k)) - this.foes.length;
      this.nextWave = landed ? t.loadingEvery : lerp(t.waveEvery, t.waveEveryLast, k);
      this.arrive(Math.min(room, Math.round(lerp(t.group, t.groupLast, k))));
    }
    const at = (s: number) => before > s && this.hold! <= s;
    if (at(120)) this.say(COMMAND, 'Two minutes.');
    if (at(60)) this.say(COMMAND, 'One minute. Keep the middle of the field clear.');
    if (at(h.flySeconds) || (this.huey.phase === 'away' && this.hold <= h.flySeconds)) {
      this.huey.phase = 'in'; this.huey.time = 0;
      this.say('Pilot', 'I see your field. Coming in from the south.');
    }
    this.fly();
    if (this.huey.phase !== 'down') return;

    if (this.stage === 0) {
      this.aim('Call the civilians to the helicopter', places.pad);
      this.canCall = p.state === 'active' && this.near(places.pad, h.loadCallWithin);
      this.callPrompt = '{interact}: call the civilians to the helicopter';
      if (!this.canCall || !w.called) return;
      this.stage = 1;
      this.say('Pilot', 'Load them up! I am not staying long!');
      this.civ.send(w, this.door, 0.3);
    }
    for (const u of this.civilians) if (dist(u, this.door) < h.doorReach) { w.remove(u); this.aboard++; }
    const waiting = this.civilians.length;
    if (waiting) {
      this.aim('Cover the civilians while they load', places.pad);
      if (this.civ.settled(w)) this.civ.send(w, this.door, 0.3);
      return;
    }
    const behind = w.squad.find((u) => u.state === 'down' && dist(u, places.pad) > h.boardWithin);
    if (behind) return this.aim('Nobody stays behind. Bring your wounded aboard', behind);
    this.aim('Get aboard', places.pad);
    if (p.state !== 'active' || !this.near(places.pad, h.boardWithin)) return;
    this.phase = 'won';
    this.huey.phase = 'out'; this.huey.time = 0;
    this.lines.length = 0;
    this.radio = null;
    this.say('Pilot', `Everybody hold on. ${this.alive} civilians aboard.`);
    this.say(DRIVER, 'Last stop, everybody.');
    // They are aboard now, so nobody can be hit on the way out.
    for (const u of w.units.filter((o) => o.kind === 'marine')) if (u !== p && u.state !== 'dead') w.remove(u);
    w.remove(p);
  }

  /** The side of the helicopter that faces the shed. */
  get door(): Vec2 { return { x: places.pad.x - 1, z: places.pad.z + 2 }; }

  private arrive(count: number): void {
    if (count <= 0) return;
    const { w } = this, marines = w.units.filter((u) => u.kind === 'marine' && u.state === 'active');
    const gap = (e: Vec2) => Math.min(...marines.map((m) => dist(m, e)));
    const far = places.entries.filter((e) => gap(e) > 13), at = far.length ? w.rng.pick(far) : [...places.entries].sort((a, b) => gap(b) - gap(a))[0]!;
    const yaw = yawOf(places.pad.x - at.x, places.pad.z - at.z);
    this.place(Array.from({ length: count }, (_, i) => { const s = (i - (count - 1) / 2) * 1.2; return { x: at.x + Math.cos(yaw) * s, z: at.z - Math.sin(yaw) * s, yaw }; }), true);
  }

  /** Flies the helicopter: a long approach from the south, a flare, and later the way out. */
  private fly(): void {
    const h = this.huey, t = this.w.tuning.mission.huey, pad = places.pad, ease = (k: number) => k * k * (3 - 2 * k);
    if (h.phase === 'away' || h.phase === 'down') return;
    h.time += STEP;
    if (h.phase === 'in') {
      const k = 1 - clamp(h.time / t.flySeconds, 0, 1), d = k * k, drop = ease(clamp((t.flySeconds - h.time) / t.landSeconds, 0, 1));
      h.x = pad.x + t.from.x * d; h.z = pad.z + t.from.z * d; h.y = t.height * drop;
      h.yaw = lerp(pad.yaw, yawOf(-t.from.x, -t.from.z), ease(clamp(k * 2.4, 0, 1)));
      // The downwash walks people off the spot before the wheels touch it.
      if (h.time > t.flySeconds - t.washSeconds) for (const u of this.w.units) if (u.state !== 'dead' && Math.abs(u.x - pad.x) < 3.2 && Math.abs(u.z - pad.z) < 1.8) u.z += (u.z < pad.z ? -1 : 1) * t.washSpeed * STEP;
      if (h.time < t.flySeconds) return;
      h.phase = 'down';
      h.x = pad.x; h.z = pad.z; h.y = 0; h.yaw = pad.yaw;
      // Now there is something there to walk round and hide behind.
      this.w.boxes.push({ x: pad.x, z: pad.z, w: 5, d: 2.2, h: 2.4 });
      return;
    }
    const k = h.time / t.liftSeconds;
    h.y = t.height * 0.7 * k * k;
    h.x = pad.x + Math.max(0, k - 0.45) ** 2 * 26;
    h.z = pad.z + Math.max(0, k - 0.45) ** 2 * 10;
  }
}
