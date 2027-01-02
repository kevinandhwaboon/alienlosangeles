import { STEP } from '../core/loop';
import { clamp, dist, lerp, yawOf, type Vec2 } from '../core/math';
import { extraInnings, places } from '../levels/extraInnings';
import type { Post } from '../levels/types';
import { open } from './doors';
import { muster, pack, unpack, type Loadout, type SquadSave } from './checkpoint';
import { Huey } from './huey';
import { Ride } from './ride';
import { Story } from './story';
import type { Horde } from './survival';
import type { Door, MateRole, Unit } from './types';
import { entryFor } from './view';
import type { World } from './world';

export type Beat = 'lot' | 'concourse' | 'office' | 'hall' | 'cage' | 'tunnel' | 'locker' | 'dugout' | 'field' | 'hold';
export type Checkpoint = 'concourse' | 'hall' | 'tunnel' | 'field';
export interface Save extends SquadSave { at: Checkpoint }

type Room = keyof typeof places.rooms;
type Hall = 'concourse' | 'hall' | 'tunnel';
const COMMAND = 'Command', PILOT = 'Pilot';
const HALLS = { concourse: 1, hall: 1, tunnel: 1 };
const ROOMS: Room[] = ['office', 'cage', 'locker'];
/** Where a checkpoint picks the story up, which rooms have been seen by then and which doors stand open. */
const RESUME: Record<Checkpoint, { beat: Beat; seen: string[]; doors: number }> = {
  concourse: { beat: 'concourse', seen: [], doors: 0 },
  hall: { beat: 'hall', seen: ['concourse', 'office'], doors: 1 },
  tunnel: { beat: 'tunnel', seen: ['concourse', 'office', 'hall', 'cage'], doors: 2 },
  field: { beat: 'dugout', seen: ['concourse', 'office', 'hall', 'cage', 'tunnel', 'locker', 'shower'], doors: 4 },
};

/** Mission 3: in through the gates, three doors, the commander, and out over centre field. No idea of the screen. */
export class ExtraInnings extends Story {
  beat: Beat = 'lot';
  ride: Ride | null = null;
  readonly hueys: Huey[];
  save: Save | null = null;
  commander: Unit | null = null;
  /** Seconds until the charge on the beacon goes, once it is set. */
  fuse: number | null = null;
  /** Seconds until the helicopter is down. */
  hold: number | null = null;
  /** Which helicopter-marking smoke and which look ahead the picture should show. */
  glance: Vec2 | null = null;
  private stage = 0;
  private time = 0;
  private group: Unit[] = [];
  private gates: Unit[] = [];
  private readonly halls: Partial<Record<Hall, { units: Unit[]; time: number; late: boolean }>> = {};
  private readonly rooms: Partial<Record<Room, Unit[]>> = {};
  private nextWave = 0;
  private boarding = 0;

  constructor(w: World, horde: Horde, start: Loadout | Save) {
    super(w, horde);
    const t = w.tuning.extrainnings;
    w.roster = [...t.roster] as MateRole[];
    w.offhand = 'flash';
    w.medics = 'corpsman';
    w.extra = start.extra;
    w.squadPower = t.squadPower;
    horde.maxShooters = t.shooters; horde.tempo = t.tempo;
    this.hueys = [new Huey(w, places.pad)];
    for (const plan of extraInnings.doors!) w.addDoor(plan);
    w.site = { ...places.mound, done: 0, seconds: t.beacon.seconds, reach: t.beacon.reach, stand: t.beacon.stand, blown: false };
    if ('at' in start) {
      const from = RESUME[start.at];
      for (const id of from.seen) w.seen.add(id);
      w.doors.slice(0, from.doors).forEach((d) => open(w, d, null));
      this.lost = unpack(w, start, places.resume[start.at]);
      this.seconds = start.seconds; this.kills = start.kills;
      this.save = start;
      w.onDoor = (d) => this.opened(d);
      this.begin(from.beat);
      return;
    }
    w.onDoor = (d) => this.opened(d);
    muster(w, start, places.start);
    if (!start.onFoot) this.ride = new Ride(w, places.ride);
    this.begin('lot');
  }

