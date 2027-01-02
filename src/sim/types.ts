import type { Box } from './collision';
import type { Vec2 } from '../core/math';
import type { WeaponId } from '../data';
import type { ArmorZone } from './armor';

export type Faction = 'marine' | 'alien' | 'civilian';
/** A target is a board on a training range. It counts as an enemy, so everything that aims at one aims at the other. */
export type UnitKind = 'marine' | 'wader' | 'civilian' | 'target';

export type Role = 'leader' | 'corpsman' | 'gunner' | 'rifleman' | 'breacher';
export type MateRole = Exclude<Role, 'leader'>;

export interface WeaponState {
  id: WeaponId;
  ammo: number;
  reserve: number;
  /** Seconds until the next round can leave. */
  cooldown: number;
  /** Seconds of reload left, 0 when not reloading. */
  reload: number;
  bloomDeg: number;
  shots: number;
  sinceShot: number;
}

export type ThrowKind = 'frag' | 'smoke' | 'flash';

/** A throw under way: out of the pouch, pin, coil, then the arm comes over once the button is let go. */
export interface Throwing {
  kind: ThrowKind;
  /** Seconds of preparation so far. It waits, fully coiled, until the thrower lets go. */
  time: number;
  /** Seconds into the swing, or -1 before it starts. */
  swing: number;
  /** How long the button has been held. Longer throws further. */
  held: number;
  letGo: boolean;
  released: boolean;
  /** Direction, settled when the arm comes over. */
  yaw: number;
  /** A set distance, for squadmates who pick a spot. */
  reach: number | null;
}

/** A specialist's job for the player: get to where it can be done, line up, do it. */
export interface Task {
  at: Vec2;
  /** Where they stand to do it, once worked out. */
  spot: Vec2 | null;
  path: Vec2[];
  time: number;
  /** Seconds lined up so far, then seconds left of a job that lasts. */
  lined: number;
  left: number;
}
export interface Skill { uses: number; wait: number; task: Task | null }

/** A smoke screen. Aliens cannot see or aim through it. */
export interface Cloud { x: number; z: number; floor: number; age: number }

/** One item on its way from an ammo crate to a pouch. */
export interface Stocking {
  item: 'magazine' | 'frag' | 'smoke' | 'flash' | 'charge';
  time: number; seconds: number;
  /** How many items came before it, so each goes into the next pouch along. */
  count: number;
}

/** Back against a wall or an object, sliding along it. */
export interface Hug {
  box: Box;
  /** Out of the wall, toward the unit. */
  nx: number; nz: number;
  /** Low enough to shoot over. */
  low: boolean;
  /** Stepped out past a corner to shoot, toward -1 or 1 along the wall. */
  lean: number;
  /** Seconds spent pulling away, pushing past the end, and left facing the fight. */
  out: number; past: number; engaged: number;
  /** Seconds leant out so far, and whether the left stick has been let go in that time. */
  leaned: number; still: boolean;
}

/** Something done with both hands that is worth watching: `k` runs from 0 to 1. */
export interface Work { kind: 'plant' | 'trigger' | 'kick' | 'hammer' | 'c4'; k: number }

/** The ways through a shut door. */
export type Entry = 'charge' | 'kick' | 'hammer';

/** A door in a wall. Shut, it is a wall like any other. */
export interface Door extends Vec2 {
  id: number;
  box: Box;
  /** Straight through it, from the side the squad comes from. */
  nx: number; nz: number;
  /** What lies behind it. */
  zone: string | null;
  /** Nobody gets through this one until the story says so. */
  sealed: boolean;
  open: boolean;
  by: Entry | null;
  /** How much of a charge is on it, 0 to 1. */
  charge: number;
  /** Blows it has taken, seconds since the last one, and seconds since it gave way. */
  blows: number; rocked: number; since: number;
}

