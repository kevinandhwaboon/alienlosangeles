import type { Vec2 } from '../core/math';
import type { Box } from '../sim/collision';

export type PropKind = 'building' | 'wall' | 'roof' | 'car' | 'barrier' | 'crate' | 'dumpster' | 'palm' | 'pole';

export interface Prop extends Box {
  kind: PropKind;
  color?: number;
  /** Which side of a building faces the street. */
  front?: 'e' | 'w';
}

export interface Level {
  name: string;
  /** Playable half-extent in metres. */
  half: number;
  playerSpawn: Vec2 & { yaw: number };
  /** Where a survival run begins, and where its waves walk in. */
  survivalSpawn: Vec2 & { yaw: number };
  entries: Vec2[];
  caches: Vec2[];
  props: Prop[];
  /** Ground paint: asphalt is the base, slabs sit on top. */
  slabs: { x: number; z: number; w: number; d: number; kind: 'walk' | 'floor' | 'alley' | 'lot' }[];
  streetLines: { x: number; z0: number; z1: number }[];
}
