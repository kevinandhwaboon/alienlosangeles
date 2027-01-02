import { STEP } from '../core/loop';
import { clamp, dist, lerp, yawOf, type Vec2 } from '../core/math';
import { grounds, spots, stops, type Ground } from '../levels/highTide';
import type { Post } from '../levels/types';
import { Arrivals } from './arrivals';
import { Breach } from './breach';
import { Breakwater } from './breakwater';
import { muster, pack, unpack, type Loadout, type SquadSave } from './checkpoint';
import { Mortar } from './mortar';
import { Ride } from './ride';
import { Story, type Hint } from './story';
import type { Horde } from './survival';
import { Train } from './train';
import type { OtherTeam } from '../ai/squad';
import type { SquadOrders, Unit } from './types';
import { entryFor } from './view';
import type { World } from './world';
import type { Shepherd } from './lastStop';

export type Beat = 'drive' | 'pods' | 'hold' | 'vehicle' | 'retreat' | 'street' | 'station' | 'arrive' | 'clear' | 'board' | 'base';
export type Checkpoint = 'hold' | 'retreat' | 'street' | 'station' | 'bergamot' | 'culver' | 'usc';
/** Everything a checkpoint keeps, and everything that moves on from one place to the next. */
export interface Save extends SquadSave { at: Checkpoint }

const GROUND: Record<Checkpoint, Ground> = { hold: 'beach', retreat: 'beach', street: 'colorado', station: 'colorado', bergamot: 'bergamot', culver: 'culver', usc: 'usc' };
/** Which place a start or a save belongs to. */
export const groundOf = (s: Loadout | Save): Ground => ('at' in s ? GROUND[s.at] : 'beach');
/** The station after each place. */
const ONWARD: Record<Ground, Checkpoint> = { beach: 'street', colorado: 'bergamot', bergamot: 'culver', culver: 'usc', usc: 'usc' };

/** Somewhere the story wants the camera, and how much further than usual it sees through the haze. */
export interface Shot { x: number; z: number; distance: number; pitchDeg: number; haze?: number }

/** Who the mission needs besides the aliens. */
export interface Cast {
  horde: Horde;
  /** Walks the train operator about. */
  walker: Shepherd;
  /** Hands the other fire team to someone who runs it, with orders of its own. */
  lead(team: OtherTeam): void;
}

const COMMAND = 'Command', BRAVO = 'Bravo Team Leader', DRIVER = 'Humvee driver', TEO = 'Teo, train operator';
/** The one by the cab. */
const FRONT_DOOR = 3;
const ally = (at: Vec2): SquadOrders => ({ type: 'hold', at: { x: at.x, z: at.z }, focus: null, revive: null, number: 1 });

/**
 * The mission before Last Stop: hold the beach at Santa Monica, lose it, and get out on the last train east.
 * One of these runs one place. Leaving for the next hands over a save in `next`, and a new one picks it up there.
 */
export class HighTide extends Story {
  beat: Beat = 'drive';
  readonly ground: Ground;
  save: Save | null = null;
  /** Set once this place is behind them. Whoever runs the game moves everyone on. */
  next: Save | null = null;
  ride: Ride | null = null;
  /** Humvees that only stand there. */
  readonly parked: Post[] = [];
  readonly mortars: Mortar[] = [];
  breakwater: Breakwater | null = null;
  train: Train | null = null;
  operator: Unit | null = null;
  /** What has grown across the rails, 1 to 0 as it withers. */
  root: (Vec2 & { grown: number }) | null = null;
  /** The road out has filled up behind them. */
  jammed = false;
  /** Seconds on the clock, when there is one. */
  hold: number | null = null;
  /** A short line under the objective. */
  note = '';
  /** Point at aliens that are out of sight. Off while a mortar crew still has to be found. */
  seek = false;
  /** Seconds since everyone is aboard and it set off. */
  leaving = 0;
  /** Seconds in this place. */
  clock = 0;
  wave = 0;
  private readonly arrivals: Arrivals;
  private allies: Unit[] = [];
  /** What the other team is up to. Its own leader decides, not the player. */
  private bravo: SquadOrders | null = null;
  private shift = 0;
  private breach: Breach | null = null;
  private readonly downFor = new Map<Unit, number>();
  private stage = 0;
  private time = 0;
  private group: Unit[] = [];
  private queue: number[] = [];
  private gap = 0;
  /** Seconds that nothing but a mortar crew has been left. */
  private hunting = 0;
  /** Seconds that a gun on its way still has to wait. */
  private gunIn = 0;
  private told = false;
  private think = 0;
  private readonly seen = new Set<number>();

