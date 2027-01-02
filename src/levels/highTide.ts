import type { Vec2 } from '../core/math';
import { barrier, barrierNS, berm, block, car, fence, hesco, palm, planter, tree, wall } from './pieces';
import type { Level, Paint, Post, Prop } from './types';

/**
 * The mission High Tide, in five places that follow the real ones, drawn at roughly half size.
 * Up the map is up the coast (north-west) and right is inland (north-east), the way the Santa Monica grid runs,
 * so Colorado Avenue and the E Line both run straight across from left to right.
 */
const north = Math.PI, east = Math.PI / 2, west = -Math.PI / 2;
const PAINTS = [0x7c625a, 0x8d8a7c, 0x7a8f8b, 0x6f7a62, 0x94866c, 0x5f6c7a, 0xa39b8a, 0x6a5560];
/** A line of cars nose to tail, none of them quite straight in its lane. */
const queue = (from: Vec2, step: Vec2, n: number, skip: number[] = [], shift = 0): Prop[] => Array.from({ length: n }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => {
  const across = Math.abs(step.x) > Math.abs(step.z), off = (((i * 7 + shift * 3) % 5) - 2) * 0.11;
  return car(from.x + step.x * i + (across ? 0 : off), from.z + step.z * i + (across ? off : 0), PAINTS[(i * 3 + shift) % PAINTS.length]!, across);
});
/** Bars of a crossing over a street that runs up or across the map. */
const zebra = (x: number, z: number, length: number, across: boolean): Paint[] => Array.from({ length: Math.floor(length / 1.2) }, (_, i) => {
  const v = -length / 2 + 0.8 + i * 1.2;
  return across ? { x: x + v, z, w: 0.6, d: 2.3, color: 'rgba(232,224,204,.6)' } : { x, z: z + v, w: 2.3, d: 0.6, color: 'rgba(232,224,204,.6)' };
});
const dashes = (x0: number, x1: number, z: number, color = 'rgba(226,190,110,.75)'): Paint[] => Array.from({ length: Math.floor((x1 - x0) / 4) }, (_, i) => ({ x: x0 + 2 + i * 4, z, w: 1.9, d: 0.13, color }));
const street = (x: number, z: number, text: string, w = 11): Paint => ({ x, z, w, d: 1.5, color: 'rgba(238,230,210,.42)', text });

/* ------------------------------------------------------------------ 1. the beach, south of the pier */