  /** Doors breached so far. */
  get breached(): number { return this.w.doors.filter((d) => d.zone && d.open).length; }

  private checkpoint(at: Checkpoint): void {
    this.save = { at, ...pack(this.w, this.lost, this.seconds, this.kills) };
    this.w.emit({ type: 'checkpoint' });
  }

  /** Between fights the corpsman sees to everyone still on their feet. */
  private patch(): void {
    const { w } = this, t = w.tuning.extrainnings;
    if (!w.squad.some((u) => u.role === 'corpsman' && u.state === 'active')) return;
    const hurt = [w.player!, ...w.squad].filter((u) => u.state === 'active' && u.health < t.patchTo);
    for (const u of hurt) u.health = t.patchTo;
    if (hurt.length) this.call('corpsman', 'Hold still a second. There, you\'re patched up.');
  }

  /* ---------- what is where ---------- */

  /** A door gives way, and only now is it settled who was behind it. */
  private opened(d: Door): void {
    const { w } = this, id = d.zone as Room | null;
    if (!id) return;
    w.seen.add(id);
    const posts = w.rng.pick(places.rooms[id]), units = this.place(posts, false);
    if (id === 'locker') units.push((this.commander = this.boss(places.throne)));
    this.rooms[id] = units;
    // A charge gives no warning, and neither does a door that gives at the first kick. Anything else, they have heard.
    if (d.blows <= 1) return;
    for (const u of units) { u.brain!.asleep = false; u.brain!.known = { x: d.x - d.nx, z: d.z - d.nz }; u.yaw = u.pyaw = yawOf(d.x - u.x, d.z - u.z); }
  }

  private boss(at: Post): Unit {
    const u = this.place([at], false)[0]!, t = this.w.tuning.units.commander;
    u.boss = true;
    u.health = u.maxHealth = t.health;
    return u;
  }

  /** A hall fills in once somebody looks round its corner or steps through. */
  private look(): void {
    const { w } = this, t = w.tuning.extrainnings.look, near = w.units.filter((u) => u.kind === 'marine' && u.state === 'active' && !u.riding && !u.ally);
    for (const z of extraInnings.zones!) {
      if (w.seen.has(z.id) || !z.from.length) continue;
      const seen = near.some((u) => (Math.abs(u.x - z.x) < z.w / 2 + t.inside && Math.abs(u.z - z.z) < z.d / 2 + t.inside) || (u === w.player && z.from.some((f) => dist(u, f) < t.within && w.clear(u, f))));
      if (!seen) continue;
      w.seen.add(z.id);
      if (!(z.id in HALLS)) continue;
      const id = z.id as Hall;
      this.halls[id] = { units: this.place(places[id].first, false), time: 0, late: false };
    }
    for (const id of ['concourse', 'hall', 'tunnel'] as const) {
      const h = this.halls[id];
      if (!h || h.late) continue;
      if (h.units.some((u) => !u.brain?.asleep)) h.time += STEP;
      if (h.units.filter((u) => u.state === 'active').length > w.tuning.extrainnings.lateBelow && h.time < w.tuning.extrainnings.lateAfter) continue;
      h.late = true;
      h.units.push(...this.place(places[id].late, true));
      this.call('rifleman', id === 'tunnel' ? 'One more, far end!' : 'More of them, on the side!');
    }
  }
  private hallClear(id: Hall): boolean { const h = this.halls[id]; return h !== undefined && h.late && this.cleared(h.units); }
  private roomClear(id: Room): boolean { const u = this.rooms[id]; return u !== undefined && this.cleared(u); }

  /* ---------- running ---------- */

