import type { Vec2 } from '../core/math';
import type { Box } from '../sim/collision';

/** A spot and which way to face there. */
export type Post = Vec2 & { yaw: number };

export type PropKind = 'building' | 'wall' | 'roof' | 'car' | 'barrier' | 'crate' | 'dumpster' | 'palm' | 'pole'
  | 'bus' | 'truck' | 'wreck' | 'rubble' | 'fence' | 'church' | 'stall' | 'shelter' | 'planter' | 'bleachers' | 'tree' | 'goal'
  // The beach and the pier.
  | 'deck' | 'piling' | 'tower' | 'pod' | 'gym' | 'net' | 'berm' | 'bluff' | 'wheel' | 'coaster' | 'hippodrome' | 'arch' | 'solid'
  // The E Line.
  | 'canopy' | 'bench' | 'ticket' | 'elevator' | 'stairwell' | 'name'
  // The base.
  | 'hesco' | 'tent' | 'lights'
  // The campus across the tracks from it.
  | 'hall' | 'belltower' | 'gateway' | 'fountain' | 'lamp' | 'oak' | 'hedge' | 'bicycles'
  // The coast past the pier.
  | 'coast'
  // The ballpark. A mass is solid wall between rooms, and a block is solid ground that something else draws.
  | 'mass' | 'block' | 'facade' | 'turnstile' | 'kiosk' | 'case' | 'lockers' | 'pillar' | 'stands' | 'board' | 'pavilion' | 'outwall' | 'poster' | 'banner' | 'beacon' | 'desk' | 'settle' | 'railing' | 'table' | 'pitcher'
  | 'dugout' | 'seating' | 'netting' | 'shower' | 'tilewall'
  // The training range.
  | 'hill' | 'scrub' | 'conex' | 'tires' | 'gantry' | 'signpost' | 'tank' | 'plywood';

export interface Prop extends Box {
  kind: PropKind;
  color?: number;
  /** Which side of a building faces the street. */
  front?: 'e' | 'w' | 'n' | 's';
  /** Something painted on the south wall: one of our own murals, or a plain word over the door. */
  art?: 'sunrise' | 'garden' | `sign:${string}`;
  /** Words on a station sign. */
  text?: string;
  /** Height it stands at, for things on the pier. */
  y?: number;
  /** Radians it is turned by, for things past the edge of play that do not lie square. */
  turn?: number;
  /** Only to be looked at: out of reach, so nothing collides with it. */
  scenery?: boolean;
}

/** A doorway in a wall, with its door shut. `into` is the way the squad goes through it. */
export interface DoorPlan extends Vec2 { w: number; into: 'n' | 's' | 'e' | 'w'; zone?: string; sealed?: boolean }

/** A board on a range that swings up when it is wanted. One hit puts it down. */
export interface BoardPlan extends Post {
  /** Which boards come up together. */
  set: string;
  /** Painted as somebody who must not be shot. */
  friendly?: boolean;
  /** The far end of a rail it slides along. */
  to?: Vec2;
}

/** A room or a hall nobody can see into yet. `from` are the open ways in: looking through one shows it. */
export interface Zone { id: string; x: number; z: number; w: number; d: number; from: Vec2[] }

/** Flat paint on the ground, on top of the slabs. */
export interface Paint {
  x: number; z: number; w: number; d: number; color: string;
  /** Letters instead of a block, `d` metres tall. Turned a quarter when `w` is less than `d`: then they are `w` tall. */
  text?: string;
  /** Radians to turn a block by, and whether it is an oval instead. */
  turn?: number; round?: boolean;
  /** Nothing of it shows south of this line. */
  to?: number;
}

export interface Level {
  name: string;
  /** Playable half-extents in metres. */
  half: Vec2;
  /** A road that carries on past the south edge, for looks. Nobody can walk out there. */
  roadIn?: { x: number; w: number; length: number };
  playerSpawn: Vec2 & { yaw: number };
  /** Boards on a range. */
  boards?: BoardPlan[];
  /** Wire or a roof too low to stand under. Level with nothing else: only crouched Marines get through. */
  overheads?: Box[];
  /** Colour of the ground past the painted part, when it is not a street. */
  beyond?: number;
  /** Ground that has to stay free of paths, such as a landing pad. */
  keepClear?: Box[];
  /** Distance marks across the street, for the sandbox. */
  rangeMarks?: boolean;
  caches: Vec2[];
  props: Prop[];
  doors?: DoorPlan[];
  zones?: Zone[];
  /** Ground paint: asphalt is the base, slabs sit on top. */
  slabs: { x: number; z: number; w: number; d: number; kind: 'walk' | 'floor' | 'alley' | 'lot' | 'road' | 'grass' | 'dirt' | 'sand' | 'wet' | 'path' | 'deck' | 'carpet'; /** Width of each mown band. */ bands?: number }[];
  paint?: Paint[];
  /** How far the painted ground reaches, where that is further than anyone can walk. */
  apron?: { x0: number; x1: number; z0: number; z1: number };
  /** Open water west of this line. */
  sea?: { x: number };
  /** Track beds, sunk below the platforms so that train floors are level with them. The train runs on z. */
  tracks?: { z: number; d: number; x0: number; x1: number }[];
  /** For a station on a viaduct: how wide the deck is, and how far down the street lies. */
  viaduct?: { z0: number; z1: number; drop: number };
  /** Leaves out the rail round the edge and the rooftops beyond it. */
  open?: boolean;
  /** Cars that turn up later, out of sight. */
  late?: Prop[];
  /** Dashed centre lines. */
  streetLines: { x: number; z0: number; z1: number }[];
}

/** The sandbox street doubles as the survival arena. */
export interface ArenaLevel extends Level {
  /** Where a survival run begins, and where its waves walk in. */
  survivalSpawn: Vec2 & { yaw: number };
  entries: Vec2[];
}
