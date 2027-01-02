import { STEP } from '../core/loop';
import { clamp, dist, lerp, yawOf, type Vec2 } from '../core/math';
import { places } from '../levels/lastStop';
import { muster, pack, unpack, type Loadout, type SquadSave } from './checkpoint';
import { Huey } from './huey';
import { Ride } from './ride';
import { Story, type Hint } from './story';
import type { Horde } from './survival';
import type { MateRole, Unit } from './types';
import { entryFor } from './view';
import type { World } from './world';

export type Beat = 'dropoff' | 'store' | 'mandown' | 'bus' | 'walk' | 'field';
export type Checkpoint = 'bus' | 'walk' | 'field';

/** Everything a checkpoint keeps. Plain data, so it can be stored. */
export interface Save extends SquadSave {
  at: Checkpoint;
  /** Health of each civilian still alive. Empty before they are off the bus. */
  civilians: number[];
}
export type { Hint, Loadout };

/** What the mission needs from whoever moves the civilians. */
export interface Shepherd { send(w: World, to: Vec2, spacing?: number, group?: Unit[]): void; settled(w: World): boolean }

const COMMAND = 'Command', DRIVER = 'Ines, bus driver';

/** Mission 1 from the drop-off to the helicopter. Knows the rules of each beat and nothing about the screen. */
export class LastStop extends Story {
  beat: Beat = 'dropoff';
  failure: 'squad' | 'civilians' | null = null;
  /** Interact would bring the civilians up now. */
  canCall = false;
  callPrompt: Hint = '';
  /** Seconds left to hold the field. Null outside the last beat. */
  hold: number | null = null;
  /** Two of them, because one cannot take ten civilians and a squad. */
  readonly hueys: Huey[];
  /** Who goes in which. */
  private readonly lifts = new Map<Unit, Huey>();
  /** The Humvee, from the drive in until it has backed away. */
  ride: Ride | null = null;
  aboard = 0;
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

  constructor(w: World, horde: Horde, private readonly civ: Shepherd, start: Loadout | Save) {
    super(w, horde);
    const t = w.tuning.mission;
    this.hueys = places.pads.map((p) => new Huey(w, p));
    w.medics = 'corpsman';
    w.extra = start.extra;
    w.squadPower = t.squadPower;
    horde.maxShooters = t.shooters;
    horde.tempo = t.tempo;
    if ('at' in start) this.resume(start);
    else {
      muster(w, start, places.start);
      if (!start.onFoot) this.ride = new Ride(w);
      this.begin('dropoff');
    }
  }

  get civilians(): Unit[] { return this.w.units.filter((u) => u.kind === 'civilian' && u.state === 'active' && !u.riding); }
  /** Civilians still alive, on the ground or in a helicopter. All ten until they leave the bus. */
  get alive(): number { return this.people ? this.civilians.length + this.aboard : this.w.tuning.mission.civilians.count; }

  /* ---------- checkpoints ---------- */

  private resume(s: Save): void {
    const { w } = this;
    this.lost = unpack(w, s, places.resume[s.at]);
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
    const { w } = this;
    this.save = { at, ...pack(w, this.lost, this.seconds, this.kills), civilians: this.civilians.map((u) => u.health) };
    w.emit({ type: 'checkpoint' });
  }

  /* ---------- running ---------- */