  /** Call after every world step. */
  step(): void {
    this.radioStep();
    if (this.ride && this.driveIn(this.ride)) return;
    this.count();
    if (this.phase !== 'play') { this.since += STEP; for (const h of this.hueys) h.step(); return; }
    this.seconds += STEP; this.time += STEP;
    if (this.beaten) { this.phase = 'failed'; this.hint = null; this.w.emit({ type: 'over' }); return; }
    this.look();
    switch (this.beat) {
      case 'lot': return this.lot();
      case 'concourse': return this.skirmish('concourse', 'office');
      case 'hall': return this.skirmish('hall', 'cage');
      case 'tunnel': return this.skirmish('tunnel', 'locker');
      case 'office': case 'cage': case 'locker': return this.door(this.beat);
      case 'dugout': return this.dugout();
      case 'field': return this.field();
      case 'hold': return this.holdOut();
    }
  }

  private driveIn(r: Ride): boolean {
    const was = r.phase, aboard = r.carrying;
    if (aboard && this.w.called) r.skip();
    r.step();
    if (was === 'in' && r.phase !== 'in') {
      const first = this.w.squad[0];
      if (first) this.w.emit({ type: 'bark', unit: first.id, text: 'Out! Go, go!' });
      this.lines.unshift({ who: 'Humvee driver', text: 'End of the line. Parking is free tonight.' });
    }
    if (aboard && !r.carrying) { this.hint = null; this.aim('Fight through to the stadium gates', places.lotCentre); }
    if (r.phase === 'gone') this.ride = null;
    return r.carrying;
  }

  private begin(beat: Beat): void {
    const { w } = this;
    this.beat = beat; this.stage = 0; this.time = 0; this.hint = null;
    switch (beat) {
      case 'lot':
        this.group = this.place(places.lot, false);
        this.gates = this.place(places.gate, false);
        if (this.ride) this.hint = '{interact}: skip the ride'; else this.aim('Fight through to the stadium gates', places.lotCentre);
        this.say(COMMAND, 'Something inside Avoiders Stadium is giving the orders. It has shut itself in the visitors\' locker room.');
        this.say(COMMAND, 'Go in by the front gates. There are three doors between you and it, and we have no eyes on any room.');
        return;
      case 'concourse':
        this.aim('Clear the concourse', { x: 0, z: 74 });
        this.call('corpsman', 'Gates are open. Stay close to the stands.');
        return;
      case 'hall':
        this.aim('Clear the trophy hall', { x: -9, z: 43 });
        return;
      case 'tunnel':
        this.aim('Clear the service tunnel', { x: 12, z: 30.6 });
        return;
      case 'office':
        this.aim('Breach the security office', places.doors[0]!);
        this.call('breacher', "Door's shut. Look at it and tell me how you want it opened.");
        return;
      case 'cage':
        this.aim('Breach the batting cage', places.doors[1]!);
        this.call('breacher', 'Next door. Something is moving in there, and I can\'t tell how many.');
        return;
      case 'locker':
        this.aim('Breach the visitors\' locker room', places.doors[2]!);
        this.say(COMMAND, 'That is the one. The commander is behind that door. Kill it.');
        this.call('breacher', 'It knows we are here. Get the flash in first.');
        return;
      case 'dugout':
        this.group = this.place(places.guards, false);
        this.aim('Go out through the dugout', places.dugout);
        this.say(COMMAND, 'Commander down. Now the bad news: they have a beacon on the pitcher\'s mound, and it is still calling.');
        return;
      case 'field':
        this.aim('Clear the mound', places.mound);
        this.call('breacher', 'There it is. I carried enough C4 for that.');
        return;
      case 'hold': {
        const t = w.tuning.extrainnings.hold;
        this.hold = t.seconds;
        this.nextWave = t.firstWave;
        this.aim('Hold until the helicopter lands', places.landing);
        this.say(COMMAND, 'Beacon is gone. Your ride is one minute out. Purple smoke in center field.');
      }
    }
  }

  /* 1. The car park and the gates. */
  private lot(): void {
    if (this.stage === 0 && this.near(places.lotCentre, 22)) { this.stage = 1; this.call('rifleman', 'Three by the burned car. More at the gates behind them.'); }
    if (this.cleared(this.group)) this.aim('Clear the gates', places.gateCentre);
    if (!this.cleared([...this.group, ...this.gates])) return;
    this.patch();
    this.begin('concourse');
    this.checkpoint('concourse');
  }