  constructor(w: World, private readonly cast: Cast, start: Loadout | Save) {
    super(w, cast.horde);
    const t = w.tuning.hightide;
    this.arrivals = new Arrivals(w);
    this.ground = groundOf(start);
    w.medics = 'corpsman';
    w.extra = start.extra;
    w.squadPower = t.squadPower;
    this.pace(t);
    if ('at' in start) {
      const resume = { hold: spots.beach.hold, retreat: spots.beach.retreat, street: spots.colorado.start, station: spots.colorado.station }[start.at as string] ?? grounds[this.ground].playerSpawn;
      this.lost = unpack(w, start, resume);
      this.seconds = start.seconds; this.kills = start.kills;
      this.save = start;
    } else muster(w, start, spots.beach.start);
    if (this.ground === 'beach') this.beach(start);
    else if (this.ground === 'colorado') this.colorado((start as Save).at === 'station');
    else this.arrival();
  }

  /* ---------- small tools ---------- */

  private pace(t: { shooters: number; tempo: number }): void { this.horde.maxShooters = t.shooters; this.horde.tempo = t.tempo; }
  private pass(at: Checkpoint): void { this.save = { at, ...pack(this.w, this.lost, this.seconds, this.kills) }; this.w.emit({ type: 'checkpoint' }); }
  private start(beat: Beat): void { this.beat = beat; this.stage = this.time = 0; this.hint = null; this.hold = null; this.note = ''; }
  /** Nobody is left behind: the wounded are helped along. */
  private gather(): void { for (const u of this.w.units) if (u.kind === 'marine' && u.state === 'down' && !u.ally) this.w.heal(u); }
  /** Off to the next place. The train ride is long enough to patch everyone up. */
  private leave(): void {
    this.gather();
    const at = ONWARD[this.ground], s = pack(this.w, this.lost, this.seconds, this.kills);
    if (at !== 'street') { s.player.health = this.w.player!.maxHealth; for (const m of s.squad) m.health = this.w.tuning.units.marine.health; }
    this.next = this.save = { at, ...s };
    this.w.emit({ type: 'checkpoint' });
  }
  private get crews(): Mortar[] { return this.mortars.filter((m) => m.alive); }
  /** Aliens that are not working a mortar. */
  private get walkers(): Unit[] { return this.foes.filter((u) => !u.serving); }
  /** A gun, its crew of two, and one more to look after them, who comes looking for the squad. */
  private mortar(at: Post): void {
    const m = new Mortar(this.w, at.x, at.z, at.yaw), g = this.w.tuning.hightide.mortarGuard;
    this.mortars.push(m);
    this.place([{ ...m.at(g.side, g.fwd), yaw: at.yaw }], true);
    this.hunting = 0; this.told = false;
  }

  /** Puts a stop to the search once it has gone on for long: then the arrow shows where they are. */
  private hunt(where: string): boolean {
    const [m] = this.crews;
    if (!m) return false;
    const t = this.w.tuning.hightide, found = m.crew.some((u) => this.w.sees(this.w.player!, u)), near = this.w.player!;
    if (this.walkers.length && !this.arrivals.busy) this.hunting += STEP * 0.3; else this.hunting += STEP;
    if (!this.walkers.length || found) this.aim('Find the mortar and kill its crew', found || this.hunting > t.revealAfter ? this.crews.map((c) => ({ x: c.x, z: c.z })).sort((a, b) => dist(a, near) - dist(b, near))[0]! : null);
    if (!this.told && m.heard) {
      this.told = true;
      this.hint = `The rings on the ground show where shells will land, so keep moving. ${where}`;
    }
    return true;
  }
  /** Brings a few in from out of sight. */
  private arrive(count: number, entries: readonly Vec2[], toward: Vec2): Unit[] {
    if (count <= 0) return [];
    const { w } = this, marines = w.units.filter((u) => u.kind === 'marine' && u.state === 'active');
    const gap = (e: Vec2) => Math.min(...marines.map((m) => dist(m, e)));
    const at = entryFor(w.tuning.camera, w.player, entries, gap, 13, (from) => w.rng.pick(from)), yaw = yawOf(toward.x - at.x, toward.z - at.z);
    return this.place(Array.from({ length: count }, (_, i) => { const s = (i - (count - 1) / 2) * 1.2; return { x: at.x + Math.cos(yaw) * s, z: at.z - Math.sin(yaw) * s, yaw }; }), true);
  }
  /** Brings a few up out of the sea, abreast. */
  private land(count: number): void {
    const { w } = this, e = w.tuning.hightide.emerge, s = spots.beach.surf, z = w.rng.range(s.z0, s.z1);
    for (let i = 0; i < count; i++) {
      const at = z + (i - (count - 1) / 2) * 1.9, [u] = this.place([{ x: s.x, z: at, yaw: Math.PI / 2 }], true);
      this.arrivals.add(u!, { x: s.from, z: at }, { x: s.x + w.rng.range(0, 1.5), z: at }, e.depth, e.speed, true, w.rng.range(0, e.gap));
    }
  }
  /** Brings a few up a flight of stairs, one behind the other. */
  private climb(count: number): void {
    const { w } = this, e = w.tuning.hightide.emerge, p = w.player!, [near, far] = [...spots.culver.stairs].sort((a, b) => dist(a.top, p) - dist(b.top, p));
    const way = dist(near!.top, p) < 9 ? far! : w.rng.pick([near!, far!, far!]), side = Math.sign(way.top.x);
    for (let i = 0; i < count; i++) {
      const [u] = this.place([{ x: way.top.x, z: 0, yaw: -side * Math.PI / 2 }], true);
      const z = (i % 2 ? -1 : 1) * 0.5;
      this.arrivals.add(u!, { x: way.foot.x, z }, { x: way.top.x - side * 0.5, z: z * 2.6 }, e.climbDepth, e.climbSpeed, false, i * 0.75);
    }
  }

