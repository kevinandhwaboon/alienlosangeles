import type { Box } from '../sim/collision';
import { barrier, berm, fence, hesco } from './pieces';
import type { BoardPlan, Level, Paint, Post, Prop } from './types';

/**
 * Camp Pendleton, the tutorial. A made-up range in the dry hills, 40 x 160 m, played from south (+z, bottom) to
 * north. First a lane for each lesson, then an obstacle course that winds from side to side up to the finish.
 */

const north = Math.PI, PLY = 0xc8a877, WHITE = 'rgba(240,236,222,.8)';
const ply = (x: number, z: number, w: number, d: number): Prop => ({ kind: 'plywood', x, z, w, d, h: 2.2, color: PLY });
/** A sheet wall between two points along x, or along z. */
const across = (x0: number, x1: number, z: number): Prop => ply((x0 + x1) / 2, z, x1 - x0, 0.22);
const along = (x: number, z0: number, z1: number): Prop => ply(x, (z0 + z1) / 2, 0.22, Math.abs(z1 - z0));
const conex = (x: number, z: number, w: number, d: number, color: number): Prop => ({ kind: 'conex', x, z, w, d, h: 2.6, color });
const tires = (x: number, z: number, w: number, d = 0.8): Prop => ({ kind: 'tires', x, z, w, d, h: 0.8 });
const sign = (x: number, z: number, text: string, w = 3.4): Prop => ({ kind: 'signpost', x, z, w, d: 0.2, h: 2.3, text });
const hill = (x: number, z: number, w: number, d: number, h: number): Prop => ({ kind: 'hill', x, z, w, d, h });
/** A numbered ring on the ground to walk to. */
const mark = (at: { x: number; z: number }, text: string): Paint[] => [
  { ...at, w: 2.6, d: 2.6, color: WHITE, round: true }, { ...at, w: 2.2, d: 2.2, color: '#a5916f', round: true }, { ...at, w: 1.2, d: 1.2, color: WHITE, text },
];

const WIRE: Box = { x: -9, z: 55.5, w: 5, d: 7, h: 1.25 }, CRAWL: Box = { x: 12.5, z: -28.2, w: 7, d: 6, h: 1.25 };
const START = { x: 0, z: 4 }, FINISH = { x: 0, z: -74 };

/** Where things happen in the tutorial. */
export const places = {
  start: { x: 0, z: 75, yaw: north } as Post,
  walk: { x: -10, z: 69 }, sprint: { x: 12, z: 69 },
  line: { x: 10, z: 58.2 },
  wire: { x: WIRE.x, z: WIRE.z + WIRE.d / 2 + 1.4 }, wireOut: { x: WIRE.x, z: WIRE.z - WIRE.d / 2 - 0.9 }, low: { x: -9, z: 49.6 },
  team: { x: -1, z: 31 }, squad: [{ x: -4.4, z: 28.6, yaw: 0.6 }, { x: 2.6, z: 28.2, yaw: -0.5 }, { x: -1, z: 27, yaw: 0 }] as Post[],
  hold: { x: 5, z: 22.8 },
  /** Someone to stand at the line and at the start of the course. */
  staff: [{ x: 6.2, z: 60, yaw: 2.4 }, { x: -7.6, z: 6.4, yaw: 1.6 }] as Post[],
  gate: START, finish: FINISH,
  resume: { x: 0, z: 9, yaw: north } as Post,
};

/** Ground that brings up a set of boards on the course once the player is on it. */
export const triggers: Record<string, Box> = Object.fromEntries(([
  ['street', 0, 0, 12, 9], ['house', -6, -18, 20, 11.5], ['back', 10, -18, 12, 11.5], ['wire', 12.5, -30.6, 7, 3], ['yard', 6, -38, 8, 8],
  ['corner', -5, -38, 10, 8], ['gap', -13, -40, 6, 6], ['open', -10, -46, 14, 6], ['open2', 0, -53.2, 32, 6], ['open3', 0, -59, 32, 4], ['lane', 0, -64, 8, 3],
] as const).map(([id, x, z, w, d]) => [id, { x, z, w, d, h: 0 }]));