/** The squad at a door: stacking up, ready, counting down, then through it. */
export interface Breach {
  door: Door;
  way: Entry;
  phase: 'stack' | 'ready' | 'count' | 'open' | 'enter';
  /** Seconds in this phase, and since it began. */
  time: number; total: number;
  /** Who opens it. */
  by: number;
  /** Blows it will take. Nobody knows in advance how many kicks that is. */
  needs: number;
  /** A flashbang has gone off since it opened. */
  flashed: boolean;
  /** Where everyone else waits, and later where they go in. */
  posts: Map<number, Vec2>;
}

/** Something to fix explosives to. */
export interface Site extends Vec2 { done: number; seconds: number; reach: number; stand: number; /** Blown to pieces. */ blown: boolean }

export interface Unit {
  id: number;
  kind: UnitKind;
  /** Which Marine this is. Null for aliens. */
  role: Role | null;
  faction: Faction;
  x: number; z: number; yaw: number;
  /** Position and facing one step ago, for interpolation. */
  px: number; pz: number; pyaw: number;
  vx: number; vz: number;
  radius: number;
  health: number; maxHealth: number;
  state: 'active' | 'down' | 'dead';
  /** Seconds spent in the current state. */
  stateTime: number;
  /** Seconds left of getting back up after a revive. Nothing else can be done meanwhile. */
  rising: number;
  sinceDamage: number;
  frozen: boolean;
  aiming: boolean;
  /** Looking down the sights, for a tighter shot. */
  sighted: boolean;
  /** Crouched by choice, which tightens the cone a little. */
  steady: boolean;
  sprinting: boolean;
  /** No room to level the weapon, so it points up or down. It cannot fire like that. */
  tucked: 'up' | 'down' | null;
  hug: Hug | null;
  travel: number;
  weapon: WeaponState | null;
  /** Grenades carried, by kind. */
  pouch: Record<ThrowKind, number>;
  /** Seconds left blinded by a flashbang. */
  stun: number;
  /** 0 to 100. Marines and aliens share the rule, but only aliens and squadmates get pinned. */
  suppression: number;
  sinceSuppressed: number;
  pinned: boolean;
  /** Where the last suppressing fire came from. A pinned unit fixes on this and loses track of the rest. */
  threat: Vec2 | null;
  /** Down behind low cover, which then blocks shots from its far side. */
  crouched: boolean;
  brain: WaderBrain | null;
  mate: MateBrain | null;
  /** Seconds left before a Marine who is down is gone for good. Stops while someone works on them. */
  bleed: number;
  /** How far along the revive is, 0 to 1, and who is doing it this step. */
  revive: number;
  tendedBy: number | null;
  /** Taking supplies from a crate, one item at a time. */
  stocking: Stocking | null;
  /** The casualty this unit is working on this step. */
  tending: number | null;
  throwing: Throwing | null;
  /** What this specialist can do on request. Null for everyone else. */
  skill: Skill | null;
  /** The casualty being pulled along, and the main weapon slung meanwhile. */
  dragging: number | null;
  slung: WeaponState | null;
  /** In or on a vehicle, which moves them. Height of their boots now and one step ago, and how far down they sit, 0 to 1. */
  riding: { y: number; py: number; sit: number; /** At the controls of a train, hands on the panel. */ work?: boolean; /** Radians it swings out by from straight up, and how far its hands are above its head. */ tilt?: number; grip?: number } | null;
  /** One of another fire team. They fight on the same side, but take no orders from the player. */
  ally: boolean;
  /** Working a mortar. Whoever runs the weapon moves this one, not the usual mind. */
  serving: boolean;
  /** Which of the civilian outfits to wear. Null picks the next one. */
  outfit: number | null;
  /** Keeps their head down so well that the aliens never pick them out and nothing hurts them. */
  spared: boolean;
  /** Busy with both hands this step. */
  work: Work | null;
  /** Tougher, faster on the trigger and harder to stun than the rest. */
  boss: boolean;
  /** A board painted as somebody who must not be shot. */
  friendly: boolean;
  /** Being waved out of the way of a vehicle: they stop walking back into its path. */
  waved: boolean;
}