const PIER = { top: -32, edge: -17.5, y: 4.6 };
const pier = (): Prop[] => {
  const out: Prop[] = [];
  // The wide southern half, the Pleasure Pier, in stretches that fade one at a time.
  for (let x = -62; x < 18; x += 10) out.push({ kind: 'deck', x: x + 5, z: (PIER.top + PIER.edge) / 2, w: 10, d: PIER.edge - PIER.top, h: PIER.y });
  // The bridge over Appian Way to the top of the bluff.
  for (let x = 18; x < 50; x += 10.7) out.push({ kind: 'deck', x: x + 5.35, z: -26, w: 10.7, d: 7, h: PIER.y });
  for (let x = -57; x < 20; x += 6) for (const z of [-18.4, -22.8, -27.2, -31.4]) out.push({ kind: 'piling', x, z, w: 0.62, d: 0.62, h: PIER.y - 0.3, scenery: x < -37 || z < -30 });
  out.push(
    { kind: 'coast', x: 0, z: PIER.top, w: 1, d: 1, h: 1, y: PIER.y, scenery: true },
    { kind: 'wheel', x: -14, z: -24.5, w: 20, d: 3, h: 20, y: PIER.y, scenery: true }, { kind: 'coaster', x: -37, z: -25, w: 20, d: 9, h: 9, y: PIER.y, scenery: true },
    { kind: 'hippodrome', x: 8, z: -25.5, w: 15, d: 11, h: 6, y: PIER.y, scenery: true },
  );
  return out;
};
const BLUFF = 34.6;
/** Two volleyball courts, a little short of the real sixteen metres by eight. */
const COURTS: Vec2[] = [{ x: -8, z: 15.6 }, { x: -2, z: 23.4 }];
/** Blue tape pegged to the sand. */
const court = ({ x, z }: Vec2): Paint[] => {
  const w = 14, d = 7, t = 0.15, color = 'rgba(38,84,150,.9)';
  return [-1, 1].flatMap((s) => [{ x, z: z + (s * d) / 2, w: w + t, d: t, color }, { x: x + (s * w) / 2, z, w: t, d, color }]);
};
const beach: Level = {
  name: 'Santa Monica Beach', half: { x: 38, z: 30 }, open: true, sea: { x: -29 }, apron: { x0: -44, x1: 68, z0: -46, z1: 62 },
  playerSpawn: { x: 25, z: 11, yaw: west }, caches: [{ x: 9.2, z: 5.4 }, { x: 12.6, z: -13.6 }], keepClear: [{ x: 29.4, z: 11, w: 2.3, d: 4.9, h: 1.9 }],
  props: [
    ...pier(),
    // Three pods, each in the trench it dug.
    { kind: 'pod', x: -13, z: 9.5, w: 2.6, d: 2.6, h: 2.1 }, { kind: 'pod', x: -20.5, z: -4.5, w: 2.6, d: 2.6, h: 2.1 }, { kind: 'pod', x: -11, z: 23, w: 2.6, d: 2.6, h: 2.1 },
    { kind: 'tower', x: -4.5, z: 3, w: 2.8, d: 2.8, h: 3.4 }, { kind: 'tower', x: -6, z: 28.4, w: 2.8, d: 2.8, h: 3.4, scenery: true },
    ...COURTS.map((c): Prop => ({ kind: 'net', ...c, w: 0.12, d: 8.4, h: 2.3 })),
    // The other team dug in here first.
    berm(-6.4, -9, 0.9, 3), berm(-5, -13.4, 0.9, 3), berm(-1.4, -6.6, 2.6, 0.9), berm(0.4, -12, 0.9, 2.6),
    berm(-2.2, 8.4, 0.9, 3.2), berm(-1.4, 13.6, 0.9, 3.2), berm(2.6, 4, 0.9, 2.6), berm(3.4, 17.4, 0.9, 3),
    { kind: 'truck', x: -12.5, z: -12.6, w: 2.2, d: 4.8, h: 2.2, color: 0xb9473a }, { kind: 'crate', x: -17.6, z: 16.4, w: 1.6, d: 1.1, h: 1 }, { kind: 'crate', x: -16.4, z: 1.6, w: 1.1, d: 1.6, h: 1 },
    // Two boats the rescue service hauled up, which hide the far end of the sand.
    { kind: 'wreck', x: -20.5, z: 20.5, w: 2, d: 5, h: 1.3 },
    // The original Muscle Beach.
    { kind: 'gym', x: 4.6, z: -12.6, w: 7, d: 4, h: 3 }, { kind: 'gym', x: 4.2, z: -3.6, w: 5, d: 3, h: 2.4 },
    // Ocean Front Walk, its low wall, and what stands behind it.
    ...[[-14.5, 4.2], [-5.5, 7], [3.2, 5.2], [14, 6], [23.4, 7]].map(([z, d]): Prop => ({ kind: 'planter', x: 8.1, z: z!, w: 0.6, d: d!, h: 0.85 })),
    palm(11, -9), palm(11, 0.5), palm(11, 9), palm(11, 18), palm(11, 27), palm(20.6, -3), palm(20.6, 16.5),
    block(16.4, -4.6, 6, 7, 3.4, 0xc9b48f, 'sign:RESTROOMS'), block(16.4, 20.2, 6, 11, 4, 0xaab0b0, 'sign:BEACH CAFE'), { kind: 'shelter', x: 15.6, z: 10.4, w: 3.4, d: 1.4, h: 2.5 },
    { kind: 'bench', x: 12.9, z: 4.4, w: 0.7, d: 2, h: 0.8 }, { kind: 'bench', x: 12.9, z: 15.6, w: 0.7, d: 2, h: 0.8 }, { kind: 'dumpster', x: 20, z: 1.6, w: 1.3, d: 2, h: 1.3 }, planter(16.4, 2.2, 3, 0.9),
    // Appian Way, and what was left in it. The lane the Humvee used is still clear.
    ...queue({ x: 22.9, z: -13 }, { x: 0, z: 5.4 }, 8, [2, 4, 5]), { kind: 'solid', x: 29.4, z: -1.4, w: 2.3, d: 4.9, h: 1.9 },
    // The bluff, with the way up cut through it: Moomat Ahiko Way.
    { kind: 'bluff', x: BLUFF + 7, z: -23.5, w: 14, d: 15, h: 7 }, { kind: 'bluff', x: BLUFF + 7, z: 17.6, w: 14, d: 45, h: 7 },
    ...[-21, 0, 9, 19, 29].map((z): Prop => ({ ...palm(BLUFF + 3.4, z), y: 7, scenery: true })),
    car(33.4, -13.4, 0x8d8a7c, true), car(36.4, -7.4, 0x7a8f8b, true), car(41.6, -12.6, 0x7c625a, true), { ...car(46.5, -9, 0x94866c, true), scenery: true },
  ],
  late: [...queue({ x: 29.4, z: 33 }, { x: 0, z: 5.2 }, 6, [], 2), ...queue({ x: 25.9, z: 31.6 }, { x: 0, z: 5.3 }, 6, [], 1), ...queue({ x: 29.5, z: 22.4 }, { x: 0, z: 5.1 }, 2, [], 4)].map((p) => ({ ...p, scenery: true })),
  slabs: [
    { x: 0, z: 0, w: 76, d: 60, kind: 'sand' }, { x: -29, z: 0, w: 18, d: 60, kind: 'wet' },
    { x: 10.5, z: 0, w: 5, d: 60, kind: 'walk' }, { x: 17, z: 0, w: 8, d: 60, kind: 'lot' }, { x: 26.2, z: 0, w: 10.4, d: 60, kind: 'road' }, { x: 32.8, z: 0, w: 2.8, d: 60, kind: 'walk' },
    { x: 36, z: -10.5, w: 13, d: 11, kind: 'road' }, { x: 5.2, z: 0, w: 2.6, d: 60, kind: 'path' },
  ],
  paint: [...COURTS.flatMap(court), ...Array.from({ length: 14 }, (_, i): Paint => ({ x: 5.2, z: -28 + i * 4.2, w: 0.1, d: 1.6, color: 'rgba(236,214,150,.8)' })), { x: 24.2, z: 8, w: 1.5, d: 13, color: 'rgba(238,230,210,.4)', text: 'APPIAN WAY' }],
  streetLines: [{ x: 26.2, z0: -30, z1: 30 }],
};