  /* 2, 4, 6. Fights in the open spaces between the doors. */
  private skirmish(id: Hall, next: 'office' | 'cage' | 'locker'): void {
    if (this.hallClear(id)) { this.patch(); this.begin(next); }
  }

  /* 3, 5, 7. Stack up, open it, and go in on the flash. */
  private door(id: Room): void {
    const { w } = this, i = ROOMS.indexOf(id), b = w.breach, d = w.doors[i]!, flashes = w.player!.pouch.flash > 0;
    if (!d.open) {
      if (!b) this.hint = this.near(d, w.tuning.breach.range) ? null : 'Look at the door to choose a way in';
      else if (b.phase === 'stack') this.hint = null;
      else if (b.phase === 'ready') this.hint = flashes ? '{interact}: go. Hold {smoke} and let go as the door opens' : '{interact}: go';
      else this.hint = flashes ? 'Let go of {smoke} as the door opens' : null;
      return;
    }
    if (this.stage === 0) {
      this.stage = 1; this.time = 0;
      this.hint = null;
      this.aim(id === 'locker' ? 'Kill the commander' : 'Clear the room', d);
    }
    if (id === 'locker') { if (this.commander?.state === 'active') this.target = this.commander; else this.aim('Clear the room', d); }
    // The last one may have gone to ground in a corner.
    const left = this.rooms[id]!.filter((u) => u.state === 'active');
    if (left.length === 1) this.target = left[0]!;
    if (!this.roomClear(id)) return;
    this.patch();
    if (id === 'office') { this.begin('hall'); this.checkpoint('hall'); }
    else if (id === 'cage') { this.begin('tunnel'); this.checkpoint('tunnel'); }
    else {
      // The way to the dugout was held shut from this side.
      open(w, w.doors[3]!, null);
      this.begin('dugout');
      this.checkpoint('field');
    }
  }

  /* 8. Daylight. */
  private dugout(): void {
    const t = this.w.tuning.extrainnings.beacon;
    if (this.stage === 0 && this.w.player!.z < places.dugout.z + 1) { this.stage = 1; this.time = 0; this.glance = { x: places.mound.x, z: places.mound.z + 4 }; }
    if (this.stage === 1 && this.time > t.glanceSeconds) { this.glance = null; this.begin('field'); }
  }

  /* 9. The beacon. */
  private field(): void {
    const { w } = this, t = w.tuning.extrainnings.beacon, s = w.site!;
    if (this.fuse === null) {
      const clear = this.cleared(this.group), close = this.near(s, s.reach);
      if (clear) this.aim('Plant C4 on the beacon', s);
      this.hint = s.done > 0 && w.player!.work?.kind === 'c4' ? `Planting. ${Math.round(s.done * 100)}%` : close ? 'Hold {interact}: plant the C4' : null;
      if (s.done < 1) return;
      this.fuse = t.fuse;
      this.hint = null;
      // Nobody has to be told twice.
      w.orders.type = 'hold'; w.orders.at = { ...places.away }; w.orders.number++;
      this.aim('Get clear of the beacon', places.away);
      this.call('breacher', "It's live! Everybody move!");
      return;
    }
    const before = this.fuse;
    this.fuse -= STEP;
    for (const n of [3, 2, 1]) if (before > n && this.fuse <= n) w.emit({ type: 'count', left: n });
    this.hint = this.near(s, t.warnWithin) ? 'Too close. Get away from it' : null;
    if (this.fuse > 0) return;
    this.fuse = null;
    this.hint = null;
    s.blown = true;
    // What is left of it is knee high.
    const at = w.boxes.findIndex((o) => o.x === s.x && o.z === s.z);
    if (at >= 0) { const { x, z, w: wide, d } = w.boxes[at]!; w.boxes.splice(at, 1); w.explode(s.x, s.z, 'c4'); w.boxes.push({ x, z, w: wide, d, h: 0.4 }); }
    w.orders.type = 'follow'; w.orders.at = null; w.orders.number++;
    this.begin('hold');
  }

