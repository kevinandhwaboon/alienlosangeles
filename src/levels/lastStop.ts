import type { Vec2 } from '../core/math';
import type { Level, Paint, Prop } from './types';

/**
 * Mission 1, Last Stop. A made-up neighborhood, 64 x 240 m, played from south (+z, bottom) to north.
 * A main street with low storefronts, an alley behind the west row for flanking, a church with a walled
 * yard, a stranded bus, a market lot, and a school football field where the helicopters land.
 */

const TONES = [0xb9a592, 0xa9b5a6, 0xc2ad92, 0xb7a99a, 0xbfa08a, 0xaab0b0, 0xc9b48f];
const north = Math.PI;

/** A row of storefronts between two z values, south to north, with the gaps left out. */
const row = (side: 'w' | 'e', spans: [from: number, to: number, art?: Prop['art']][]): Prop[] => spans.map(([a, b, art], i) => ({
  kind: 'building', x: side === 'w' ? -14 : 14, z: (a + b) / 2, w: 10.4, d: a - b, h: 3.8 + ((i * 7 + (side === 'w' ? 0 : 3)) % 5) * 0.35, color: TONES[(i * 3 + (side === 'w' ? 0 : 2)) % TONES.length]!, front: side === 'w' ? 'e' : 'w', art,
}));
/** The far rows, which only close off the map. */
const back = (x: number, w: number, spans: [number, number][]): Prop[] => spans.map(([a, b], i) => ({ kind: 'building', x, z: (a + b) / 2, w, d: a - b, h: 4.4 + (i % 3) * 0.5, color: TONES[(i * 2 + 4) % TONES.length]! }));
const barrier = (x: number, z: number, w = 2.2): Prop => ({ kind: 'barrier', x, z, w, d: 0.6, h: 0.9 });
const barrierNS = (x: number, z: number, d = 2.2): Prop => ({ kind: 'barrier', x, z, w: 0.6, d, h: 0.9 });
const car = (x: number, z: number, color: number, across = false): Prop => ({ kind: 'car', x, z, w: across ? 4.3 : 1.8, d: across ? 1.8 : 4.3, h: 1.4, color });
const planter = (x: number, z: number, w = 1.8, d = 0.9): Prop => ({ kind: 'planter', x, z, w, d, h: 0.8 });
const palm = (x: number, z: number): Prop => ({ kind: 'palm', x, z, w: 0.4, d: 0.4, h: 5.5 });
const tree = (x: number, z: number): Prop => ({ kind: 'tree', x, z, w: 0.4, d: 0.4, h: 4.6 });
const pole = (x: number, z: number): Prop => ({ kind: 'pole', x, z, w: 0.3, d: 0.3, h: 7 });
const wall = (x: number, z: number, w: number, d: number, h = 3, color = 0xc9b48f): Prop => ({ kind: 'wall', x, z, w, d, h, color });
const fence = (x: number, z: number, w: number, d: number): Prop => ({ kind: 'fence', x, z, w, d, h: 2.4 });
/** Bars of a crossing for people walking north or south over a side street. */
const crossing = (z: number): Paint[] => Array.from({ length: 9 }, (_, i) => ({ x: -5.2 + i * 1.3, z, w: 0.6, d: 2.4, color: 'rgba(232,224,204,.6)' }));