  /* ---------- running ---------- */

  /** Call after every world step. */
  step(): void {
    const { w } = this;
    this.clock += STEP;
    this.radioStep();
    this.arrivals.step();
    for (const m of this.mortars) m.step();
    this.breakwater?.step();
    this.train?.step();
    this.breach?.step();
    this.stand();
    if (this.beat === 'drive' && this.driveIn()) return;
    this.ride?.step();
    this.count();
    if (this.phase !== 'play') { this.since += STEP; return; }
    if (this.next) { this.leaving += STEP; return; }
    this.seconds += STEP;
    this.time += STEP;
    if (this.beaten) {
      this.phase = 'failed';
      this.hint = null;
      w.emit({ type: 'over' });
      return;
    }
    this.shells();
    if (this.operator && !this.operator.riding && (this.think -= STEP) <= 0) this.follow();
    switch (this.beat) {
      case 'drive': return;
      case 'pods': return this.pods();
      case 'hold': return this.waves();
      case 'vehicle': return this.vehicle();
      case 'retreat': return this.retreat();
      case 'street': return this.street();
      case 'station': return this.station();
      case 'arrive': return this.pullIn();
      case 'clear': return this.clear();
      case 'board': return this.board();
      case 'base': return this.base();
    }
  }

  /** The other team looks after its own until the story says otherwise. */
  private stand(): void {
    if (this.breakwater) return;
    const t = this.w.tuning.hightide.allies;
    for (const u of this.allies) {
      if (u.state === 'active') { u.health = Math.max(u.health, t.floor); this.downFor.delete(u); continue; }
      if (u.state !== 'down') continue;
      const s = (this.downFor.get(u) ?? 0) + STEP;
      this.downFor.set(u, s);
      u.bleed = Math.max(u.bleed, 5);
      if (s > t.upAfter) this.w.heal(u);
    }
    this.lead();
  }
  /** Bravo's leader moves the team between its own positions, to whichever is nearest the aliens on its side of the beach. */
  private lead(): void {
    const o = this.bravo;
    if (!o || (this.shift -= STEP) > 0) return;
    this.shift = this.w.tuning.hightide.allies.shiftEvery;
    const s = spots.beach, home = s.alliesAt, foe = this.walkers.filter((u) => !u.riding).sort((a, b) => dist(a, home) - dist(b, home))[0];
    const to = foe && this.beat === 'hold' ? [...s.alliesWays].sort((a, b) => dist(a, foe) - dist(b, foe))[0]! : home;
    if (dist(to, o.at!) < 0.5) return;
    o.at = { x: to.x, z: to.z };
    o.number++;
  }
  /** Someone calls out the first shell of every mortar. */
  private shells(): void {
    for (const m of this.mortars) if (m.heard && !this.seen.has(m.anchor.id)) { this.seen.add(m.anchor.id); this.call('rifleman', this.seen.size === 1 ? 'Incoming! Something is lobbing shells at us. Watch the ground and move!' : 'Mortar! Another one, a different spot!'); }
    this.seek = !this.crews.length && ['hold', 'street', 'clear'].includes(this.beat);
  }

  /* ---------- 1. the beach ---------- */

  private beach(start: Loadout | Save): void {
    const { w } = this, s = spots.beach;
    const at = 'at' in start ? start.at : null;
    this.parked.push(s.parked);
    if (at || (start as Loadout).onFoot) {
      // The Humvee that brought them is already standing there.
      this.parked.push({ ...s.ride.stop, yaw: s.ride.yaw });
      w.boxes.push({ ...s.ride.stop, ...w.tuning.mission.ride.size });
    } else this.ride = new Ride(w, s.ride, true);
    if (at !== 'retreat') {
      this.allies = (['leader', 'gunner', 'rifleman', 'corpsman'] as const).map((role, i) => { const p = s.allies[i]!; return w.spawnAlly(role, p.x, p.z, p.yaw); });
      this.cast.lead({ orders: (this.bravo = ally(s.alliesAt)), watch: -Math.PI / 2 });
    }
    if (at === 'hold') return this.startHold();
    if (at === 'retreat') { this.breakwater = new Breakwater(w, s.breakwater, [], true); return this.startRetreat(); }
    this.start('drive');
    this.hint = this.ride ? '{interact}: skip the ride' : null;
    this.say(COMMAND, 'Three objects came down off Santa Monica at dawn. Bravo is on the sand below the pier. Join them and take a look.');
    if (!this.ride) this.startPods();
  }