/* ------------------------------------------------------------------ 2. Colorado Avenue, from the pier sign to the end of the line */

const TRACK = -6;
const colorado: Level = {
  name: 'Colorado Avenue', half: { x: 72, z: 18 }, open: true, apron: { x0: -94, x1: 120, z0: -28, z1: 30 }, playerSpawn: { x: -68, z: 9.5, yaw: 2.2 },
  caches: [{ x: -52.6, z: -9.4 }, { x: 15.6, z: 3.4 }],
  tracks: [{ z: 9.2, d: 2.9, x0: 15.5, x1: 190 }, { z: 20.4, d: 2.9, x0: 15.5, x1: 190 }],
  props: [
    // The gate at the top of the pier, where Colorado meets the sea.
    { kind: 'arch', x: -70.6, z: -2, w: 1, d: 12, h: 6.4, text: 'SANTA MONICA PIER', scenery: true },
    wall(-71.4, -12.6, 0.5, 10, 1.1, 0xc9b48f), wall(-71.4, 14.4, 0.5, 5, 1.1, 0xc9b48f), palm(-70, -9), palm(-70, -15), palm(-70, 13.8),
    ...[[-75, -10], [-79, -14], [-83, -9], [-76, -18], [-76, 11], [-81, 15], [-78, 19], [-86, 12]].map(([x, z]): Prop => ({ ...palm(x!, z!), scenery: true })),
    // Rooftops past the far side of both blocks.
    ...[-46, -30, -8, 12, 28, 46, 64, 84].map((x, i): Prop => block(x, -23.6, 14, 8, 5 + (i * 3) % 5, [0xb8a58c, 0xa9ab9c, 0xc2ad92][i % 3]!, undefined, true)), ...[84, 100].map((x): Prop => block(x, -14.6, 14, 7.2, 5, 0xb9a592, undefined, true)),
    // Ocean Avenue, solid with cars.
    ...queue({ x: -66, z: -15.5 }, { x: 0, z: 5.2 }, 6, [3], 1), ...queue({ x: -62.9, z: -14 }, { x: 0, z: 5.3 }, 6, [2], 4), ...queue({ x: -59.6, z: -16 }, { x: 0, z: 5.2 }, 6, [3], 2),
    // The north side: a hotel, Second Street, then the Santa Monica Place mall up to Fourth.
    block(-46, -14.6, 16, 7.2, 5.2, 0xc9b9a0, 'sign:HOTEL'), block(-33, -14.6, 9, 7.2, 4.4, 0xaab0b0), block(-8, -14.8, 24, 7, 6, 0xd2cabb, 'sign:SANTA MONICA PLACE'),
    block(26, -14.8, 22, 7, 4.6, 0xb9a592, 'sign:PARKING'), block(49, -14.8, 22, 7, 5, 0xa9b5a6), block(66.5, -14.8, 11, 7, 4.2, 0xc2ad92),
    // The south side: Tongva Park, Main Street, the old department store, and the station.
    { kind: 'planter', x: -50.5, z: 7.6, w: 7, d: 1, h: 0.9 }, { kind: 'planter', x: -36.6, z: 7.6, w: 9, d: 1, h: 0.9 }, planter(-48, 13, 4.5, 2.2), planter(-38.5, 12.2, 4, 2.4), planter(-32.5, 15.4, 2.4, 2),
    tree(-51, 11.5), tree(-44, 10.2), tree(-43.4, 16.2), tree(-34.6, 10.6), tree(-51, 16.6), tree(-31.2, 11.8),
    block(-8, 13, 24, 9.6, 5.4, 0xbfb29a, 'sign:DEPARTMENT STORE'),
    // Colorado Avenue itself.
    ...queue({ x: -53, z: -3.4 }, { x: 5.6, z: 0 }, 5, [1, 3], 3), ...queue({ x: -50, z: 1 }, { x: 5.4, z: 0 }, 5, [0, 3], 6), ...queue({ x: -16.5, z: -3.6 }, { x: 5.5, z: 0 }, 5, [2], 1), ...queue({ x: -14, z: 0.8 }, { x: 5.6, z: 0 }, 4, [1], 5),
    car(23, -3.4, 0x6a5560, true), car(36, -0.4, 0x8d8a7c, true), car(50, -3.6, 0x5f6c7a, true), car(57, 0.6, 0x94866c, true),
    barrier(-26.4, -2.4, 2.4), barrier(-22, 3.4, 2.4), { kind: 'truck', x: -24, z: -9.6, w: 2.4, d: 5.6, h: 2.5, color: 0xa39b8a }, car(-25.6, 13, 0x7a8f8b), car(-22.2, 9, 0x6f7a62),
    planter(-3, 5.6, 3, 0.9), planter(-14, 5.6, 3, 0.9), planter(-3, -9, 3, 0.9), planter(-16, -9, 3, 0.9), barrierNS(8.6, -2), barrier(7, 7.2), car(11.6, -11, 0x7c625a), car(7, 14.6, 0x94866c),
    palm(-40, -9.4), palm(-28.9, 6), palm(-19, -9.4), palm(2, -9.4), palm(18, -9.4), palm(34, -9.4), palm(50, -9.4),
    // Downtown Santa Monica station.
    { kind: 'name', x: 21, z: 17, w: 5, d: 0.2, h: 3, text: 'DOWNTOWN SANTA MONICA' }, { kind: 'name', x: 48, z: 17, w: 5, d: 0.2, h: 3, text: 'DOWNTOWN SANTA MONICA' },
    ...[24, 37, 50, 63].map((x): Prop => ({ kind: 'canopy', x, z: 14.2, w: 8.6, d: 4, h: 3.5 })),
    ...[20, 30.5, 43.5, 56.5].map((x): Prop => ({ kind: 'bench', x, z: 14.4, w: 2.2, d: 0.8, h: 0.8 })), { kind: 'ticket', x: 16.9, z: 12.4, w: 0.8, d: 2, h: 1.9 }, { kind: 'ticket', x: 16.9, z: 16.2, w: 0.8, d: 1.2, h: 1.9 },
    fence(42, 7.2, 50, 0.12), barrierNS(14.4, 9.3, 2.6), barrier(25, 5.6, 3), barrier(48, 5.6, 3),
  ],
  slabs: [
    { x: 0, z: 0, w: 144, d: 36, kind: 'alley' }, { x: -62.8, z: 0, w: 11.4, d: 36, kind: 'road' }, { x: 8, z: -2, w: 130, d: 11, kind: 'road' }, { x: -24, z: 0, w: 7.4, d: 36, kind: 'road' }, { x: 9, z: 0, w: 9, d: 36, kind: 'road' },
    { x: -42, z: -9.2, w: 28, d: 3.4, kind: 'walk' }, { x: -8, z: -9.2, w: 24.6, d: 3.4, kind: 'walk' }, { x: 43, z: -9.2, w: 58, d: 3.4, kind: 'walk' },
    { x: -42, z: 5.2, w: 28, d: 3.4, kind: 'walk' }, { x: -8, z: 5.2, w: 24.6, d: 3.4, kind: 'walk' }, { x: 43, z: 5.2, w: 58, d: 3.6, kind: 'walk' },
    // Palisades Park, along the top of the bluff, and the walk down to the pier.
    { x: -71, z: -13, w: 2, d: 10, kind: 'grass' }, { x: -71, z: 13.5, w: 2, d: 9, kind: 'grass' }, { x: -71, z: -2, w: 2, d: 12, kind: 'deck' }, { x: -69.2, z: 0, w: 1.6, d: 36, kind: 'walk' },
    { x: -41.6, z: 12.6, w: 27, d: 11, kind: 'grass' }, { x: -41.6, z: 10.6, w: 27, d: 1.8, kind: 'path' }, { x: -45, z: 14, w: 2, d: 8, kind: 'path' },
    { x: 44, z: 14.8, w: 58, d: 8.4, kind: 'deck' },
  ],
  paint: [
    ...dashes(-54, -28, -2), ...dashes(-20, 4, -2), ...dashes(14, 70, -2), ...zebra(-55.4, -2, 10, false), ...zebra(-29, -2, 10, false), ...zebra(-19, -2, 10, false), ...zebra(3.4, -2, 10, false), ...zebra(14.6, -2, 10, false),
    street(-36, -0.3, 'COLORADO AVE', 9), street(30, -0.3, 'COLORADO AVE', 9), { x: -57.9, z: 12, w: 1.3, d: 10, color: 'rgba(238,230,210,.4)', text: 'OCEAN AVE' }, { x: 11.8, z: 11, w: 1.3, d: 7, color: 'rgba(238,230,210,.4)', text: '4TH ST' },
    { x: 43, z: 10.95, w: 54, d: 0.45, color: 'rgba(206,182,88,.85)' },
  ],
  streetLines: [{ x: -61.3, z0: -18, z1: 18 }, { x: -64.5, z0: -18, z1: 18 }],
};