/** The football field, long side across the map. Everything on it is to one scale: 56 m end to end instead of 110. */
const FIELD = { x: 0, z: -102, goal: 23, end: 28, half: 12.5 };
const gridiron = (): Paint[] => {
  const { x, z, goal, end, half } = FIELD, yard = (goal * 2) / 100, out: Paint[] = [], chalk = (px: number, pz: number, w: number, d: number, a = 0.78): void => { out.push({ x: x + px, z: z + pz, w, d, color: `rgba(240,236,222,${a})` }); };
  for (const s of [-1, 1]) {
    out.push({ x: x + (s * (goal + end)) / 2, z, w: end - goal, d: half * 2, color: 'rgba(58,92,98,.62)' });
    out.push({ x: x + (s * (goal + end)) / 2, z, w: 3, d: half * 2, color: 'rgba(240,236,222,.72)', text: 'HERONS' });
    chalk(0, s * half, end * 2, 0.22); chalk(s * end, 0, 0.22, half * 2); chalk(s * goal, 0, 0.24, half * 2, 0.9);
  }
  for (let n = 5; n < 100; n += 5) chalk(n * yard - goal, 0, 0.11, half * 2, n % 10 ? 0.5 : 0.78);
  for (let n = 1; n < 100; n++) if (n % 5) for (const row of [-half + 0.45, -2.6, 2.6, half - 0.45]) chalk(n * yard - goal, row, 0.06, 0.42, 0.55);
  for (let n = 10; n < 100; n += 10) for (const s of [-1, 1]) out.push({ x: x + n * yard - goal, z: z + s * (half - 3.3), w: 3.4, d: 1.9, color: 'rgba(240,236,222,.78)', text: String(Math.min(n, 100 - n)).split('').join(' ') });
  return out;
};

