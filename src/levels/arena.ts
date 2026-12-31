import type { ArenaLevel } from './types';

/**
 * The sandbox street, 40 x 40 m. North is -z, at the top of the screen.
 * West: a row of shops with an alley behind it, for flanking. East: a corner store you can walk
 * through and an empty lot with no cover.
 */
export const arena: ArenaLevel = {
  name: 'Test street',
  half: { x: 20, z: 20 },
  rangeMarks: true,
  playerSpawn: { x: 0, z: 12, yaw: Math.PI },
  survivalSpawn: { x: 1.6, z: 7.8, yaw: Math.PI },
  entries: [{ x: 0, z: -18.5 }, { x: 0, z: 18.5 }, { x: -14.6, z: -17 }, { x: -14.6, z: 17 }, { x: 17, z: -14 }, { x: 17, z: 15 }],
  caches: [{ x: 5.4, z: 12.5 }],
  slabs: [
    { x: -7.4, z: 0, w: 2.8, d: 40, kind: 'walk' },
    { x: 7.4, z: 0, w: 2.8, d: 40, kind: 'walk' },
    { x: -14.4, z: 0, w: 11.2, d: 40, kind: 'alley' },
    { x: 14.4, z: 0, w: 11.2, d: 40, kind: 'lot' },
    { x: 14, z: -4, w: 9, d: 9, kind: 'floor' },
  ],
  paint: [3.2, 6, 8.8, 11.6, 14.4, 17.2].map((z) => ({ x: 18.2, z, w: 3.4, d: 0.1, color: 'rgba(232,224,204,.55)' })),
  streetLines: [{ x: 0, z0: -20, z1: 20 }],
  props: [
    // West shops, with the alley between them and the far row.
    { kind: 'building', x: -11.4, z: 3.2, w: 5, d: 7.6, h: 4, color: 0xb9a592, front: 'e' },
    { kind: 'building', x: -11.4, z: -4.3, w: 5, d: 7, h: 4.6, color: 0xa9b5a6, front: 'e' },
    { kind: 'building', x: -18.6, z: 0, w: 2.8, d: 22, h: 5, color: 0xb7a99a },
    { kind: 'dumpster', x: -16.3, z: -1.5, w: 1.3, d: 2, h: 1.3 },
    { kind: 'crate', x: -14.6, z: 5.4, w: 0.9, d: 0.9, h: 0.9 },
    // Corner store: doors on the street (west) and the lot (south).
    { kind: 'wall', x: 9.6, z: -6.9, w: 0.25, d: 3.2, h: 3, color: 0xc9b48f },
    { kind: 'wall', x: 9.6, z: -1.5, w: 0.25, d: 4, h: 3, color: 0xc9b48f },
    { kind: 'wall', x: 14, z: -8.4, w: 9, d: 0.25, h: 3, color: 0xc9b48f },
    { kind: 'wall', x: 18.4, z: -4, w: 0.25, d: 9, h: 3, color: 0xc9b48f },
    { kind: 'wall', x: 11.2, z: 0.4, w: 3.4, d: 0.25, h: 3, color: 0xc9b48f },
    { kind: 'wall', x: 16.5, z: 0.4, w: 4, d: 0.25, h: 3, color: 0xc9b48f },
    { kind: 'roof', x: 14, z: -4, w: 9.3, d: 9.3, h: 3.2, color: 0x9c9486 },
    { kind: 'crate', x: 14, z: -4.2, w: 0.8, d: 3.6, h: 1.1, color: 0x7d8a86 },
    { kind: 'crate', x: 17.4, z: -5, w: 0.8, d: 4.4, h: 1.7, color: 0x8b8171 },
    // Cover in the street.
    { kind: 'car', x: -4.2, z: 3.4, w: 1.8, d: 4.3, h: 1.4, color: 0x7a8f8b },
    { kind: 'car', x: 4.4, z: -3.2, w: 1.8, d: 4.3, h: 1.4, color: 0x7c625a },
    { kind: 'barrier', x: 1.6, z: 6.6, w: 2.2, d: 0.6, h: 0.9 },
    { kind: 'barrier', x: -1.8, z: -0.6, w: 2.2, d: 0.6, h: 0.9 },
    { kind: 'barrier', x: 2.4, z: -8.6, w: 2.2, d: 0.6, h: 0.9 },
    { kind: 'barrier', x: -3.4, z: -9.6, w: 2.2, d: 0.6, h: 0.9 },
    // Street furniture.
    { kind: 'palm', x: -6.7, z: 9.4, w: 0.4, d: 0.4, h: 5.5 },
    { kind: 'palm', x: 6.7, z: 4, w: 0.4, d: 0.4, h: 5.5 },
    { kind: 'palm', x: -6.7, z: -10.4, w: 0.4, d: 0.4, h: 5.5 },
    { kind: 'pole', x: 8.4, z: -10.5, w: 0.3, d: 0.3, h: 7 },
    { kind: 'pole', x: 8.4, z: 9.5, w: 0.3, d: 0.3, h: 7 },
  ],
};