/* ------------------------------------------------------------------ 3. 26th Street/Bergamot: at street level, beside the galleries */

const edge = (x0: number, x1: number, z = TRACK + 1.72): Paint => ({ x: (x0 + x1) / 2, z, w: x1 - x0, d: 0.45, color: 'rgba(206,182,88,.85)' });
const LONG = 190;
const bergamot: Level = {
  name: '26th Street/Bergamot', half: { x: 46, z: 20 }, open: true, apron: { x0: -94, x1: 94, z0: -30, z1: 30 }, playerSpawn: { x: 10, z: -3, yaw: 0 }, caches: [{ x: 7.4, z: 3.6 }],
  tracks: [{ z: TRACK, d: 2.9, x0: -LONG, x1: LONG }, { z: -10, d: 2.9, x0: -LONG, x1: LONG }],
  props: [
    { kind: 'solid', x: 0, z: -14.6, w: 92, d: 6, h: 0.1 },
    // The platform for trains to Los Angeles.
    ...[-16, -4, 8, 20].map((x): Prop => ({ kind: 'canopy', x, z: -1.6, w: 7.6, d: 3.8, h: 3.5 })), ...[-22, -10, 2, 14, 26].map((x): Prop => ({ kind: 'bench', x, z: -1.2, w: 2.2, d: 0.8, h: 0.8 })),
    { kind: 'name', x: -10, z: 0.9, w: 5, d: 0.2, h: 3, text: '26TH STREET/BERGAMOT' }, { kind: 'name', x: 14, z: 0.9, w: 5, d: 0.2, h: 3, text: '26TH STREET/BERGAMOT' },
    { kind: 'ticket', x: -3.4, z: 2.2, w: 2, d: 0.8, h: 1.9 }, { kind: 'ticket', x: 2.4, z: 2.2, w: 2, d: 0.8, h: 1.9 },
    wall(-16, 1.3, 19, 0.25, 1, 0xb5ab99), wall(20, 1.3, 19, 0.25, 1, 0xb5ab99),
    // Across the tracks: the other platform, then Olympic Boulevard.
    ...[-16, 0, 16].map((x): Prop => ({ kind: 'canopy', x, z: -14.2, w: 7.6, d: 3.4, h: 3.5, scenery: true })), ...[-38, -24, -9, 7, 24, 39].map((x): Prop => ({ ...tree(x, -18.6), scenery: true })),
    // 26th Street, and the cars that stopped at the crossing.
    ...queue({ x: -42.4, z: -1 }, { x: 0, z: 5.3 }, 4, [2], 1), ...queue({ x: -38.6, z: 1.6 }, { x: 0, z: 5.3 }, 4, [1], 5),
    // The arts center: low metal sheds round a parking lot.
    block(-25, 15.4, 15, 9, 4.4, 0x9fa6a4, 'sign:GALLERY'), block(-4.5, 16.6, 13, 6.6, 4.2, 0xb0a79a, 'garden'), block(12.6, 16.6, 9, 6.6, 4.6, 0x8f9a94, 'sign:STUDIOS'), block(33.5, 14.6, 16, 10.6, 4.4, 0xa79c8c, 'sunrise'),
    car(-15.4, 9.4, 0x8d8a7c, true), car(-3, 10.6, 0x5f6c7a), car(4.6, 9.8, 0x7c625a), car(18.6, 9.2, 0x94866c, true), car(-26, 7.6, 0x7a8f8b, true),
    { kind: 'crate', x: 11.4, z: 6.8, w: 1.8, d: 1.2, h: 1 }, { kind: 'crate', x: -8.6, z: 5.8, w: 1.4, d: 1.4, h: 1 }, planter(25.6, 5.4, 3, 0.9), planter(-19, 4.6, 3, 0.9), { kind: 'dumpster', x: 20.4, z: 17.6, w: 2, d: 1.3, h: 1.3 },
    tree(28.4, 3.6), tree(-30.6, 3.4), barrierNS(19.6, -3, 1.8), barrierNS(7, -2.9, 1.8), barrierNS(-7.4, -3, 1.8), { kind: 'crate', x: 15.4, z: -0.2, w: 1.2, d: 1.2, h: 1 }, planter(9.6, 5.8, 2.4, 0.9), barrier(33, 1.6), barrierNS(37.6, -1.4), barrierNS(-32.4, -2), planter(39.6, 5, 0.9, 2.6),
  ],
  slabs: [
    { x: 0, z: 0, w: 92, d: 40, kind: 'lot' }, { x: 0, z: -18.6, w: 92, d: 3, kind: 'road' }, { x: -40.4, z: 0, w: 9, d: 40, kind: 'road' }, { x: 1, z: -14.2, w: 64, d: 5.2, kind: 'deck' }, { x: 2, z: -1.8, w: 66, d: 5.6, kind: 'deck' },
    { x: 5, z: 4, w: 82, d: 2.2, kind: 'path' }, { x: 38.5, z: -6, w: 3, d: 16, kind: 'walk' },
  ],
  paint: [edge(-31, 35), { x: 1, z: -12, w: 64, d: 0.45, color: 'rgba(206,182,88,.85)' }, { x: -44.6, z: 12, w: 1.3, d: 8, color: 'rgba(238,230,210,.4)', text: '26TH ST' }, ...zebra(-40.4, 2.2, 8, true), ...[-20, -15, -10, 0, 8, 15, 22].map((x): Paint => ({ x, z: 9.8, w: 0.12, d: 4.6, color: 'rgba(232,224,204,.5)' }))],
  streetLines: [{ x: -40.4, z0: 4, z1: 20 }],
};

