import type { Vec2 } from '../core/math';
import type { Box } from '../sim/collision';

export type PropKind = 'building' | 'wall' | 'roof' | 'car' | 'barrier' | 'crate' | 'dumpster' | 'palm' | 'pole'
  | 'bus' | 'truck' | 'wreck' | 'rubble' | 'fence' | 'church' | 'stall' | 'shelter' | 'planter' | 'bleachers' | 'tree' | 'goal';

export interface Prop extends Box {
  kind: PropKind;
  color?: number;
  /** Which side of a building faces the street. */
  front?: 'e' | 'w' | 'n' | 's';
  /** Something painted on the south wall: one of our own murals, or a plain word over the door. */
  art?: 'sunrise' | 'garden' | `sign:${string}`;
}

/** Flat paint on the ground, on top of the slabs. */
export interface Paint {
  x: number; z: number; w: number; d: number; color: string;
  /** Letters instead of a block, `d` metres tall. Turned a quarter when `w` is less than `d`: then they are `w` tall. */
  text?: string;
}

export interface Level {
  name: string;
  /** Playable half-extents in metres. */
  half: Vec2;
  /** A road that carries on past the south edge, for looks. Nobody can walk out there. */
  roadIn?: { x: number; w: number; length: number };
  playerSpawn: Vec2 & { yaw: number };
  /** Ground that has to stay free of paths, such as a landing pad. */
  keepClear?: Box[];
  /** Distance marks across the street, for the sandbox. */
  rangeMarks?: boolean;
  caches: Vec2[];
  props: Prop[];
  /** Ground paint: asphalt is the base, slabs sit on top. */
  slabs: { x: number; z: number; w: number; d: number; kind: 'walk' | 'floor' | 'alley' | 'lot' | 'road' | 'grass' | 'dirt'; /** Width of each mown band. */ bands?: number }[];
  paint?: Paint[];
  /** Dashed centre lines. */
  streetLines: { x: number; z0: number; z1: number }[];
}

/** The sandbox street doubles as the survival arena. */
export interface ArenaLevel extends Level {
  /** Where a survival run begins, and where its waves walk in. */
  survivalSpawn: Vec2 & { yaw: number };
  entries: Vec2[];
}