const props: Prop[] = [
  /* ---------- 1. the quiet street, z 118 to 57 ---------- */
  { kind: 'truck', x: 2.8, z: 116.4, w: 2.4, d: 5.6, h: 2.5, color: 0x9a8c6c },
  // The road in is open. What stands south of the map is only ever driven past.
  barrier(-5, 118.4, 2.2), barrier(6.4, 118.6, 2.6),
  ...row('w', [[158, 146], [144.5, 133, 'garden'], [133, 121]]), ...row('e', [[158, 148], [148, 136, 'sign:TIRES'], [134.5, 121]]),
  car(4.8, 139, 0x7c625a), car(-4.9, 127.5, 0x8d8a7c), palm(-6.9, 141), palm(6.9, 130), pole(8.3, 130),
  ...row('w', [[120, 106], [104.5, 92, 'sign:LAUNDRY'], [92, 80], [76.6, 57]]),
  ...row('e', [[120, 108.5], [107, 95, 'sign:BAKERY'], [95, 82], [80.5, 68.5, 'sunrise']]),
  ...back(26, 12, [[120, 100], [100, 84], [84, 68.5]]), ...back(-28.4, 7.2, [[120, 100], [100, 82], [82, 57]]),
  car(-4.8, 103, 0x7a8f8b), car(4.8, 97.5, 0x8d8a7c), barrier(-1.6, 93.2), planter(-7.6, 90.5), car(-4.9, 85, 0x6f7a62),
  { kind: 'wreck', x: 2.4, z: 86.5, w: 1.8, d: 4.3, h: 0.95 },
  { kind: 'dumpster', x: -20.2, z: 70, w: 1.3, d: 2, h: 1.3 }, { kind: 'crate', x: -23.6, z: 63, w: 0.9, d: 0.9, h: 0.9 },
  wall(-21.8, 81.6, 5.8, 0.3, 2.6, 0xa79c8c),

  /* ---------- 2. the corner store, z 68 to 44 ---------- */
  wall(9.1, 67, 0.25, 2.8), wall(9.1, 60.4, 0.25, 4.6), wall(18.9, 63.2, 0.25, 10.2), wall(14, 68.3, 10, 0.25), wall(11, 58.1, 4, 0.25), wall(17, 58.1, 4, 0.25),
  { kind: 'roof', x: 14, z: 63.2, w: 10.3, d: 10.5, h: 3.2, color: 0x9c9486, art: 'sign:MARKET' },
  { kind: 'crate', x: 14, z: 63.6, w: 0.8, d: 4, h: 1.1, color: 0x7d8a86 }, { kind: 'crate', x: 17.8, z: 62.6, w: 0.8, d: 5, h: 1.7, color: 0x8b8171 },
  ...back(26, 13, [[68.5, 57]]),
  barrier(-2.8, 72.5), barrier(2.6, 66.5), car(-4.6, 66, 0x7c625a), planter(4.4, 74.5),
  barrier(-2.6, 54), barrier(2.8, 52.2), car(6.6, 48.4, 0x94866c, true), barrier(-0.4, 47.4),
  car(-11.4, 47.6, 0x7a8f8b, true), planter(-15.5, 54.8), { kind: 'crate', x: 12.5, z: 54.4, w: 1.2, d: 0.9, h: 0.9 },
  { kind: 'rubble', x: -31, z: 50.8, w: 2.6, d: 12.4, h: 2.2 }, { kind: 'rubble', x: 31, z: 50.8, w: 2.6, d: 12.4, h: 2.2 },

  /* ---------- 3. past the church, z 44.5 to 1 ---------- */
  ...row('w', [[44.5, 27, 'garden'], [23.6, 12], [12, 1]]), ...back(-28.4, 7.2, [[44.5, 24], [24, 1]]),
  { kind: 'church', x: 20, z: 39, w: 13, d: 11, h: 6, color: 0xd2c6ae },
  // The yard: a low wall to the street, gates to the south-west and north.
  { kind: 'planter', x: 9.2, z: 30.6, w: 0.5, d: 5, h: 0.9 }, { kind: 'planter', x: 9.2, z: 21.6, w: 0.5, d: 7, h: 0.9 },
  wall(21, 17.8, 22, 0.35, 2.2, 0xd2c6ae), wall(31.6, 25.6, 0.35, 15.6, 2.4, 0xd2c6ae),
  wall(11, 44.2, 5, 0.35, 2.2, 0xd2c6ae), wall(29.2, 44.2, 5.4, 0.35, 2.2, 0xd2c6ae),
  tree(15, 23), tree(24, 28), planter(18.5, 29.5, 3, 0.9), planter(14.5, 26, 0.9, 2.6), planter(21, 22.5, 2.6, 0.9),
  ...row('e', [[17.6, 1, 'sign:HARDWARE']]), ...back(26, 13, [[17.6, 1]]),
  car(4.7, 40.5, 0x8d8a7c), barrier(-3.4, 39), car(-4.7, 31.2, 0x94866c), barrier(1.8, 33.4), planter(-7.4, 35.5), barrier(3.6, 24.4),
  barrier(-2.4, 20.2), car(4.7, 16.4, 0x6f7a62), barrier(1, 12.6), { kind: 'dumpster', x: -20.4, z: 33, w: 1.3, d: 2, h: 1.3 },
  { kind: 'crate', x: -22.8, z: 15, w: 1.4, d: 0.9, h: 0.9 },

  /* ---------- 4. the bus, z 1 to -16.5 ---------- */
  { kind: 'bus', x: 0.6, z: -8, w: 11.6, d: 2.6, h: 3.1 },
  { kind: 'shelter', x: 11.5, z: -2.2, w: 3.8, d: 1.5, h: 2.5 },
  car(-4.8, 4.8, 0x7c625a), barrier(1.4, 6.6), barrier(5.4, 3.4), planter(-7.6, 1.6),
  barrier(-1.8, -3), barrier(4.2, -3.6), car(-11.4, -5.4, 0x8d8a7c, true), planter(-15.6, -11.4), car(13, -8.6, 0x7a8f8b, true), planter(18, -5),
  barrier(-9.6, -10.6), { kind: 'rubble', x: -31, z: -7.8, w: 2.6, d: 17.4, h: 2.2 }, { kind: 'rubble', x: 31, z: -7.8, w: 2.6, d: 17.4, h: 2.2 },

  /* ---------- 5. three blocks on foot, z -16.5 to -75 ---------- */
  ...row('w', [[-16.5, -25.4, 'sunrise'], [-28.8, -34, 'sign:SHOES']]), ...row('e', [[-16.5, -27], [-27, -39.5, 'sign:RADIO'], [-41, -51]]), ...back(26, 13, [[-16.5, -34], [-34, -51]]),
  ...back(-28.4, 7.2, [[-16.5, -32]]),
  // The street is shut: a lorry on its side and what it brought down.
  { kind: 'rubble', x: 0, z: -35.6, w: 17.6, d: 3.6, h: 2.4 }, { kind: 'truck', x: -2.4, z: -32.4, w: 2.4, d: 5.6, h: 2.5, color: 0xa39b8a },
  car(4.6, -21, 0x94866c), barrier(-2.6, -20), barrier(1.6, -26.6), planter(-7.5, -22.5),
  { kind: 'dumpster', x: -23.8, z: -24, w: 1.3, d: 2, h: 1.3 }, { kind: 'crate', x: -20, z: -19.5, w: 0.9, d: 1.6, h: 0.9 }, { kind: 'crate', x: -23.6, z: -33.6, w: 1.4, d: 0.9, h: 0.9 },
  // The market lot. Its east side opens on the street again.
  { kind: 'stall', x: -16.5, z: -40, w: 3, d: 1.1, h: 2.5, color: 0x7a4a42 }, { kind: 'stall', x: -22.5, z: -42.6, w: 3, d: 1.1, h: 2.5, color: 0x4f6f70 }, { kind: 'stall', x: -12.2, z: -45, w: 3, d: 1.1, h: 2.5, color: 0x6f7a62 },
  { kind: 'stall', x: -19, z: -47.6, w: 3, d: 1.1, h: 2.5, color: 0x7a4a42 }, wall(-20.6, -51, 22.6, 0.35, 2.4, 0xb7a99a), wall(-31.8, -41.6, 0.35, 19, 2.4, 0xb7a99a), wall(-9.1, -39, 0.35, 8, 2.4, 0xb7a99a),
  { kind: 'crate', x: -26.5, z: -38.2, w: 1.6, d: 1, h: 1 }, planter(-12, -48.4, 1.8, 0.9),
  barrier(-3, -45), car(4.7, -44, 0x7a8f8b), barrier(2.4, -49.6),
  // The last side street, z -51 to -63.
  car(-13, -54.4, 0x7c625a, true), barrier(-1.6, -56), car(13.5, -59, 0x8d8a7c, true), planter(6.8, -57), barrier(3.2, -61.8), planter(-9.4, -61),
  { kind: 'rubble', x: -31, z: -57, w: 2.6, d: 11.6, h: 2.2 }, { kind: 'rubble', x: 31, z: -57, w: 2.6, d: 11.6, h: 2.2 },
  ...row('w', [[-63, -74, 'garden']]), ...row('e', [[-63, -74, 'sign:SCHOOL']]), ...back(-25.6, 12.8, [[-63, -74]]), ...back(25.6, 12.8, [[-63, -74]]),
  { kind: 'shelter', x: 7.2, z: -65.2, w: 2.6, d: 1.4, h: 2.5 }, barrier(-3, -67), barrier(2.6, -71.6),

  /* ---------- 6. the school field, z -75 to -120 ---------- */
  fence(-19, -75, 26, 0.12), fence(19, -75, 26, 0.12), fence(-31.4, -80.4, 0.12, 10.8), fence(-31.4, -107.4, 0.12, 24.8), fence(31.4, -80.4, 0.12, 10.8), fence(31.4, -107.4, 0.12, 24.8),
  fence(-22, -119.4, 18, 0.12), fence(0, -119.4, 14, 0.12), fence(22, -119.4, 18, 0.12),
  // The equipment shed where everyone waits. Open to the south.
  wall(-9.5, -84.2, 9, 0.3, 2.6, 0xaab0b0), wall(-13.9, -81.6, 0.3, 5, 2.6, 0xaab0b0), wall(-5.1, -81.6, 0.3, 5, 2.6, 0xaab0b0), { kind: 'roof', x: -9.5, z: -82, w: 9.4, d: 4.9, h: 2.8, color: 0x8f9a94 },
  barrier(-1.4, -86.6, 2.6), barrier(3.4, -84.4, 2.6), barrier(9.8, -85.6, 2.6), barrierNS(-16.8, -87), barrier(-8.4, -88, 2.6), barrierNS(14.6, -83.4),
  { kind: 'bleachers', x: 24.4, z: -84.8, w: 9, d: 3, h: 1.3, front: 'n' }, { kind: 'bleachers', x: -24.4, z: -84.8, w: 9, d: 3, h: 1.3, front: 'n' },
  ...[-21.5, 0, 21.5].map((x): Prop => ({ kind: 'bleachers', x, z: -117.2, w: 10, d: 2.6, h: 1.3, front: 's' })),
  barrier(-19.5, -99.4, 2.6), barrier(22, -101, 2.6), barrier(-15, -110), barrier(12.4, -111.4), barrier(-3, -113.6), { kind: 'crate', x: 21.6, z: -94, w: 1.4, d: 1.4, h: 1 }, { kind: 'crate', x: -21.4, z: -92, w: 1.4, d: 1.4, h: 1 },
  ...[-1, 1].map((s): Prop => ({ kind: 'goal', x: s * FIELD.end, z: FIELD.z, w: 1.6, d: 4.8, h: 2.9 })),

  /* ---------- street furniture ---------- */
  palm(-6.9, 99), palm(6.9, 91), palm(-6.9, 79), palm(6.9, 70), palm(-6.9, 42.5), palm(6.9, 36), palm(-6.9, 17), palm(6.9, 8), palm(-6.9, -18.6), palm(6.9, -30), palm(6.9, -47), palm(-6.9, -64), palm(6.9, -73),
  ...[112, 94, 76, 58.8, 42, 24, 6].map((z) => pole(8.3, z)),
  tree(-29, -78), tree(29, -92), tree(-28.6, -116), tree(28.4, -115.6),
];