  /** True while the player is still aboard. */
  private driveIn(): boolean {
    const r = this.ride!, was = r.phase;
    if (this.w.called) { this.skipped = true; r.skip(); }
    r.step();
    if (was === 'in' && r.phase !== 'in') this.lines.push({ who: DRIVER, text: "Appian Way, end of the ride. I'll keep the engine warm for you." });
    if (r.carrying) return true;
    this.startPods();
    return false;
  }
  private skipped = false;
  /** The opening looks over the pier before it settles on the road. */
  get opening(): boolean { return this.beat === 'drive' && !this.skipped && this.clock < this.w.tuning.hightide.opening.seconds; }

  private startPods(): void {
    this.start('pods');
    this.hint = 'Walk up to each pod to inspect it';
    this.say(BRAVO, "Alpha, Bravo. We're dug in by the pier. Three pods, all open, nobody home. Give them a look, we'll cover you.");
  }
  private pods(): void {
    const t = this.w.tuning.hightide.pods, left = spots.beach.pods.filter((_, i) => !(this.stage & (1 << i))), p = this.w.player!;
    const at = left.sort((a, b) => dist(a, p) - dist(b, p))[0]!;
    this.aim('Inspect the three pods on the sand', at);
    this.note = `${3 - left.length} of 3`;
    this.gap = this.near(at, t.within) ? this.gap + STEP : 0;
    if (this.gap < t.linger) return;
    this.gap = 0;
    this.stage |= 1 << spots.beach.pods.indexOf(at);
    if (left.length === 3) this.call('corpsman', "Empty. It's wet inside, and the trail goes down to the water. Not away from it.");
    if (left.length === 2) { this.hint = null; this.call('gunner', "This one's empty too. Whatever was in here went for a swim."); }
    if (left.length > 1) return;
    this.say(BRAVO, 'Movement in the surf. Lots of movement. Everyone back to the sandbags!');
    this.say(COMMAND, 'All teams, they are coming out of the water. Hold that beach.');
    this.startHold();
    this.pass('hold');
  }

  private startHold(): void {
    this.start('hold');
    this.wave = 0;
    this.gap = this.w.tuning.hightide.hold.firstWait;
    this.queue = [];
    this.aim('Hold the beach', spots.beach.line);
  }
  private waves(): void {
    const t = this.w.tuning.hightide, wave = t.hold.waves[this.wave - 1], last = this.wave === t.hold.waves.length;
    this.note = this.wave ? `Wave ${this.wave} of ${t.hold.waves.length}` : 'They are coming out of the water';
    this.gap -= STEP;
    if (this.stage === 0) {
      // Between waves.
      if (this.gap > 0) return;
      const now = t.hold.waves[this.wave++]!;
      this.stage = 1; this.time = 0; this.gap = 0;
      this.queue = [...now.groups];
      this.pace(now);
      this.w.emit({ type: 'wave', wave: this.wave });
      return;
    }
    if (this.queue.length && this.gap <= 0 && this.foes.length + this.queue[0]! <= wave!.alive) { this.land(this.queue.shift()!); this.gap = t.hold.groupEvery; }
    if (this.stage === 1 && this.time > t.mortarWait) { this.stage = 2; for (const i of wave!.mortars) this.mortar(spots.beach.mortars[i]!); }
    const crews = this.hunt('Follow the shells back to the crew that fires them');
    if (!crews) { this.aim('Hold the beach', this.near(spots.beach.line, 16) ? null : spots.beach.line); if (this.told) this.hint = null; }
    if (this.queue.length || crews || this.stage < 2 || this.foes.length) return;
    this.w.emit({ type: 'waveClear', wave: this.wave });
    for (const u of this.w.squad) if (u.state === 'active') u.health = u.maxHealth;
    this.stage = 0; this.time = 0; this.gap = t.hold.breather;
    if (this.wave === 1) this.say(BRAVO, "That's the first lot. Top up at the crates. There will be more.");
    if (!last) return;
    this.start('vehicle');
    this.shift = 0;
    this.say(BRAVO, "I think that's all of them. Alpha, come back up to the sandbags. Good shooting.");
  }