/* ------------------------------------------------------------------ 4. Culver City: one island platform, up on a viaduct */

const culver: Level = {
  name: 'Culver City', half: { x: 44, z: 14 }, open: true, apron: { x0: -94, x1: 94, z0: -11, z1: 11 }, playerSpawn: { x: 6, z: -2.6, yaw: 0 }, caches: [{ x: 1.2, z: 1.4 }], viaduct: { z0: -9.2, z1: 9.2, drop: 7.5 },
  tracks: [{ z: TRACK, d: 2.9, x0: -LONG, x1: LONG }, { z: 6, d: 2.9, x0: -LONG, x1: LONG }],
  props: [
    ...[-22, -11, 11, 22].map((x): Prop => ({ kind: 'canopy', x, z: 0, w: 8.4, d: 5.4, h: 3.7, color: 0x4f9aa0 })),
    ...[-26, -15.4, -5, 8.6, 16, 26.4].map((x, i): Prop => ({ kind: 'bench', x, z: i % 2 ? -1.1 : 1.3, w: 2.3, d: 0.8, h: 0.8 })),
    { kind: 'name', x: -14.6, z: 0.1, w: 4.6, d: 0.2, h: 3, text: 'CULVER CITY' }, { kind: 'name', x: 14.4, z: 0.1, w: 4.6, d: 0.2, h: 3, text: 'CULVER CITY' },
    { kind: 'ticket', x: -8.6, z: -0.6, w: 1.8, d: 0.7, h: 2.1 }, { kind: 'ticket', x: 4.4, z: -1.2, w: 0.7, d: 1.8, h: 2.1 }, { kind: 'ticket', x: 19.4, z: 0.8, w: 1.8, d: 0.7, h: 2.1 }, { kind: 'ticket', x: -19.4, z: 1, w: 0.7, d: 1.8, h: 2.1 },
    // Stairs at both ends, each with a lift beyond it.
    { kind: 'stairwell', x: -34.6, z: 0, w: 6.4, d: 2.4, h: 1, front: 'e' }, { kind: 'stairwell', x: 34.6, z: 0, w: 6.4, d: 2.4, h: 1, front: 'w' },
    { kind: 'elevator', x: -41, z: 0, w: 3, d: 3, h: 3.4 }, { kind: 'elevator', x: 41, z: 0, w: 3, d: 3, h: 3.4 },
    { kind: 'crate', x: -28.8, z: -2.6, w: 1.2, d: 1.2, h: 1 }, { kind: 'crate', x: 28.6, z: 2.6, w: 1.2, d: 1.2, h: 1 }, barrierNS(-12.2, 2.2, 1.6), barrierNS(-22.6, -2, 1.6), barrierNS(-3, 2.4, 1.6), barrierNS(2.4, -2.4, 1.6), barrierNS(11.6, 2.2, 1.6), barrierNS(22.8, 2, 1.6),
  ],
  slabs: [{ x: 0, z: 0, w: 88, d: 9.2, kind: 'deck' }, { x: 0, z: -8.4, w: 88, d: 1.8, kind: 'walk' }, { x: 0, z: 8.4, w: 88, d: 1.8, kind: 'walk' }],
  paint: [edge(-43, 43), edge(-43, 43, 4.28)],
  streetLines: [],
};