export const lastStop: Level = {
  name: 'Last Stop',
  half: { x: 32, z: 120 },
  roadIn: { x: 0, w: 14, length: 40 },
  playerSpawn: { x: -1.4, z: 110, yaw: north },
  caches: [{ x: -7.6, z: 8.6 }, { x: -7.5, z: -44 }, { x: -3.2, z: -82.2 }],
  keepClear: [-7, 11].map((x) => ({ x: x - 3.2, z: -99, w: 13.4, d: 3.4, h: 0.5 })),
  slabs: [
    { x: 0, z: 20, w: 64, d: 280, kind: 'alley' },
    { x: 0, z: 43, w: 12, d: 234, kind: 'road' },
    { x: 0, z: 51, w: 64, d: 12.4, kind: 'road' }, { x: 0, z: -7.8, w: 64, d: 17, kind: 'road' }, { x: 0, z: -57, w: 64, d: 11.8, kind: 'road' },
    ...([[108.6, 102.8], [22.8, 43.6], [-33.7, 34.4], [-69, 11.6]] as const).flatMap(([z, d]) => [{ x: -7.4, z, w: 2.8, d, kind: 'walk' as const }, { x: 7.4, z, w: 2.8, d, kind: 'walk' as const }]),
    { x: 14, z: 63.2, w: 10, d: 10.2, kind: 'floor' },
    { x: 20.4, z: 31, w: 22.4, d: 26, kind: 'dirt' }, { x: 12, z: 25.4, w: 6, d: 2.4, kind: 'walk' }, { x: 20, z: 32, w: 4, d: 4, kind: 'walk' },
    { x: -20.4, z: -42.6, w: 22.6, d: 16.6, kind: 'lot' },
    { x: 0, z: -97.5, w: 64, d: 45, kind: 'grass' }, { x: FIELD.x, z: FIELD.z, w: FIELD.goal * 2, d: FIELD.half * 2, kind: 'grass', bands: 4.6 }, { x: -9.5, z: -81.6, w: 9, d: 5.2, kind: 'floor' }, { x: 0, z: -78, w: 6, d: 6, kind: 'dirt' },
  ],
  paint: [
    ...[58.8, 43, 2.2, -17.8, -49.6, -64.4].flatMap(crossing),
    ...gridiron(),
  ],
  streetLines: [{ x: 0, z0: 60, z1: 159 }, { x: 0, z0: 4, z1: 42 }, { x: 0, z0: -32, z1: -18 }, { x: 0, z0: -49, z1: -38 }, { x: 0, z0: -74, z1: -65 }],
  props,
};