export type WaderState = 'ready' | 'advance' | 'fire' | 'pinned' | 'cut';
export interface WaderBrain {
  state: WaderState;
  time: number;
  /** Sandbox override. The brain stays in this state until it is cleared. */
  forced: WaderState | null;
  /** Has not noticed anyone yet. It stays put until it does. */
  asleep: boolean;
  /** Who it fights beside, and in which half. One half fires while the other moves. */
  team: number | null;
  element: 0 | 1;
  target: number | null;
  /** Where a marine was last seen. */
  known: Vec2 | null;
  sinceSeen: number;
  sees: boolean;
  path: Vec2[];
  goal: Vec2 | null;
  /** The cover spot it has claimed. */
  cover: Vec2 | null;
  hold: number;
  /** Seconds into the current shot cycle. */
  cycle: number;
  boltsLeft: number;
  bursts: number;
  /** Bursts in a row wasted on a marine who was safe behind cover. */
  blocked: number;
  stuck: number;
}

/** What a squadmate is up to. */
export interface MateBrain {
  path: Vec2[];
  goal: Vec2 | null;
  /** The cover spot it has claimed. */
  cover: Vec2 | null;
  target: number | null;
  /** The casualty this one has been sent to. */
  patient: number | null;
  /** The dug-in alien it is walking round to get behind, and how long that one has been dug in. */
  flanking: number | null;
  dugIn: number;
  /** Seconds until the next flashbang. */
  flashWait: number;
  /** Rounds left in the burst, then seconds until the next one. */
  burst: number; pause: number;
  think: number;
  seen: number;
  stuck: number;
  /** The order it last acted on, so a new one is noticed at once. */
  order: number;
  arrived: boolean;
  /** How long it has been in place with aliens about and none in view. */
  blind: number;
  /** The ammo crate this one is on the way to, or filling up at. */
  crate: Vec2 | null;
  /** Seconds until it looks for a crate again, after finding none it could use. */
  crateWait: number;
}

export type OrderRequest = { type: 'follow' } | { type: 'hold'; at: Vec2 } | { type: 'focus'; at: Vec2 } | { type: 'revive'; at: Vec2 } | { type: 'supply'; at: Vec2 };
export interface SquadOrders {
  type: 'follow' | 'hold';
  at: Vec2 | null;
  focus: { target: number; left: number } | null;
  /** Who has been sent to whom. Nobody goes unless told to. */
  revive: { helper: number; patient: number } | null;
  /** Counts up with every order. */
  number: number;
}

export interface Bolt { ownerId: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; travelled: number; missed: number[] }

/** One step of intent for the player, from any input device or a test. */
export interface PlayerCommand {
  moveX: number; moveZ: number;
  aim: Vec2;
  fire: boolean; focus: boolean; sprint: boolean;
  reload: boolean; interact: boolean;
  /** The grenade button being held, if any. Letting go throws it. */
  hold: ThrowKind | null;
  /** Put a readied grenade back in the pouch. */
  putAway: boolean;
  /** Stay low. Firing, throwing and sprinting still mean standing. */
  crouch: boolean;
  /** The player is deliberately aiming: the right stick is pushed, or focus aim is held. */
  point: boolean;
  /** Interact is held: work on a casualty within reach. */
  tend: boolean;
  order: OrderRequest | null;
  /** A specialist asked to do their job at a spot. */
  ability: { role: MateRole; at: Vec2 } | null;
  /** Get through this door, this way. */
  breach: { door: number; way: Entry } | null;
}
export const idleCommand = (): PlayerCommand => ({
  moveX: 0, moveZ: 0, aim: { x: 0, z: 0 }, fire: false, focus: false, sprint: false, reload: false, hold: null, putAway: false, interact: false, crouch: false, point: false, tend: false, order: null, ability: null, breach: null,
});

