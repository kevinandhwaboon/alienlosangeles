import type { Prop } from './types';

/** Short names for the things every street is built from. */
export const barrier = (x: number, z: number, w = 2.2): Prop => ({ kind: 'barrier', x, z, w, d: 0.6, h: 0.9 });
export const barrierNS = (x: number, z: number, d = 2.2): Prop => ({ kind: 'barrier', x, z, w: 0.6, d, h: 0.9 });
export const car = (x: number, z: number, color: number, across = false): Prop => ({ kind: 'car', x, z, w: across ? 4.3 : 1.8, d: across ? 1.8 : 4.3, h: 1.4, color });
export const planter = (x: number, z: number, w = 1.8, d = 0.9): Prop => ({ kind: 'planter', x, z, w, d, h: 0.8 });
export const palm = (x: number, z: number): Prop => ({ kind: 'palm', x, z, w: 0.4, d: 0.4, h: 5.5 });
export const tree = (x: number, z: number): Prop => ({ kind: 'tree', x, z, w: 0.4, d: 0.4, h: 4.6 });
export const pole = (x: number, z: number): Prop => ({ kind: 'pole', x, z, w: 0.3, d: 0.3, h: 7 });
export const wall = (x: number, z: number, w: number, d: number, h = 3, color = 0xc9b48f): Prop => ({ kind: 'wall', x, z, w, d, h, color });
export const fence = (x: number, z: number, w: number, d: number): Prop => ({ kind: 'fence', x, z, w, d, h: 2.4 });
/** Sandbags, waist high. */
export const berm = (x: number, z: number, w = 2.4, d = 0.8): Prop => ({ kind: 'berm', x, z, w, d, h: 0.95 });
export const hesco = (x: number, z: number, w: number, d: number): Prop => ({ kind: 'hesco', x, z, w, d, h: 1.9 });
export const block = (x: number, z: number, w: number, d: number, h: number, color: number, art?: Prop['art'], scenery = false): Prop => ({ kind: 'building', x, z, w, d, h, color, art, scenery });