/* ------------------------------------------------------------------ 5. Expo Park/SCU: the fortified end of the ride */

const HALLS: [number, string, number, number][] = [[-117, 'GYMNASIUM', 18, 6.6], [-93, 'ENGINEERING', 17, 7], [-69, 'LAW', 15, 6], [-45, 'ARTS HALL', 16, 6.4], [-21, 'SCIENCE HALL', 17, 7], [33, 'LIBRARY', 18, 7.2], [57, 'MUSIC', 15, 6.2]];
const campus = (): Prop[] => [
  ...HALLS.map(([x, text, w, h]): Prop => ({ kind: 'hall', x, z: -24, w, d: 9, h, text, scenery: true })),
  // Further back, over the trees.
  ...[-130, -106, -82, -58, -33, -6, 17, 46].map((x, i): Prop => ({ kind: 'hall', x, z: -40, w: 17, d: 9, h: 8.5 + (i % 2), color: i % 2 ? 0xb08468 : 0x96573f, scenery: true })),
  { kind: 'belltower', x: 17.5, z: -23, w: 3.6, d: 3.6, h: 15, scenery: true }, { kind: 'gateway', x: 6, z: -14.9, w: 7, d: 1.3, h: 3.8, scenery: true }, { kind: 'fountain', x: 6, z: -20.5, w: 5, d: 5, h: 2, scenery: true },
  ...[-128, -112, -99, -88, -74, -66, -50, -41, -26, -16, -4.5, 16.5, 28, 38, 51, 63].map((x, i): Prop => ({ kind: 'oak', x, z: -16.4 - (i % 3) * 0.5, w: 0.5, d: 0.5, h: 5, color: [0x66754a, 0x75804a, 0x5c6d48][i % 3]!, scenery: true })),
  ...[-122, -105, -81, -62, -37, -12, 13, -1, 24, 41, 68].map((x): Prop => ({ kind: 'lamp', x, z: -14.2, w: 0.2, d: 0.2, h: 4, scenery: true })),
  ...[-70, -54, -29, 33, 56].map((x): Prop => ({ kind: 'bench', x, z: -14.2, w: 2.2, d: 0.8, h: 0.8, scenery: true })),
  ...[-113, -97, -89, -73, -66, -50, -42, -26, -18, 29, 37, 53, 61].map((x): Prop => ({ kind: 'hedge', x, z: -18.1, w: 4, d: 0.8, h: 0.8, scenery: true })),
  { kind: 'bicycles', x: -20, z: -14.6, w: 3.6, d: 1.6, h: 1, scenery: true }, { kind: 'bicycles', x: 46, z: -14.6, w: 3.6, d: 1.6, h: 1, scenery: true },
];
const usc: Level = {
  name: 'Expo Park/SCU', half: { x: 46, z: 20 }, open: true, apron: { x0: -158, x1: 94, z0: -30, z1: 30 }, playerSpawn: { x: 10, z: -3, yaw: 0 }, caches: [{ x: 15.4, z: 8 }],
  tracks: [{ z: TRACK, d: 2.9, x0: -LONG, x1: LONG }, { z: -10, d: 2.9, x0: -LONG, x1: LONG }],
  props: [
    { kind: 'solid', x: 0, z: -15.8, w: 92, d: 8.4, h: 0.1 },
    ...[-4, 8, 20].map((x): Prop => ({ kind: 'canopy', x, z: -1.8, w: 7.6, d: 3.6, h: 3.5 })), ...[-10, 2, 14, 26].map((x): Prop => ({ kind: 'bench', x, z: -1.3, w: 2.2, d: 0.8, h: 0.8 })),
    { kind: 'name', x: -1, z: 0.6, w: 5, d: 0.2, h: 3, text: 'EXPO PARK/SCU' }, { kind: 'name', x: 17, z: 0.6, w: 5, d: 0.2, h: 3, text: 'EXPO PARK/SCU' },
    // The university, right across the tracks: a gate, a walk under old trees, and brick halls round two lawns.
    ...campus(),
    // The base: a ring of filled barriers across the boulevard and into the park.
    hesco(-15.4, 2.6, 10, 1.2), berm(-7, 3.5, 3.4, 0.9), hesco(24, 2.6, 16, 1.2), hesco(-20.4, 9.6, 1.2, 15), hesco(32.4, 9.6, 1.2, 15), hesco(-9, 17.4, 22, 1.2), hesco(21, 17.4, 22, 1.2), berm(1.4, 4.2, 2.4, 0.9), berm(11, 4.2, 2.4, 0.9),
    { kind: 'tent', x: -11, z: 11.4, w: 9, d: 5.4, h: 3, color: 0xa89a76 }, { kind: 'tent', x: 24, z: 11.4, w: 9, d: 5.4, h: 3, color: 0xa89a76 }, { kind: 'tent', x: 6.4, z: 13.6, w: 7, d: 4.4, h: 2.8, color: 0x8f8a68 },
    { kind: 'lights', x: -18.4, z: 4.6, w: 0.5, d: 0.5, h: 7 }, { kind: 'lights', x: 30.4, z: 4.6, w: 0.5, d: 0.5, h: 7 }, { kind: 'solid', x: 16.5, z: 12.4, w: 2.3, d: 4.9, h: 1.9 }, { kind: 'solid', x: -2.4, z: 9.4, w: 2.3, d: 4.9, h: 1.9 },
    { kind: 'crate', x: 15.4, z: 6.2, w: 1.6, d: 1.1, h: 1, color: 0x545c3c }, { kind: 'crate', x: 13.8, z: 6.3, w: 1.1, d: 1.1, h: 0.9, color: 0x545c3c },
    { ...fence(-34, 11, 24, 0.12) }, { ...fence(41, 11, 12, 0.12) }, tree(-30, 15), tree(-38, 14), tree(39, 15), tree(36, 7),
  ],
  slabs: [
    { x: 0, z: 0, w: 92, d: 40, kind: 'alley' }, { x: 0, z: 6, w: 92, d: 9, kind: 'road' }, { x: 0, z: -20, w: 92, d: 11, kind: 'grass', bands: 2.5 }, { x: 0, z: -13, w: 92, d: 3, kind: 'path' }, ...[-33, -9, 6, 21, 44].map((x): Level['slabs'][number] => ({ x, z: -21, w: 3, d: 14, kind: 'path' })), { x: 6, z: -19, w: 9, d: 9, kind: 'path' },
    { x: 0, z: 15.4, w: 92, d: 9.4, kind: 'grass' }, { x: 2, z: -1.8, w: 66, d: 5.2, kind: 'deck' }, { x: 6.4, z: 12, w: 50, d: 10, kind: 'dirt' },
  ],
  paint: [...[-105, -81, -57].map((x): Paint => ({ x, z: -22, w: 3, d: 15, color: '#a7a296' })), edge(-31, 35), ...dashes(-46, 46, 6), street(-30, 8, 'EXPOSITION BLVD', 11), ...zebra(6.2, 1.8, 6, true)],
  streetLines: [],
};