/** What goes off. A launched grenade is an ordinary frag that got there faster. */
export type Blast = 'frag' | 'rocket' | 'shell' | 'lance' | 'c4';

export interface Frag {
  kind: ThrowKind;
  /** Seconds between landing and going off. */
  fuse: number;
  blast: Blast;
  /** How high the arc goes, when it is not the height of a throw. */
  arc?: number;
  /** A rocket flies flat instead of in an arc. */
  flat: boolean;
  ownerId: number;
  /** Thrown from, first touch, and where it comes to rest and goes off. */
  from: Vec2 & { y?: number }; land: Vec2; to: Vec2;
  /** Height of whatever it lands on: the street, or the top of low cover. */
  floor: number;
  x: number; y: number; z: number;
  px: number; py: number; pz: number;
  age: number; flight: number;
}

export type SimEvent =
  | { type: 'shot'; unit: number; weapon: WeaponId }
  | { type: 'tracer'; unit: number; yaw: number; distance: number }
  | { type: 'hit'; unit: number; zone: ArmorZone; damage: number; x: number; z: number; dirX: number; dirZ: number }
  /** The player's own shot or blast hurt an enemy, at this spot. */
  | { type: 'mark'; unit: number; zone: ArmorZone; kill: boolean; x: number; z: number }
  /** A board on the range swings up, or takes a hit and goes down. */
  | { type: 'popup'; x: number; z: number }
  | { type: 'plate'; x: number; z: number; friendly: boolean }
  | { type: 'wall'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'damage'; unit: number; amount: number }
  | { type: 'explosion'; x: number; z: number; blast: Blast }
  | { type: 'launch'; unit: number }
  /** A kick or a hammer meets a door. `gave` is whether that opened it. */
  | { type: 'doorHit'; door: number; way: Entry; x: number; z: number; nx: number; nz: number; gave: boolean }
  | { type: 'doorBlast'; door: number; x: number; z: number; nx: number; nz: number }
  /** One beat of the count before a door goes. */
  | { type: 'count'; left: number }
  /** A mortar threw a shell from here. */
  | { type: 'lob'; x: number; z: number }
  /** The heavy vehicle begins to glow, then lets go along a line. */
  | { type: 'lanceCharge'; seconds: number }
  | { type: 'lance'; x: number; y: number; z: number; toX: number; toZ: number }
  /** An alien breaks the surface. */
  | { type: 'splash'; x: number; z: number }
  /** Aliens throw themselves at the back of the train, and then they are in. */
  | { type: 'slam' | 'breach'; x: number; y: number; z: number }
  | { type: 'charge'; unit: number }
  | { type: 'bolt'; unit: number }
  | { type: 'boltHit'; x: number; z: number; dirX: number; dirZ: number; unit: number | null }
  | { type: 'pinned'; unit: number }
  | { type: 'pin'; unit: number }
  | { type: 'throw'; unit: number }
  | { type: 'smoke'; x: number; z: number }
  | { type: 'flash'; x: number; z: number }
  | { type: 'bounce'; x: number; y: number; z: number; force: number }
  | { type: 'reload'; unit: number }
  | { type: 'empty'; unit: number }
  | { type: 'resupply'; unit: number }
  /** One magazine or grenade went into its pouch. */
  | { type: 'stow'; unit: number }
  | { type: 'down'; unit: number }
  | { type: 'revived'; unit: number }
  | { type: 'lost'; unit: number }
  | { type: 'bark'; unit: number; text: string }
  | { type: 'wave'; wave: number }
  | { type: 'waveClear'; wave: number }
  | { type: 'over' }
  | { type: 'say'; who: string; text: string }
  | { type: 'objective' }
  | { type: 'checkpoint' }
  | { type: 'death'; unit: number };