const boards: BoardPlan[] = [
  // The firing line.
  { set: 'near', x: 6, z: 50.5, yaw: 0.2 }, { set: 'near', x: 10, z: 49, yaw: 0 }, { set: 'near', x: 14, z: 50.5, yaw: -0.2 },
  { set: 'far', x: 10, z: 42.6, yaw: 0 },
  // Past the wire.
  { set: 'low', x: -13, z: 41, yaw: 0.3 }, { set: 'low', x: -9, z: 40, yaw: 0 }, { set: 'low', x: -5.4, z: 41, yaw: -0.3 },
  // For the squad.
  { set: 'mark', x: -6, z: 15.6, yaw: 0.3 }, { set: 'mark', x: 1, z: 14.4, yaw: 0 },
  { set: 'gun', x: -3.4, z: 14, yaw: 0.1 }, { set: 'gun', x: -2.2, z: 13.6, yaw: 0.1 }, { set: 'gun', x: -1, z: 14, yaw: 0.1 },
  // The course.
  { set: 'street', x: -4.2, z: -3.4, yaw: 0.4 }, { set: 'street', x: 4.3, z: -6, yaw: -0.5 }, { set: 'street', x: -2, z: -10, yaw: 0 },
  { set: 'house', x: -13.4, z: -17, yaw: 0.8 }, { set: 'house', x: -8, z: -22.4, yaw: 0.2 }, { set: 'house', x: -2.4, z: -21.4, yaw: -0.3, friendly: true }, { set: 'house', x: 1.8, z: -16, yaw: -0.8 },
  { set: 'back', x: 6, z: -14.6, yaw: 0.2 }, { set: 'back', x: 8, z: -21.6, yaw: 0, to: { x: 13.5, z: -21.6 } },
  { set: 'wire', x: 10.4, z: -37.6, yaw: 0.1 }, { set: 'wire', x: 14, z: -39.4, yaw: -0.2 },
  { set: 'yard', x: -0.8, z: -40, yaw: 0.9 }, { set: 'yard', x: -3.6, z: -37.6, yaw: 0.9, friendly: true },
  { set: 'corner', x: -11, z: -35.4, yaw: 0.9 },
  { set: 'gap', x: -12.6, z: -46.6, yaw: 0.1 },
  { set: 'open', x: -7, z: -51.6, yaw: 0, to: { x: -1.5, z: -51.6 } }, { set: 'open', x: -14.4, z: -52.6, yaw: 0.3 },
  { set: 'open2', x: 8, z: -57.6, yaw: -0.5 }, { set: 'open2', x: 3.4, z: -59.4, yaw: -0.2, friendly: true },
  { set: 'open3', x: -8.6, z: -59.8, yaw: 0.6 },
  { set: 'lane', x: 1.6, z: -71, yaw: 0 },
];

const props: Prop[] = [
  // Camp: what the day starts from.
  { kind: 'tent', x: -14.6, z: 76.4, w: 7, d: 4.6, h: 2.5, color: 0x8b8a66 }, { kind: 'truck', x: 15.5, z: 76, w: 5.6, d: 2.4, h: 2.5, color: 0x9a8c6c }, { kind: 'crate', x: -9.6, z: 77.6, w: 1.2, d: 1, h: 0.9 },
  sign(-5.6, 72.4, 'CAMP PENDLETON', 5), sign(4.6, 61.4, 'FIRING LINE'), sign(-13.2, 60.4, 'LOW WIRE'), sign(-6.4, 31.4, 'FIRE TEAM'),
  // The firing line: a bay between blast walls.
  berm(10, 56.8, 7, 0.8), hesco(2.4, 49, 1.3, 15), hesco(18.7, 49, 1.9, 15), hesco(10.1, 40.4, 16.6, 1.3),
  // The low wire, and the sandbags past it. The fence leaves no other way.
  fence(-15.6, 55.5, 8, 0.12), fence(-2.4, 55.5, 8, 0.12), berm(-9, 48.4, 6, 0.8), { kind: 'crate', x: -15.4, z: 47, w: 1.4, d: 1.2, h: 1 },
  // Through to the squad.
  hesco(-12.2, 36.6, 15.4, 1.3), hesco(11.1, 36.6, 17.4, 1.3),
  berm(5, 21.4, 5, 0.8), berm(9.6, 24.4, 0.8, 3), barrier(-9.4, 24), barrier(-3.4, 20.4), conex(-16.4, 19, 2.5, 6.2, 0x6f7f73), { kind: 'crate', x: 14.6, z: 15, w: 1.6, d: 1.2, h: 1 },
  conex(15.4, 27, 2.5, 6.2, 0x9a6a4c),
  // 1. The street.
  { kind: 'gantry', x: START.x, z: START.z, w: 10, d: 0.4, h: 3.7, text: 'START' },
  fence(-13, 4, 14, 0.12), fence(13, 4, 14, 0.12), along(-6, 4, -12), along(6, 4, -12), tires(-3.6, 0.4, 3.4), tires(3.2, -3, 4), barrier(-3.8, -7), across(-1.6, 16, -12), across(-16, -6, -12),
  // 2. The house: in at the west, out at the east.
  along(-16, -12, -42), along(16, -12, -42), along(4, -12, -18.6), across(-16, 9, -24), { kind: 'crate', x: -9.4, z: -16.4, w: 1.6, d: 1.1, h: 1 }, tires(-5, -19.4, 2.6), { kind: 'crate', x: 12, z: -15.4, w: 1.4, d: 1.1, h: 1 },
  // 3. Under the wire.
  along(9, -24, -32.4),
  // 4. The container yard, back to the west.
  across(-16, 9, -32.4), conex(2.6, -35.6, 2.5, 6, 0x9a6a4c), conex(-7.6, -40.4, 6, 2.5, 0x6f7f73), tires(8, -38.4, 2.2), across(-10.4, 16, -42), { kind: 'crate', x: -14.6, z: -36, w: 1.2, d: 1.2, h: 1 },
  // 5. Open ground: the bags make you weave.
  along(-16, -42, -62), along(16, -42, -62), berm(-12, -49.2, 7.6, 0.8), berm(5.8, -53.6, 20, 0.8), berm(-10, -57, 11.6, 0.8), tires(6, -47, 3), tires(12.6, -57.4, 3),
  across(-16, -3.6, -62), across(3.6, 16, -62),
  // 6. The lane home.
  along(-3.6, -62, -76), along(3.6, -62, -76), { kind: 'gantry', x: FINISH.x, z: FINISH.z, w: 7, d: 0.4, h: 3.7, text: 'FINISH' },
  // All round it.
  ...[-19.7, 19.7].flatMap((x) => [60, 20, -20, -60].map((z) => fence(x, z, 0.12, 40))), fence(0, 79.7, 39.4, 0.12), fence(0, -79.7, 39.4, 0.12),
  // Dry scrub in the strips nobody runs through, and past the fence.
  ...[72, 64, 44, 33, 12, -2, -11, -21, -34, -47, -59, -70].flatMap((z, i) => [-1, 1].map((s): Prop => ({ kind: 'scrub', x: s * (i % 3 === 1 ? 22.5 : 18) + ((i * 7) % 5) * 0.3 - 0.6, z: z + s * 1.7, w: 1.3 + (i % 3) * 0.4, d: 1.4, h: 0.6 }))),
  ...[[-9, 2], [11, -2], [-11, -7], [12.5, -9], [-3, -28.4], [-12, -27], [4.5, -29], [-9, -66], [9, -70], [-13, -72], [13, -65]].map(([x, z]): Prop => ({ kind: 'scrub', x: x!, z: z!, w: 1.7, d: 1.4, h: 0.6 })),
  { kind: 'tank', x: 27, z: 44, w: 5, d: 5, h: 7, scenery: true }, { kind: 'tank', x: -27, z: -14, w: 5, d: 5, h: 7, scenery: true },
  ...[[-38, 70, 26, 34, 7], [-36, 34, 22, 36, 9], [-40, 0, 26, 40, 11], [-37, -38, 24, 36, 8], [-38, -76, 28, 40, 12], [38, 74, 26, 30, 8], [40, 30, 24, 40, 11], [37, -6, 22, 34, 8], [40, -44, 28, 44, 12], [36, -84, 26, 34, 9], [-12, -100, 40, 24, 9], [16, -102, 36, 24, 11]].map(([x, z, w, d, h]) => hill(x!, z!, w!, d!, h!)),
];