export type Post = Vec2 & { yaw: number };

/** Where things happen in the mission. */
export const places = {
  start: lastStop.playerSpawn as Post,
  /** Beat 0: where the Humvee starts from and where it lets the squad out. */
  ride: { from: { x: -1, z: 150 }, stop: { x: -1, z: 108.6 }, yaw: north },
  /** Beat 1: the first Wader, with its back to the squad. */
  lone: { x: 1.4, z: 81.5, yaw: north },
  /** Beat 2: three at the crossroads, facing south. */
  corner: [{ x: -2.6, z: 53.1, yaw: 0 }, { x: 2.8, z: 51.3, yaw: 0 }, { x: -0.4, z: 46.4, yaw: 0 }] as Post[],
  cornerCentre: { x: 0, z: 51 },
  /** Beat 3: where the ambush is sprung, and where it comes from. */
  ambushAt: 33,
  ambush: [{ x: 13, z: 20.4, yaw: -1.2 }, { x: 16, z: 27.4, yaw: -1.2 }, { x: -1.6, z: 9, yaw: 0 }, { x: 3, z: 8.4, yaw: 0 }] as Post[],
  yard: { x: 1, z: 24 },
  /** Beat 4: a team each side of the bus. */
  bus: [{ x: -1.8, z: -3.9, yaw: 0 }, { x: 4.2, z: -4.5, yaw: 0 }, { x: -9.6, z: -7.2, yaw: 0.6 }, { x: 12, z: -10.6, yaw: -0.5 }, { x: 9.4, z: -5.4, yaw: -0.4 }, { x: -9.8, z: -11.8, yaw: 0.5 }] as Post[],
  /** They turn up once most of the first two teams are gone. */
  busLate: [{ x: 27.6, z: -6, yaw: -1.5 }, { x: 27.6, z: -9.4, yaw: -1.5 }, { x: -27.6, z: -7, yaw: 1.5 }] as Post[],
  busStop: { x: 0.6, z: -4.6 },
  busDoor: { x: 4.6, z: -5.9 },
  /** Beat 5: safe points in order, with who is in the way and who turns up once the group is moving. */
  walk: [
    { at: { x: -14, z: -27.1 }, ahead: [{ x: -21.6, z: -29, yaw: 1.4 }, { x: 1.6, z: -27.6, yaw: 0 }], late: [] },
    { at: { x: -12.6, z: -42.4 }, ahead: [{ x: -16.5, z: -41.4, yaw: 0.3 }, { x: -22.5, z: -44, yaw: 0.3 }, { x: -19, z: -49, yaw: 0.2 }], late: [{ x: -21.6, z: -17.6, yaw: 0 }] },
    { at: { x: 6.6, z: -53.4 }, ahead: [{ x: -3, z: -46, yaw: 0 }, { x: -1.6, z: -57, yaw: 0 }, { x: 3.4, z: -62.8, yaw: 0 }], late: [{ x: -27.6, z: -57, yaw: 1.5 }, { x: -27.6, z: -54, yaw: 1.5 }] },
    { at: { x: -9.5, z: -80.8 }, ahead: [{ x: -3, z: -68, yaw: 0 }, { x: 2.6, z: -72.6, yaw: 0 }, { x: 3.4, z: -85.6, yaw: 0 }], late: [{ x: 27.6, z: -56, yaw: -1.5 }, { x: 27.6, z: -58.6, yaw: -1.5 }] },
  ] as { at: Vec2; ahead: Post[]; late: Post[] }[],
  /** Beat 6: where they walk onto the field, and where the two helicopters set down, nose to tail. */
  entries: [{ x: -30.4, z: -90.4 }, { x: 30.4, z: -90.4 }, { x: -10, z: -118.6 }, { x: 10, z: -118.6 }] as Vec2[],
  pads: [{ x: -7, z: -99, yaw: Math.PI / 2 }, { x: 11, z: -99, yaw: Math.PI / 2 }] as Post[],
  landing: { x: 0.5, z: -97 } as Vec2,
  /** What to look at while they fly off. */
  farewell: { x: 2.5, z: -102 } as Vec2,
  /** Where each checkpoint puts the squad down. */
  resume: { walk: { x: 0, z: 1, yaw: north }, bus: { x: 0, z: 19, yaw: north }, field: { x: -2, z: -81, yaw: north } } as Record<'bus' | 'walk' | 'field', Post>,
};