  /* 10. One minute, then home. */
  private holdOut(): void {
    const { w } = this, t = w.tuning.extrainnings.hold, h = w.tuning.mission.huey, bird = this.hueys[0]!, before = this.hold!, k = clamp(1 - before / t.seconds, 0, 1), landed = bird.phase === 'down';
    this.hold = Math.max(0, before - STEP);
    this.horde.maxShooters = Math.round(lerp(w.tuning.extrainnings.shooters, t.shootersLast, k));
    this.horde.tempo = lerp(w.tuning.extrainnings.tempo, t.tempoLast, k);
    this.nextWave -= STEP;
    if (this.nextWave <= 0) {
      this.nextWave = lerp(t.waveEvery, t.waveEveryLast, k);
      this.arrive(Math.min(Math.round(landed ? t.landedAlive : lerp(t.alive, t.aliveLast, k)) - this.foes.length, Math.round(lerp(t.group, t.groupLast, k))));
    }
    if (bird.phase === 'away' && this.hold <= h.flySeconds) { bird.come(0); this.say(PILOT, 'I have your smoke. Center field, coming in from the south.'); }
    bird.step();
    if (landed) this.load(bird);
  }

  private load(bird: Huey): void {
    const { w } = this, h = w.tuning.mission.huey, p = w.player!;
    if (this.stage === 0) {
      const behind = w.squad.find((u) => u.state === 'down' && dist(u, bird) > h.boardWithin);
      if (behind) return this.aim('Nobody stays behind. Bring your wounded to the helicopter', behind);
      if (!this.near(bird, h.squadWithin)) return this.aim('Get to the helicopter', bird.door);
      this.stage = 1; this.boarding = 0;
      w.orders.type = 'follow'; w.orders.at = null; w.muster = true;
      this.say(PILOT, 'Skids are down. Marines, get on!');
    }
    this.boarding += STEP;
    for (const u of [p, ...w.squad]) if (u.state === 'down') w.heal(u);
    const left = w.squad.filter((u) => u.state === 'active' && !u.riding), reach = h.runWithin * Math.max(1, this.boarding / h.squadPatience);
    const next = bird.ready && left.filter((u) => dist(u, bird) < reach).sort((a, b) => dist(a, bird) - dist(b, bird))[0];
    if (next) bird.board(next);
    if (!p.riding) {
      this.aim(left.length ? 'Cover your squad while they board' : 'Get aboard', bird.door);
      if (!left.length && bird.ready && this.near(bird, h.boardWithin)) bird.board(p);
      return;
    }
    if (!bird.settled) return;
    this.phase = 'won';
    bird.leave(0);
    this.lines.length = 0; this.radio = null;
    this.say(PILOT, 'And that ball is gone. Hold on.');
  }

  /** Purple smoke on the landing spot until the helicopter stands there. */
  get signals(): (Vec2 & { blown: number })[] {
    const bird = this.hueys[0]!;
    if (this.beat !== 'hold' || (bird.phase !== 'away' && bird.phase !== 'in')) return [];
    return [{ x: bird.pad.x, z: bird.pad.z, blown: bird.phase === 'in' ? clamp(1 - bird.y / this.w.tuning.mission.huey.smokeBlownBelow, 0, 1) : 0 }];
  }

  private arrive(count: number): void {
    if (count <= 0) return;
    const { w } = this, marines = w.units.filter((u) => u.kind === 'marine' && u.state === 'active');
    const at = entryFor(w.tuning.camera, w.player, places.entries, (e) => Math.min(...marines.map((m) => dist(m, e))), w.tuning.extrainnings.hold.least, (from) => w.rng.pick(from)), yaw = yawOf(places.landing.x - at.x, places.landing.z - at.z);
    this.place(Array.from({ length: count }, (_, i) => { const s = (i - (count - 1) / 2) * 1.2; return { x: at.x + Math.cos(yaw) * s, z: at.z - Math.sin(yaw) * s, yaw }; }), true);
  }
}