  /** Call after every world step. */
  step(): void {
    this.radioStep();
    if (this.ride && this.driveIn(this.ride)) return;
    this.count();
    if (this.phase !== 'play') { this.since += STEP; for (const h of this.hueys) h.step(); return; }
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

  protected override civilianLost(): void { if (this.phase === 'play') this.say(COMMAND, `We just lost a civilian. ${this.alive} left.`); }

  private lose(): boolean {
    const { w } = this;
    this.failure = this.beaten ? 'squad' : this.alive < w.tuning.mission.civilians.needed ? 'civilians' : null;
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
        this.aim('Hold until the helicopters land', places.landing);
        this.say(COMMAND, 'Your ride is three minutes out. Purple smoke marks where they land. Hold that field.');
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

  /* 6. Three minutes, then the helicopters. */
  private field(): void {
    const { w } = this, t = w.tuning.mission.field, h = w.tuning.mission.huey;
    const before = this.hold!, k = clamp(1 - before / t.holdSeconds, 0, 1);
    this.hold = Math.max(0, before - STEP);
    this.horde.maxShooters = Math.round(lerp(w.tuning.mission.shooters, t.shootersLast, k));
    this.horde.tempo = lerp(w.tuning.mission.tempo, t.tempoLast, k);
    this.nextWave -= STEP;
    if (this.nextWave <= 0) {
      const { landed } = this, room = Math.round(landed ? t.loadingAlive : lerp(t.alive, t.aliveLast, k)) - this.foes.length;
      this.nextWave = landed ? t.loadingEvery : lerp(t.waveEvery, t.waveEveryLast, k);
      this.arrive(Math.min(room, Math.round(lerp(t.group, t.groupLast, k))));
    }
    const at = (s: number) => before > s && this.hold! <= s, first = h.flySeconds + h.apart;
    if (at(120)) this.say(COMMAND, 'Two minutes.');
    if (at(60)) this.say(COMMAND, 'One minute. Keep the middle of the field clear.');
    if (this.hueys[0]!.phase === 'away' && this.hold <= first) {
      this.hueys.forEach((o, i) => o.come(i * h.apart));
      this.say('Pilot', 'I see your field. Two birds, coming in from the south.');
    }
    for (const o of this.hueys) o.step();
    if (this.landed) this.load();
  }

  /** Smoke marks both spots from the start of the hold until a helicopter stands there. `blown` is how hard its blades push the smoke flat. */
  get signals(): (Vec2 & { blown: number })[] {
    if (this.beat !== 'field') return [];
    const { smokeBlownBelow: low } = this.w.tuning.mission.huey;
    return this.hueys.filter((o) => o.phase === 'away' || o.phase === 'in').map((o) => ({ x: o.pad.x, z: o.pad.z, blown: o.phase === 'in' ? clamp(1 - o.y / low, 0, 1) : 0 }));
  }
  /** The landing spots are out of view from the shed, so the hold opens with a look at them. */
  get glance(): Vec2 | null {
    const t = this.w.tuning.mission.field;
    return this.beat === 'field' && this.phase === 'play' && this.hold! > t.holdSeconds - t.glanceSeconds ? places.smoke : null;
  }
  get landed(): boolean { return this.hueys.every((o) => o.phase === 'down'); }
  private nearest(at: Vec2): Huey { return this.hueys.reduce((a, b) => (dist(a, at) <= dist(b, at) ? a : b)); }
  /** Half in each, going by who stands nearer to which. */
  private split(units: Unit[]): void {
    const [a, b] = this.hueys as [Huey, Huey];
    [...units].sort((p, q) => dist(p, a) - dist(p, b) - dist(q, a) + dist(q, b)).forEach((u, i) => this.lifts.set(u, i < units.length / 2 ? a : b));
  }
  private gather(): void { for (const o of this.hueys) this.civ.send(this.w, o.door, 0.3, this.civilians.filter((u) => this.lifts.get(u) === o)); }

  /* 7. The civilians first, then the squad, then the player. */
  private load(): void {
    const { w } = this, h = w.tuning.mission.huey, p = w.player!;
    if (this.stage === 0) {
      this.aim('Call the civilians to the helicopters', places.landing);
      this.canCall = p.state === 'active';
      this.callPrompt = '{interact}: call the civilians to the helicopters';
      if (!this.canCall || !w.called) return;
      this.stage = 1;
      this.say('Pilot', 'Load them up, five to a bird! I am not staying long!');
      this.split(this.civilians);
      this.gather();
    }
    if (this.stage === 1) {
      for (const o of this.hueys) {
        const next = o.ready && this.civilians.filter((u) => this.lifts.get(u) === o && dist(u, o.door) < h.doorReach).sort((a, b) => dist(a, o.door) - dist(b, o.door))[0];
        if (next) { o.board(next); this.aboard++; }
      }
      const waiting = this.civilians.length;
      if (waiting || !this.hueys.every((o) => o.settled)) {
        this.aim('Cover the civilians while they board', places.landing);
        if (waiting && this.civ.settled(w)) this.gather();
        return;
      }
      const behind = w.squad.find((u) => u.state === 'down' && dist(u, this.nearest(u)) > h.boardWithin);
      if (behind) return this.aim('Nobody stays behind. Bring your wounded to a helicopter', behind);
      const bird = this.nearest(p);
      if (!this.near(bird, h.squadWithin)) return this.aim('Bring your squad to the helicopters', bird.door);
      this.stage = 2; this.time = 0;
      w.orders.type = 'follow'; w.muster = true;
      this.split(w.squad.filter((u) => u.state !== 'dead'));
      this.say('Pilot', 'Civilians are in. Marines, get on!');
    }
    // Once the squad is climbing in there is nobody left to carry anyone, so the wounded are helped straight up.
    for (const u of [p, ...w.squad]) if (u.state === 'down') w.heal(u);
    const left = w.squad.filter((u) => u.state === 'active' && !u.riding);
    for (const o of this.hueys) {
      // A straggler gets longer and longer arms held out to them.
      const reach = h.runWithin * Math.max(1, this.time / h.squadPatience), next = o.ready && left.filter((u) => this.lifts.get(u) === o && dist(u, o) < reach).sort((a, b) => dist(a, o) - dist(b, o))[0];
      if (next) o.board(next);
    }
    if (!p.riding) {
      const bird = this.nearest(p);
      this.aim(left.length ? 'Cover your squad while they board' : 'Get aboard', bird.door);
      if (!left.length && bird.ready && this.near(bird, h.boardWithin)) bird.board(p);
      return;
    }
    if (!this.hueys.every((o) => o.settled)) return;
    this.phase = 'won';
    this.hueys.forEach((o, i) => o.leave(i * h.out.apart));
    this.lines.length = 0;
    this.radio = null;
    this.say('Pilot', `Everybody hold on. ${this.alive} civilians aboard.`);
    this.say(DRIVER, 'Last stop, everybody.');
  }

  private arrive(count: number): void {
    if (count <= 0) return;
    const { w } = this, marines = w.units.filter((u) => u.kind === 'marine' && u.state === 'active');
    const gap = (e: Vec2) => Math.min(...marines.map((m) => dist(m, e)));
    const at = entryFor(w.tuning.camera, w.player, places.entries, gap, 13, (from) => w.rng.pick(from));
    const yaw = yawOf(places.landing.x - at.x, places.landing.z - at.z);
    this.place(Array.from({ length: count }, (_, i) => { const s = (i - (count - 1) / 2) * 1.2; return { x: at.x + Math.cos(yaw) * s, z: at.z - Math.sin(yaw) * s, yaw }; }), true);
  }
}
