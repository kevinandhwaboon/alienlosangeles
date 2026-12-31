import type { Vec2 } from '../core/math';
import type { WeaponId } from '../data';
import type { ArmorZone } from './armor';

export type Faction = 'marine' | 'alien' | 'civilian';
export type UnitKind = 'marine' | 'wader';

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

export interface Unit {
  id: number;
  kind: UnitKind;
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
  sinceDamage: number;
  frozen: boolean;
  aiming: boolean;
  sprinting: boolean;
  travel: number;
  weapon: WeaponState | null;
  frags: number;
  /** A throw under way: seconds since it began and where it is headed. */
  /** 0 to 100. Marines and aliens share the rule, but only aliens and squadmates get pinned. */
  suppression: number;
  sinceSuppressed: number;
  pinned: boolean;
  /** Where the last suppressing fire came from. A pinned unit fixes on this and loses track of the rest. */
  threat: Vec2 | null;
  /** Down behind low cover, which then blocks shots from its far side. */
  crouched: boolean;
  brain: WaderBrain | null;
  throwing: { time: number; aim: Vec2; released: boolean } | null;
}

export type WaderState = 'ready' | 'advance' | 'fire' | 'pinned' | 'cut';
export interface WaderBrain {
  state: WaderState;
  time: number;
  /** Sandbox override. The brain stays in this state until it is cleared. */
  forced: WaderState | null;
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
  stuck: number;
}

export interface Bolt { ownerId: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; travelled: number; missed: number[] }

/** One step of intent for the player, from any input device or a test. */
export interface PlayerCommand {
  moveX: number; moveZ: number;
  aim: Vec2;
  fire: boolean; focus: boolean; sprint: boolean;
  reload: boolean; frag: boolean; interact: boolean;
  /** Stay low. Firing, throwing and sprinting still mean standing. */
  crouch: boolean;
}
export const idleCommand = (): PlayerCommand => ({
  moveX: 0, moveZ: 0, aim: { x: 0, z: 0 }, fire: false, focus: false, sprint: false, reload: false, frag: false, interact: false, crouch: false,
});

export interface Frag {
  ownerId: number;
  /** Thrown from, first touch, and where it comes to rest and goes off. */
  from: Vec2; land: Vec2; to: Vec2;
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
  | { type: 'wall'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'damage'; unit: number; amount: number }
  | { type: 'explosion'; x: number; z: number }
  | { type: 'charge'; unit: number }
  | { type: 'bolt'; unit: number }
  | { type: 'boltHit'; x: number; z: number; dirX: number; dirZ: number; unit: number | null }
  | { type: 'pinned'; unit: number }
  | { type: 'pin'; unit: number }
  | { type: 'throw'; unit: number }
  | { type: 'bounce'; x: number; y: number; z: number; force: number }
  | { type: 'reload'; unit: number }
  | { type: 'empty'; unit: number }
  | { type: 'resupply'; unit: number }
  | { type: 'down'; unit: number }
  | { type: 'death'; unit: number };