export const training: Level = {
  name: 'Camp Pendleton',
  half: { x: 20, z: 80 }, open: true, apron: { x0: -52, x1: 52, z0: -104, z1: 104 }, beyond: 0xa8946a,
  playerSpawn: places.start,
  caches: [{ x: 16, z: 61 }, { x: 11, z: 31 }, { x: 5.2, z: 9.4 }],
  overheads: [WIRE, CRAWL], keepClear: [WIRE, CRAWL], boards,
  slabs: [
    { x: 0, z: 0, w: 40, d: 160, kind: 'dirt' },
    { x: 0, z: 74, w: 40, d: 12, kind: 'alley' }, { x: 1, z: 69, w: 27, d: 3.2, kind: 'path' }, { x: 10, z: 59.4, w: 13, d: 3.4, kind: 'deck' },
    { x: -5, z: -18, w: 22, d: 12, kind: 'lot' }, { x: 10, z: -18, w: 12, d: 12, kind: 'lot' }, { x: 0, z: -69, w: 7, d: 14, kind: 'path' },
  ],
  paint: [
    { x: 1, z: 67.5, w: 27, d: 0.14, color: WHITE }, { x: 1, z: 70.5, w: 27, d: 0.14, color: WHITE }, { x: 1, z: 69, w: 16, d: 1.3, color: 'rgba(240,236,222,.45)', text: 'S P R I N T' },
    ...mark(places.walk, '1'), ...mark(places.sprint, '2'), ...mark(places.line, '3'), ...mark(places.wire, '4'), ...mark(places.team, '5'), ...mark(places.hold, '6'),
    { x: START.x, z: START.z, w: 11.6, d: 0.35, color: WHITE },
    ...Array.from({ length: 28 }, (_, i): Paint => ({ x: -3.25 + (i % 14) * 0.5, z: FINISH.z + (i < 14 ? 0.25 : -0.25), w: 0.5, d: 0.5, color: (i + (i < 14 ? 0 : 1)) % 2 ? WHITE : 'rgba(34,34,32,.85)' })),
    // Arrows on the floor, so the way on is never in doubt.
    ...([[-3.8, -11, 0], [5, -21.3, Math.PI / 2], [12.5, -23, 0], [6, -40.6, -Math.PI / 2], [-13, -42, 0], [-6, -48.6, 0.6], [-5.6, -54.6, 0.7], [0, -61, 0]] as const).flatMap(([x, z, a]): Paint[] => [-1, 1].map((s) => ({ x: x - s * 0.34 * Math.cos(a), z: z - s * 0.34 * Math.sin(a), w: 0.24, d: 1.1, turn: a + s * 0.75, color: 'rgba(240,236,222,.75)' }))),
  ],
  streetLines: [],
  props,
};