export type Ground = 'beach' | 'colorado' | 'bergamot' | 'culver' | 'usc';
export const grounds: Record<Ground, Level> = { beach, colorado, bergamot, culver, usc };

/** Where the front car stops in each place. The ground under the train has to stay free of paths. */
export const stops: Record<Exclude<Ground, 'beach'>, Vec2> = { colorado: { x: 57, z: 9.2 }, bergamot: { x: 14, z: TRACK }, culver: { x: 10, z: TRACK }, usc: { x: 12, z: TRACK } };

/** Where things happen in the mission. */
export const spots = {
  beach: {
    ride: { from: { x: 29.4, z: 62 }, stop: { x: 29.4, z: 11 }, yaw: north },
    /** The other team's Humvee. */
    parked: { x: 29.4, z: -1.4, yaw: north } as Post,
    start: { x: 27, z: 9, yaw: west } as Post,
    hold: { x: 4.6, z: 9, yaw: west } as Post,
    retreat: { x: 5.4, z: 9, yaw: west } as Post,
    pods: [{ x: -13, z: 9.5 }, { x: -20.5, z: -4.5 }, { x: -11, z: 23 }] as Vec2[],
    line: { x: -0.6, z: 10.5 } as Vec2,
    allies: [{ x: -3.6, z: -11, yaw: west }, { x: -3.4, z: -14, yaw: west }, { x: -5.4, z: -8.2, yaw: west }, { x: 0.6, z: -8.6, yaw: west }] as Post[],
    alliesAt: { x: -4, z: -11 } as Vec2,
    /** Where its leader may take it from there. */
    alliesWays: [{ x: -4, z: -11 }, { x: -1.5, z: -5 }, { x: -2, z: -14.6 }] as Vec2[],
    /** Where they come ashore, and how far out they start. */
    surf: { x: -27, from: -38.5, z0: -14, z1: 26 },
    /** Out of sight from the line: under the pier, behind the boats, and under the pier again further out. */
    mortars: [{ x: -22, z: -24.6, yaw: 1.2 }, { x: -24, z: 24, yaw: 2 }, { x: -24.5, z: -21, yaw: 1.2 }] as Post[],
    breakwater: { from: { x: -47, z: 0 }, shore: { x: -28, z: 0 }, halt: { x: -20.5, z: 0.6 }, end: { x: 0, z: 4 } },
    humvee: { x: 25.9, z: 10 } as Vec2, operator: { x: 20.8, z: 13.6 } as Vec2, ramp: { x: 35.4, z: -10.4 } as Vec2,
  },
  colorado: {
    start: { x: -67.6, z: 12, yaw: 2.4 } as Post, station: { x: 11, z: 9.8, yaw: 1.4 } as Post,
    teams: [
      { wake: -99, posts: [{ x: -47, z: -5.6, yaw: west }, { x: -44, z: 3.4, yaw: west }, { x: -56, z: -9.6, yaw: west }, { x: -41, z: -1.4, yaw: west }] },
      { wake: -58, posts: [{ x: -26.4, z: -4, yaw: west }, { x: -22, z: 5, yaw: west }, { x: -20, z: -7.4, yaw: west }, { x: -17.6, z: 0.6, yaw: west }] },
      { wake: -28, posts: [{ x: 0, z: -1.4, yaw: west }, { x: 5.6, z: 6, yaw: west }, { x: 9.4, z: -4.6, yaw: west }, { x: 12, z: 2, yaw: west }] },
    ] as { wake: number; posts: Post[] }[],
    /** In Tongva Park, behind the trees. */
    mortar: { x: -36.5, z: 15.8, yaw: west } as Post, mortarAt: -61,
    marks: [{ x: -40, z: -1.2 }, { x: -24, z: 0.6 }, { x: 9, z: 3 }] as Vec2[],
    platform: { x: 58.5, z: 12.6 } as Vec2,
    entries: [{ x: 10, z: -16.8 }, { x: 7, z: 17 }, { x: -18, z: -1.4 }, { x: 70, z: 1.6 }] as Vec2[],
  },
  bergamot: {
    posts: [{ x: 29.6, z: -2, yaw: west }, { x: 24.4, z: 4.2, yaw: west }, { x: -17.6, z: -2.6, yaw: east }, { x: -20, z: 6.2, yaw: 2 }, { x: 31.6, z: 2.4, yaw: west }, { x: -23, z: 2.4, yaw: east }] as Post[],
    entries: [{ x: -40.4, z: 18 }, { x: -14.6, z: 18 }, { x: 5, z: 18 }, { x: 43.8, z: 2 }, { x: -44.6, z: -1.6 }] as Vec2[],
    mortar: { x: 21.6, z: 14.4, yaw: north } as Post, centre: { x: 8, z: 1 } as Vec2, root: { x: 34, z: TRACK } as Vec2,
  },
  culver: {
    posts: [{ x: -16.8, z: -1.8, yaw: east }, { x: -24, z: 1.8, yaw: east }, { x: 24.4, z: -1, yaw: west }, { x: 28, z: 1.2, yaw: west }, { x: -28, z: -1.4, yaw: east }, { x: 26.4, z: 0.4, yaw: west }] as Post[],
    /** The head of each flight of stairs, and its foot. */
    stairs: [{ top: { x: -30.4, z: 0 }, foot: { x: -37.4, z: 0 } }, { top: { x: 30.4, z: 0 }, foot: { x: 37.4, z: 0 } }] as { top: Vec2; foot: Vec2 }[],
    centre: { x: 4, z: 0 } as Vec2, root: { x: 31, z: TRACK } as Vec2,
  },
  usc: {
    /** Two behind each run of sandbags, facing the tracks. */
    guards: [-7, 1.4, 11].flatMap((x) => [-0.8, 0.8].map((s) => ({ x: x + s, z: x < 0 ? 4.5 : 5.2, yaw: 3.7 }))) as Post[],
    /** They follow the tracks in from the west, and from across them. */
    entries: [{ x: -44, z: -2 }, { x: -44, z: 0.4 }, { x: -38, z: 0 }] as Vec2[],
    parked: [{ x: 16.5, z: 12.4, yaw: north }, { x: -2.4, z: 9.4, yaw: north }] as Post[], gate: { x: 6.4, z: 8.6 } as Vec2,
  },
};