  /** The heavy vehicle, and the end of the other team. */
  private vehicle(): void {
    const { w } = this, s = spots.beach, t = w.tuning.hightide;
    if (this.stage === 0) {
      const down = w.squad.find((u) => u.state === 'down');
      this.aim(down ? 'Get your Marine up' : 'Fall back to the sandbags', down ?? s.line);
      if (this.time < 5 || !this.near(s.line, 7.5) || w.player!.state !== 'active') return;
      this.stage = 1; this.time = 0;
      this.gather();
      w.orders.type = 'follow';
      this.breakwater = new Breakwater(w, s.breakwater, this.allies);
      this.aim('', null);
      this.objective = '';
      this.lines.length = 0;
      this.say(BRAVO, 'What is that? In the water, straight out! Everyone down!');
      return;
    }
    if (!this.breakwater!.done) { this.gap = 0; return; }
    this.gap += STEP;
    if (this.gap < t.breakwater.after) return;
    this.call('corpsman', "They're gone. All of Bravo. There's nobody left to help.");
    this.say(COMMAND, 'All teams, the beach is lost. Nothing you have will stop that. Get to your Humvee and get out.');
    this.startRetreat();
    this.pass('retreat');
  }
  /** The camera has the story, and the player's hands are off the controls. */
  get watching(): boolean { return this.phase === 'play' && this.beat === 'vehicle' && this.stage > 0; }

  private startRetreat(): void {
    this.start('retreat');
    this.jammed = true;
    this.pace(this.w.tuning.hightide);
    this.gap = this.w.tuning.hightide.retreat.every * 0.15;
    // The cars that have piled up inside the map can be walked into.
    for (const c of grounds.beach.late!) if (Math.abs(c.z) < grounds.beach.half.z) this.w.boxes.push({ x: c.x, z: c.z, w: c.w, d: c.d, h: c.h });
  }
  private retreat(): void {
    const { w } = this, s = spots.beach, t = w.tuning.hightide.retreat;
    this.gap -= STEP;
    if (this.gap <= 0) { this.gap = t.every; if (this.foes.length < t.alive) this.land(t.group); }
    if (this.stage === 0) {
      this.aim('Retreat to the Humvee', s.humvee);
      this.hint = 'You cannot hurt that thing. Stay out of its rings and keep moving';
      if (!this.near(s.humvee, t.jamWithin)) return;
      this.stage = 1; this.time = 0;
      this.hint = null;
      this.say(DRIVER, "No good. Half the city left their cars on this road, in front of us and behind. We're not driving out of here.");
      this.say(TEO, "Marines! Over here! I drive the E Line. My train's still up at the end of Colorado.");
      this.say(TEO, 'If I can get power to it, I can take all of you east. Nobody is parked on my tracks.');
      this.meet(s.operator);
      return;
    }
    this.aim('Go up the ramp to Colorado Avenue', s.ramp);
    const behind = w.squad.find((u) => u.state === 'down');
    if (!this.near(s.ramp, 5) || w.player!.state !== 'active') return;
    if (behind && dist(behind, s.ramp) > t.gatherWithin && this.stage < 3) return this.aim('Nobody stays behind. Bring your wounded', behind);
    if (this.stage < 3) { this.stage = 3; this.time = 0; }
    if (this.time > 0.6) this.leave();
  }

  /** The train operator. They tag along, and nobody has to look after them. */
  private meet(at: Vec2): void {
    const u = (this.operator = this.w.spawnCivilian(at.x, at.z, yawOf(this.w.player!.x - at.x, this.w.player!.z - at.z)));
    u.outfit = 10;
    u.spared = true;
    u.maxHealth = u.health = this.w.tuning.hightide.operator.health;
  }
  private follow(): void {
    const t = this.w.tuning.hightide.operator, o = this.operator!, p = this.w.player!;
    this.think = t.thinkSeconds;
    const to = this.cab ?? { x: p.x - Math.sin(p.yaw) * t.behind, z: p.z - Math.cos(p.yaw) * t.behind };
    if (dist(o, to) > (this.cab ? 0.8 : t.follow)) this.cast.walker.send(this.w, to, 0.4, [o]);
  }
  private cab: Vec2 | null = null;

  /* ---------- 2. Colorado Avenue ---------- */

  private colorado(station: boolean): void {
    const s = spots.colorado;
    this.train = new Train(this.w, stops.colorado, false);
    const p = this.w.player!;
    this.meet({ x: p.x - Math.sin(p.yaw) * 2.6, z: p.z - Math.cos(p.yaw) * 2.6 });
    if (station) return this.startStation();
    this.start('street');
    this.group = this.place(s.teams[0]!.posts, false);
    this.leg = 0;
    this.say(TEO, 'Straight down Colorado to Fourth. Downtown Santa Monica, end of the line. Or the start of it, today.');
    this.call('gunner', 'Cars everywhere. Good cover for us. Good cover for them.');
  }
  private leg = 0;
  private street(): void {
    const s = spots.colorado, p = this.w.player!;
    while (this.stage + 1 < s.teams.length && p.x > s.teams[this.stage + 1]!.wake) this.group.push(...this.place(s.teams[++this.stage]!.posts, false));
    if (!this.mortars.length && p.x > s.mortarAt) this.mortar(s.mortar);
    const crews = this.hunt('This one is somewhere in the park'), at = s.marks[this.leg]!;
    if (!crews && this.told) this.hint = null;
    if (this.leg + 1 < s.marks.length && p.x > at.x - 3) this.leg++;
    if (crews && !this.walkers.some((u) => !u.brain?.asleep && dist(u, p) < 26)) this.aim('Find the mortar and kill its crew', this.hunting > this.w.tuning.hightide.revealAfter ? s.mortar : null);
    else this.aim('Fight through to the station at Fourth Street', at);
    if (this.stage + 1 < s.teams.length || !this.near(s.marks.at(-1)!, 12)) return;
    if (this.walkers.length) return this.aim('Clear the way to the station', this.walkers.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b)));
    if (crews) return;
    this.startStation();
    this.pass('station');
  }

  private startStation(): void {
    this.start('station');
    this.pace(this.w.tuning.hightide.stations.bergamot);
    this.cab = this.train!.doorway(FRONT_DOOR);
    this.think = 0;
    this.train!.open(FRONT_DOOR);
    this.say(TEO, "There she is. I'll crank the front door and get in the cab. Waking her up cold takes a minute.");
  }
  private station(): void {
    const t = this.w.tuning.hightide.power, s = spots.colorado;
    const tr = this.train!, o = this.operator!;
    if (this.stage < 2) {
      this.aim('Get to the platform', s.platform);
      if (this.stage === 0) { if (!this.near(s.platform, 12)) return; this.stage = 1; this.time = 0; }
      // Into the cab first. The door is shut behind him.
      if (!o.riding) { if (tr.ready && (dist(o, this.cab!) < 1.2 || this.time > t.boardAfter)) tr.board(o); return; }
      if (!tr.settled) return;
      tr.shut();
      this.stage = 2; this.time = 0;
      this.hold = t.seconds;
      this.gap = t.shot.seconds;
      this.say(TEO, "I'm in. Breakers, batteries, brakes. Keep them off my train!");
      this.say(COMMAND, "Alpha, there's a base at Expo Park, by the university. It sits right on the E Line. Get there.");
    }
    this.aim('Hold the platform while the train powers up', this.near(s.platform, 14) ? null : s.platform);
    const before = this.hold!;
    this.hold = Math.max(0, before - STEP);
    const done = 1 - this.hold / t.seconds;
    this.note = done < 0.3 ? 'The operator is closing the breakers' : done < 0.5 ? 'The operator is charging the batteries' : done < 0.8 ? 'Lights on, testing the brakes' : 'Nearly there';
    this.gap -= STEP;
    if (this.gap <= 0 && this.hold > 8) { this.gap = t.groupEvery; this.arrive(Math.min(t.group, t.alive - this.foes.length), s.entries, s.platform); }
    if (before > 25 && this.hold <= 25) this.say(TEO, 'Lights are on. Doors in a few seconds.');
    if (this.hold > 0) return;
    this.say(TEO, 'We have power! All aboard. I always wanted to say that and mean it.');
    this.startBoard();
  }

  /* ---------- 3. from station to station ---------- */

  private arrival(): void {
    const { w } = this;
    const last = this.ground === 'usc', b = w.tuning.hightide.breach;
    this.train = new Train(w, stops[this.ground as 'bergamot'], true, last ? b : undefined);
    this.meet(w.player!);
    this.train.carry([w.player!, ...w.squad, this.operator!]);
    this.start('arrive');
    this.hint = '{interact}: skip ahead';
    if (last) {
      const { guards } = spots.usc;
      guards.forEach((g, i) => this.allies.push(w.spawnAlly((['gunner', 'rifleman', 'leader', 'rifleman'] as const)[i % 4]!, g.x, g.z, g.yaw)));
      this.cast.lead({ orders: ally(spots.usc.gate), watch: Math.PI, posts: guards });
      this.pace(w.tuning.hightide.base);
      this.breach = new Breach(w, this.train, this.place(Array.from({ length: b.aliens }, () => ({ x: this.train!.x, z: this.train!.z, yaw: Math.PI / 2 })), true));
      this.parked.push(...spots.usc.parked);
      this.call('gunner', "Contact, up top! They're dropping out of the sky!");
      this.say(TEO, "They're on my roof! They're coming in through the windows!");
      this.say(COMMAND, 'All posts, hostiles aboard that train. Let Alpha get clear of the doors, then open up.');
      return;
    }
    this.root = { ...spots[this.ground as 'bergamot'].root, grown: 1 };
    if (this.ground === 'bergamot') {
      this.say(TEO, 'Twenty-sixth Street, Bergamot. I was going to run straight through, but something is growing across my rails.');
      this.say(COMMAND, 'That growth dies with the aliens that feed it. Clear the station.');
    } else {
      this.say(TEO, 'Culver City. We are up on the viaduct here, and that stuff is on the rails again.');
      this.call('rifleman', 'They hold the platform. Stairs at both ends, so watch for more coming up.');
    }
    this.group = this.place(spots[this.ground as 'bergamot'].posts, false);
  }

  private pullIn(): void {
    const tr = this.train!;
    if (this.stage === 0) {
      if (this.w.called) { tr.hurry(); this.breach?.finish(); }
      if (tr.moving) return;
      this.stage = 1; this.time = 0;
      this.hint = null;
      tr.open();
    }
    if (this.stage === 1) {
      if (tr.doors < 1) return;
      this.stage = 2;
      tr.letOut(this.breach !== null);
      this.breach?.letOut();
    }
    if (this.w.player!.riding) return;
    if (this.ground === 'usc') return this.startBase();
    this.start('clear');
    this.pace(this.w.tuning.hightide.stations[this.ground as 'bergamot']);
    // The nearest have heard the doors. The rest wake when the shooting reaches them.
    const near = [...this.group].sort((a, b) => dist(a, this.w.player!) - dist(b, this.w.player!)).slice(0, this.w.tuning.hightide.stations[this.ground as 'bergamot'].awake);
    for (const u of near) if (u.brain) { u.brain.asleep = false; this.horde.alert(u, this.w.player!); }
    this.queue = [...this.w.tuning.hightide.stations[this.ground as 'bergamot'].late];
    this.gap = this.w.tuning.hightide.stations.firstWait;
    const first = this.w.squad.find((u) => u.state === 'active');
    if (first) this.w.emit({ type: 'bark', unit: first.id, text: 'Off the train! Go!' });
  }

  private clear(): void {
    const { w } = this, up = this.ground === 'culver', t = w.tuning.hightide.stations[this.ground as 'bergamot'], s = spots[this.ground as 'bergamot'], total = t.late.length;
    this.gap -= STEP;
    if (this.walkers.filter((u) => !u.brain?.asleep).length <= t.under) for (const u of this.group) if (u.brain?.asleep && u.state === 'active') { u.brain.asleep = false; this.horde.alert(u, w.player!); }
    if (this.queue.length && this.foes.length + this.queue[0]! <= t.alive && (this.walkers.length <= 1 || (this.gap <= 0 && this.walkers.length <= t.under))) {
      const n = this.queue.shift()!;
      this.gap = t.every;
      if (up) {
        this.climb(n);
        if (this.stage === 0) { this.stage = 1; this.call('gunner', 'More of them, coming up the stairs!'); }
      } else this.arrive(n, spots.bergamot.entries, s.centre);
      if (t.mortarAfter === total - this.queue.length) this.gunIn = w.tuning.hightide.mortarWait;
    }
    // The gun takes root once the group it came with has been thinned out.
    if (this.gunIn > 0 && this.walkers.length <= t.under && (this.gunIn -= STEP) <= 0) this.mortar(spots.bergamot.mortar);
    const crews = this.hunt('This one is behind the galleries');
    if (!crews) {
      if (this.told) this.hint = null;
      const near = this.near(s.centre, 30), p = w.player!;
      this.aim(up ? 'Clear the platform and the stairs' : 'Clear the station', !near ? s.centre : !this.queue.length && this.foes.length ? this.foes.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b)) : null);
    }
    if (this.queue.length || this.gunIn > 0 || crews || this.foes.length) return;
    w.emit({ type: 'waveClear', wave: 1 });
    this.say(TEO, up ? "It's letting go of the rails. Next stop is the last one. Get in." : "It's drying up. Look at it go. Everybody back on!");
    this.startBoard();
  }

  private startBoard(): void {
    this.start('board');
    this.train!.open();
    this.w.orders.type = 'follow';
  }
  /** The squad first, then the player. */
  private board(): void {
    const { w } = this, t = w.tuning.hightide.train, tr = this.train!, p = w.player!, o = this.operator!;
    if (this.root) this.root.grown = Math.max(0, this.root.grown - STEP / w.tuning.hightide.wither);
    if (this.stage === 1) {
      tr.shut();
      if (tr.doors > 0 || (this.root?.grown ?? 0) > 0) return;
      tr.depart();
      this.stage = 2; this.time = 0;
      return;
    }
    if (this.stage === 2) { if (this.time > t.leaveSeconds) this.leave(); return; }
    if (!o.riding && tr.ready && (dist(o, this.cab ?? o) < 1.6 || this.time > 8)) tr.board(o);
    const left = w.squad.filter((u) => u.state === 'active' && !u.riding), down = w.squad.find((u) => u.state === 'down');
    const door = tr.doorway(tr.nearest(p));
    this.aim(left.length || down ? 'Bring your squad to the train' : 'Get on the train', door);
    w.muster = p.riding !== null || this.near(door, t.squadWithin);
    if (!w.muster) return;
    // With nobody shooting, the wounded are helped aboard.
    if (!this.foes.length || this.time > 20) this.gather();
    const reach = t.boardWithin * Math.max(1, this.time / 3), next = tr.ready && left.sort((a, b) => dist(a, door) - dist(b, door)).find((u) => dist(u, tr.doorway(tr.nearest(u))) < reach);
    if (next) return tr.board(next);
    if (!p.riding) {
      if (!left.length && !down && o.riding && tr.ready && p.state === 'active' && this.near(door, t.playerWithin)) tr.board(p);
      return;
    }
    if (!tr.settled) return;
    this.stage = 1;
    this.aim('', null);
    this.objective = '';
  }

  /* ---------- 4. the base ---------- */

  private startBase(): void {
    this.start('base');
    this.aim('Get behind the sandbags', spots.usc.gate);
    const t = this.w.tuning.hightide.base, first = this.w.squad.find((u) => u.state === 'active');
    this.queue = [...t.late];
    this.gap = t.firstWait;
    if (first) this.w.emit({ type: 'bark', unit: first.id, text: 'Everybody off! Get to the sandbags!' });
    this.cab = null;
    this.say(TEO, "End of the line, and I'm getting off too. Wait for me!");
  }
  /** The base fights its own fight. The squad only has to get to it, and help. */
  private base(): void {
    const t = this.w.tuning.hightide.base, inside = this.near(spots.usc.gate, 7);
    this.gap -= STEP;
    if (this.queue.length && this.gap <= 0 && this.foes.length + this.queue[0]! <= t.alive) {
      this.gap = t.every;
      this.arrive(this.queue.shift()!, spots.usc.entries, spots.usc.gate);
      if (this.stage === 0) { this.stage = 1; this.say(COMMAND, 'More of them, following the tracks. All posts, keep firing.'); }
    }
    const { foes } = this, p = this.w.player!;
    // Whoever is left and hiding is pointed out.
    if (!this.queue.length && this.breach!.empty && foes.length && foes.length <= t.last && inside) return this.aim('Finish off the last of them', foes.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b)));
    if (this.queue.length || foes.length || !this.breach!.empty) return this.aim(inside ? 'Hold the line with the base' : 'Get behind the sandbags', inside ? null : spots.usc.gate);
    if (this.stage < 2) { this.stage = 2; this.w.emit({ type: 'waveClear', wave: 1 }); this.say(COMMAND, 'Cease fire, cease fire. Welcome to Expo Park, Alpha. Come inside the wire.'); }
    this.aim('Walk your squad into the base', spots.usc.gate);
    if (!this.near(spots.usc.gate, this.w.tuning.hightide.walkIn)) { this.time = 0; return; }
    // The operator walks in with them.
    if (dist(this.operator!, spots.usc.gate) > this.w.tuning.hightide.operatorWithin && this.time < this.w.tuning.hightide.operatorWait) return;
    this.phase = 'won';
    this.lines.length = 0;
    this.radio = null;
    this.say(COMMAND, "Get water, get ammo, sit down. There's a bus stranded inside the line with ten people on it, and I'm short of teams.");
    this.say(TEO, 'Fifteen stops, no fares. Best crew I ever carried.');
  }

  /** The train has power. */
  get lit(): boolean { return this.ground !== 'colorado' || this.beat === 'board' || (this.beat === 'station' && this.hold !== null && this.hold <= 25); }

  /** How far along the start-up is, 0 to 1, for the lamps on the panel. */
  get power(): number { return this.ground !== 'colorado' || this.beat === 'board' ? 1 : this.beat === 'station' && this.hold !== null ? 1 - this.hold / this.w.tuning.hightide.power.seconds : 0; }

  /** Where the camera should be instead of over the player. */
  get shot(): Shot | null {
    const t = this.w.tuning.hightide;
    if (this.opening) {
      const k = clamp(this.clock / t.opening.seconds, 0, 1);
      return { x: lerp(t.opening.from.x, t.opening.to.x, k), z: lerp(t.opening.from.z, t.opening.to.z, k), distance: t.opening.distance, pitchDeg: lerp(t.opening.fromPitchDeg, t.opening.pitchDeg, k), haze: t.opening.haze };
    }
    const tr = this.train;
    // The first look at the operator in the cab, before anything arrives.
    if (tr && this.beat === 'station' && this.stage === 2 && this.time < t.power.shot.seconds) return { ...t.power.shot, x: tr.x + t.train.cab - 1, z: tr.z + 0.6 };
    // The roof of the second car as they come down on it, then forward along the train as it pulls in past the campus.
    const s = t.breach.shot, r = this.breach;
    if (tr?.moving && r && r.time > s.from) {
      const k = clamp((r.since - s.after) / s.pan, 0, 1);
      return { x: tr.x - (t.train.car.length + t.train.car.gap) + s.lead + s.ahead * k * k * (3 - 2 * k), z: tr.z - s.above * (1 - k), distance: s.distance, pitchDeg: s.pitchDeg, haze: s.haze };
    }
    // One last look at the base, the train and the university.
    if (r && this.phase === 'won' && this.since > t.farewell.after) return t.farewell;
    const b = this.breakwater;
    if (!this.watching || !b) return null;
    return { x: (b.x + spots.beach.alliesAt.x * 1.4) / 2.4, z: (b.z + spots.beach.alliesAt.z * 0.8) / 1.8, ...t.breakwater.shot };
  }
}
export type { Hint, Loadout };
