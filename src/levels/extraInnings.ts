import type { Vec2 } from '../core/math';
import { barrier, barrierNS, car, palm, planter } from './pieces';
import type { Level, Paint, Post, Prop, Zone } from './types';

/**
 * Mission 3, Extra Innings. The ballpark in the hills north of downtown, 84 x 240 m, played from south (+z) to north.
 * It keeps the order of the real one: car park, gates behind home plate, concourse, the clubhouse level below the seats,
 * the visitors' dugout on the first-base side, the diamond with centre field to the north, and the pavilions beyond the wall.
 * Names, signs and players are our own.
 */

const north = Math.PI, east = Math.PI / 2, west = -Math.PI / 2;
const BLUE = 0x2f5f9e, CREAM = 0xd8d0bd;

interface Rect { x0: number; x1: number; z0: number; z1: number }
const rect = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });

/** Every space someone can stand in under the seats. Whatever is left over is solid. */
const ROOMS = {
  gate: rect(-5, 5, 81.6, 82), concourse: rect(-27, 27, 63.6, 81.6),
  officeDoor: rect(-14, -12, 63.2, 63.6), office: rect(-20, -6, 50.4, 63.2), officeExit: rect(-10.2, -7.8, 50, 50.4),
  hall: rect(-26, 8, 36, 50),
  cageDoor: rect(8, 8.4, 41, 43), cage: rect(8.4, 28, 34.4, 50), cageExit: rect(22.6, 25.4, 34, 34.4),
  tunnel: rect(-6, 30, 27.6, 34),
  lockerDoor: rect(8, 10, 27.2, 27.6), locker: rect(0, 20, 9, 27.2),
  showerDoor: rect(-0.4, 0, 11.2, 13.6), shower: rect(-10.4, -0.4, 10, 19),
  ramp: rect(15.6, 18.4, 0, 9),
};

/** The solid left between the rooms, as few blocks as it takes. */
function carve(out: Rect, holes: Rect[]): Rect[] {
  const cuts = (a: 'x0' | 'z0', b: 'x1' | 'z1', from: number, to: number) => [...new Set([from, to, ...holes.flatMap((h) => [h[a], h[b]])])].filter((v) => v >= from && v <= to).sort((p, q) => p - q);
  const xs = cuts('x0', 'x1', out.x0, out.x1), zs = cuts('z0', 'z1', out.z0, out.z1), done: Rect[] = [];
  let open: Rect[] = [];
  for (let j = 0; j < zs.length - 1; j++) {
    const z0 = zs[j]!, z1 = zs[j + 1]!, runs: Rect[] = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const x = (xs[i]! + xs[i + 1]!) / 2, z = (z0 + z1) / 2;
      if (holes.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1)) continue;
      const last = runs.at(-1);
      if (last && last.x1 === xs[i]) last.x1 = xs[i + 1]!; else runs.push(rect(xs[i]!, xs[i + 1]!, z0, z1));
    }
    // A run as wide as the one before it only makes that one deeper.
    const next = runs.map((r) => { const same = open.find((o) => o.x0 === r.x0 && o.x1 === r.x1); if (!same) return r; same.z1 = r.z1; return same; });
    done.push(...open.filter((o) => !next.includes(o)));
    open = next;
  }
  return [...done, ...open];
}
const solid = (r: Rect, h: number, color: number): Prop => ({ kind: 'mass', x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, h, color });
const thing = (kind: Prop['kind'], x: number, z: number, w: number, d: number, h: number, more: Partial<Prop> = {}): Prop => ({ kind, x, z, w, d, h, ...more });
const scenery = (kind: Prop['kind'], x: number, z: number, w: number, d: number, h: number, more: Partial<Prop> = {}): Prop => ({ ...thing(kind, x, z, w, d, h, more), scenery: true });
const poster = (who: number, x: number, z: number): Prop => scenery('poster', x, z + 0.05, 1.7, 0.08, 2.1, { text: String(who) });
const sign = (text: string, x: number, z: number, w: number, y = 1.75): Prop => scenery('banner', x, z + 0.06, w, 0.1, 0.62, { text, y });

/* ---------- the field, at four fifths of its real size near the plate and less toward the wall ---------- */
/** On-deck circle on the first-base side. */
const DECK: Vec2 = { x: 9.2, z: -5.6 };
const HOME: Vec2 = { x: 0, z: -8 }, LEG = 15.5, MOUND: Vec2 = { x: 0, z: -22.7 }, HALF = 42;
/** The outfield wall, corner by corner from the right-field line to centre. The other side mirrors it. */
const WALL: [number, number][] = [[42, -48], [28, -68], [12, -77], [0, -78.5]];
const wallAt = (x: number): number => { const a = Math.abs(x); for (let i = 0; i < WALL.length - 1; i++) { const [x1, z1] = WALL[i]!, [x0, z0] = WALL[i + 1]!; if (a <= x1 && a >= x0) return z0 + ((a - x0) / (x1 - x0)) * (z1 - z0); } return WALL[0]![1]; };
/** Steps that follow the slanted wall, because everything solid lies square to the map. */
const outfield = (): Prop[] => Array.from({ length: 28 }, (_, i): Prop => { const x = -HALF + 1.5 + i * 3, z = wallAt(x); return thing('block', x, (z - 120) / 2, 3, z + 120, 2.4); });

/**
 * The seats and both dugouts follow the foul lines. On the first-base side `x + z` says how far out a spot is from the line,
 * and `x - z` how far along it. The third-base side mirrors it.
 */
export const LINE = {
  /** The front of the seats, the back of the dugout behind it, and its two ends. */
  front: 8, back: 13.2, from: 19, to: 39,
  /** Ways through the railing, and how thick it is. */
  gaps: [[24, 27.5], [33, 36.5]] as const, rail: 0.7,
};
/** The bench stands against the back wall, so nobody walks there. */
const BENCH = 0.8;
const rails = (): [number, number][] => { const ends = [LINE.from, ...LINE.gaps.flat(), LINE.to]; return [0, 2, 4].map((i) => [ends[i]!, ends[i + 1]!]); };
const foulSide = (s: 1 | -1): Prop[] => {
  const out: Prop[] = [], { front, back, from, to, rail } = LINE;
  const shut = (x: number, z: number) => x + z > front && !(x + z < back - BENCH && x - z > from && x - z < to) && !(s > 0 && x > ROOMS.ramp.x0 && x < ROOMS.ramp.x1 && x + z > back - BENCH - 1 && x - z < to);
  // Only the dugout itself needs fine steps, and only one of them leads anywhere.
  const near = s > 0 ? 0.5 : 1, top = -(to - front) / 2 - 1;
  for (let z = 0; z > -34;) {
    const d = z > top ? near : 2, mid = z - d / 2;
    let start: number | null = null;
    for (let x = 0.125; x < HALF + 0.25; x += 0.25) {
      const on = x < HALF && shut(x, mid);
      if (on && start === null) start = x - 0.125;
      if (!on && start !== null) { const end = x - 0.125; out.push(thing('block', (s * (start + end)) / 2, mid, end - start, d, 2.4)); start = null; }
    }
    z -= d;
  }
  for (const [a, b] of rails()) { const n = Math.round((b - a) / 2 / near); for (let i = 0; i < n; i++) { const t = a + ((i + 0.5) * (b - a)) / n, o = front + rail / 2; out.push(thing('block', (s * (o + t)) / 2, (o - t) / 2, rail, (b - a) / 2 / n, 0.95)); } }
  return out;
};

const turf = 'rgb(122,140,80)', clay = 'rgb(168,112,74)', chalk = 'rgba(244,240,228,.92)', Q = Math.PI / 4;
const diamond = (): Paint[] => {
  const along = (s: number, d: number, off = 0) => ({ x: HOME.x + (s * (d + off)) / Math.SQRT2, z: HOME.z + (-d + off) / Math.SQRT2 });
  const box = (x: number, z: number, w: number, d: number, color: string, turn = 0): Paint => ({ x, z, w, d, color, turn, to: 0 }), disc = (x: number, z: number, r: number, color: string): Paint => ({ x, z, w: r * 2, d: r * 2, color, round: true, to: 0 });
  const out: Paint[] = [disc(0, HOME.z - LEG, 22.5, clay)];
  // Outside the lines it is grass again.
  for (const s of [-1, 1]) { const c = along(s, 30, 16.6); out.push(box(c.x, c.z, 92, 30, turf, -s * Q)); }
  // The track in front of the seats, the dugout floors, and a circle for whoever bats next.
  const line = (s: number, o: number, t: number, wide: number, deep: number, color: string) => box((s * (o + t)) / 2, (o - t) / 2, wide, deep, color, -s * Q);
  for (const s of [-1, 1]) {
    out.push(line(s, LINE.front - 1.2, 45, 54, 1.7, clay), line(s, (LINE.front + LINE.back) / 2, (LINE.from + LINE.to) / 2, (LINE.to - LINE.from) / Math.SQRT2, (LINE.back - LINE.front) / Math.SQRT2, 'rgb(150,146,136)'));
    out.push(disc(s * DECK.x, DECK.z, 1.25, chalk), disc(s * DECK.x, DECK.z, 1.1, clay), disc(s * DECK.x, DECK.z, 0.42, 'rgb(47,95,158)'));
  }
  out.push(box(17, -2.6, 2.8, 5.2, 'rgb(150,146,136)'));
  const inner = LEG * Math.SQRT2;
  out.push(box(0, HOME.z - LEG, inner - 2.4, inner - 2.4, turf, Q), disc(HOME.x, HOME.z, 3.9, clay), disc(MOUND.x, MOUND.z, 2.9, clay), box(MOUND.x, MOUND.z, 0.9, 0.24, chalk));
  for (const [x, z] of [[LEG, HOME.z - LEG], [-LEG, HOME.z - LEG], [0, HOME.z - LEG * 2]] as const) out.push(disc(x, z, 2.7, clay));
  for (const s of [-1, 1]) { const c = along(s, 30); out.push(box(c.x, c.z, 58, 0.16, chalk, -s * Q)); out.push(box(s * 1.25, HOME.z, 0.12, 2.6, chalk), box(s * 2.55, HOME.z, 0.12, 2.6, chalk), box(s * 1.9, HOME.z - 1.3, 1.4, 0.12, chalk), box(s * 1.9, HOME.z + 1.3, 1.4, 0.12, chalk)); }
  for (const [x, z] of [[LEG, HOME.z - LEG], [-LEG, HOME.z - LEG], [0, HOME.z - LEG * 2]] as const) out.push(box(x, z, 0.75, 0.75, '#f6f2e6', Q));
  out.push(box(0, HOME.z, 0.6, 0.6, '#f6f2e6', Q), { x: 0, z: -2.1, w: 11.8, d: 3.5, color: 'rgba(244,240,228,.5)', text: 'AVOIDERS' });
  return out;
};

/* ---------- the car park ---------- */
const CARS = [0x7c625a, 0x8d8a7c, 0x7a8f8b, 0x94866c, 0x6f7a62, 0x5f6f86, 0xa79c8c];
const parked = (z: number, xs: number[]): Prop[] => xs.map((x, i) => car(x, z, CARS[(Math.abs(Math.round(x * 3 + z)) + i) % CARS.length]!));
const stallLines = (z: number): Paint[] => [-1, 1].flatMap((s) => Array.from({ length: 12 }, (_, i) => ({ x: s * (8.4 + i * 2.9), z, w: 0.12, d: 5, color: 'rgba(238,232,214,.55)' })));

const props: Prop[] = [
  /* 1. the lot, z 120 to 82 */
  ...parked(146, [-15.6, -12.7, 9.8, 18.5]), ...parked(133, [-21.4, -9.9, 12.7, 15.6]),
  ...parked(114.5, [-27.2, -18.5, -12.7, 12.7, 21.4, 30.1]), ...parked(107, [-30.1, -21.4, -9.9, 9.9, 18.5, 27.2]),
  ...parked(97, [-27.2, -15.6, -12.7, 9.9, 15.6, 30.1]),
  { kind: 'bus', x: -14.5, z: 89.6, w: 11.6, d: 2.6, h: 3.1 }, { kind: 'wreck', x: 5.2, z: 101.6, w: 1.8, d: 4.3, h: 0.95 },
  barrier(-4.4, 104), barrier(1.2, 98.4, 2.6), barrier(-6.2, 93.4, 2.6), barrier(6.6, 92.2, 2.6), barrier(-1, 89.2, 2.6), barrierNS(11.6, 88.6), planter(16, 86.4, 3, 1), planter(-7.2, 85.6, 2.4, 1), planter(7.2, 85.6, 2.4, 1), planter(24, 86.4, 3, 1), planter(-25, 86.4, 3, 1),
  thing('tent', 20, 91.4, 3, 3, 2.6), { kind: 'crate', x: 30, z: 89, w: 1.4, d: 1.4, h: 1 },
  ...[-36, -29, 29, 36].flatMap((x) => [palm(x, 84.4), palm(x, 102)]), palm(-20, 84.4), palm(20, 84.4), palm(-11, 84), palm(11, 84), palm(-36, 120), palm(36, 120), palm(-8, 137), palm(9, 127),
  scenery('facade', 0, 82.2, 84, 0.4, 3.6, { text: 'AVOIDERS STADIUM' }),

  /* under the seats */
  ...carve(rect(-HALF, HALF, 0, 82), Object.values(ROOMS)).map((r) => solid(r, 2.4, r.z1 > 62 ? CREAM : r.z1 > 34 ? 0xcfc6b4 : 0xbfc3c0)),

  /* 2. the concourse, z 81.6 to 63.6 */
  ...[-3.75, -1.25, 1.25, 3.75].map((x) => thing('turnstile', x, 79.6, 0.5, 1.5, 1.05)),
  thing('kiosk', -22.4, 65.1, 6, 1, 1.05, { color: 0xb8574a }), sign('AVOIDER DOGS', -22.4, 63.6, 5.4),
  thing('kiosk', -3, 65.1, 5, 1, 1.05, { color: 0xd0a04a }), sign('NACHOS', -3, 63.6, 3.6),
  thing('kiosk', 7, 65.1, 5, 1, 1.05, { color: 0x3f7a78 }), sign('LEMONADE', 7, 63.6, 4.2),
  thing('kiosk', 19, 65.1, 8, 1, 1.05, { color: BLUE }), sign('TEAM STORE', 19, 63.6, 5),
  ...[-18, -7, 7, 18].map((x) => thing('pillar', x, 72.4, 1, 1, 2.4)),
  ...([[-21.5, 76.6], [-12.4, 77.8], [-13.4, 69.6], [-2.4, 74], [2.8, 69.6], [12, 76.4], [12.8, 69.4], [22.6, 74.6]] as const).map(([x, z]) => thing('table', x, z, 1.7, 1.3, 0.9)),
  { kind: 'crate', x: 23.4, z: 69, w: 1.6, d: 1, h: 1 }, { kind: 'crate', x: -23.4, z: 70.6, w: 1, d: 1.6, h: 1 },
  poster(0, 1.8, 63.6), poster(1, 12.4, 63.6), poster(4, 25, 63.6), poster(5, -8, 63.6),

  /* 3. breach one: the security office */
  thing('desk', -16, 59, 2.6, 1, 0.9), thing('desk', -9.6, 57.4, 1, 2.6, 0.9), thing('desk', -14.2, 53.6, 3, 1, 0.9), thing('lockers', -19.5, 55, 0.8, 5, 1.9), thing('lockers', -6.5, 60.6, 0.8, 3.4, 1.9), { kind: 'crate', x: -18.6, z: 51.4, w: 1, d: 1, h: 0.9 },
  sign('SECURITY', -15.6, 50.4, 3.4),

  /* 4. the trophy hall */
  ...([[-21, 46], [-15.4, 43], [-9.6, 45.4], [-4, 42.6], [1.4, 45.6], [-20.6, 39.6], [-10.4, 39.4], [0.6, 39.4]] as const).map(([x, z], i) => thing('case', x, z, 2.5, 1, 1, { text: String(i) })),
  ...([1, 0, 2, 3, 4, 5, 6, 7] as const).map((who, i) => poster(who, -23.6 + i * 3.9, 36)),
  thing('pillar', -25, 43, 1, 1, 2.4), thing('pillar', -20.4, 49, 1, 1, 2.4),

  /* 5. breach two: the indoor batting cage */
  thing('netting', 18, 46.6, 13, 0.14, 2.3), thing('netting', 19.3, 42.2, 10.2, 0.14, 2.3), thing('netting', 18, 38, 9, 0.14, 2.3), thing('pitcher', 25.2, 44.2, 1.2, 1.2, 1.3), thing('pitcher', 25.2, 40.2, 1.2, 1.2, 1.3),
  { kind: 'crate', x: 15.2, z: 43.6, w: 1, d: 1.6, h: 0.95 }, { kind: 'crate', x: 19.6, z: 40.6, w: 1.6, d: 1, h: 0.95 }, { kind: 'crate', x: 14, z: 36.2, w: 2, d: 1, h: 0.95 }, { kind: 'crate', x: 12.4, z: 48.4, w: 2, d: 1, h: 0.95 }, { kind: 'crate', x: 21.6, z: 48.6, w: 1.4, d: 1, h: 0.95 },
  sign('BATTING CAGE', 15.4, 34.4, 5),

  /* 6. the service tunnel */
  { kind: 'crate', x: 18.6, z: 30, w: 1.2, d: 2, h: 0.95 }, { kind: 'crate', x: 14.4, z: 32.8, w: 2.2, d: 1, h: 0.95 }, { kind: 'crate', x: 3.6, z: 30.4, w: 1.2, d: 2, h: 0.95 }, { kind: 'crate', x: -1, z: 32.4, w: 1.6, d: 1.2, h: 0.95 }, { kind: 'crate', x: 25, z: 28.6, w: 1.6, d: 1, h: 0.95 }, thing('lockers', -5.3, 29.4, 0.9, 2.6, 1.9),
  sign('VISITORS', 13.8, 27.6, 3.8),

  /* 7. breach three: the visitors' locker room */
  thing('lockers', 0.5, 20.6, 1, 11, 2), thing('lockers', 19.5, 21, 1, 11, 2), thing('lockers', 5.4, 9.5, 8, 1, 2),
  thing('settle', 5, 22.4, 0.7, 4, 0.5), thing('settle', 15, 22.4, 0.7, 4, 0.5),
  // What it has dragged together to hide behind.
  thing('lockers', 4.6, 15.6, 4.4, 1, 0.95, { text: 'down' }), thing('lockers', 14, 15, 4.4, 1, 0.95, { text: 'down' }), { kind: 'crate', x: 9.4, z: 13.4, w: 1.8, d: 1, h: 0.95 }, { kind: 'crate', x: 17.9, z: 18.6, w: 1, d: 1.4, h: 0.95 }, { kind: 'crate', x: 1.9, z: 18.8, w: 1, d: 1.4, h: 0.95 },

  // The showers, through the west wall.
  ...[-9.4, -7.6, -5.8, -4].map((x) => scenery('shower', x, 10.04, 1.7, 0.08, 1.9)), ...[-8.5, -6.7, -4.9, -3.1].map((x) => thing('tilewall', x, 10.65, 0.14, 1.3, 1.35)),
  thing('tilewall', -6.7, 15, 5.2, 0.3, 1.5), ...[-8.4, -6.7, -5].map((x) => scenery('shower', x, 15.2, 1.6, 0.08, 1.5, { text: 'low' })),
  thing('settle', -6.6, 18, 4, 0.6, 0.5), { kind: 'crate', x: -1.5, z: 17.8, w: 1.2, d: 1, h: 0.95 }, sign('SHOWERS', -1.75, 10, 2.3),

  /* 8. the dugouts and the field */
  ...foulSide(1), ...foulSide(-1), scenery('seating', 0, 0, 1, 1, 1.1),
  ...[-1, 1].map((s) => scenery('dugout', (s * (LINE.front + (LINE.from + LINE.to) / 2)) / 2, (LINE.front - (LINE.from + LINE.to) / 2) / 2, (LINE.to - LINE.from) / Math.SQRT2, (LINE.back - LINE.front) / Math.SQRT2, 0.95, { turn: s * Q })),
  ...outfield(),
  { kind: 'rubble', x: -9.4, z: -14, w: 3, d: 2, h: 1 }, { kind: 'rubble', x: 11, z: -17.4, w: 2.6, d: 1.8, h: 0.95 }, { kind: 'rubble', x: -7.6, z: -30.6, w: 2.6, d: 1.8, h: 0.95 }, { kind: 'rubble', x: 8.8, z: -31.4, w: 2.8, d: 1.8, h: 0.95 },
  barrier(-16, -40, 2.8), barrier(16.6, -42, 2.8), barrier(-20, -56, 2.8), barrier(20.4, -57, 2.8), barrier(-4.8, -47.4, 2.8), barrier(6.4, -49, 2.8), { kind: 'crate', x: 0.6, z: -44.2, w: 1.6, d: 1, h: 0.95 }, barrier(3, -71.6, 2.8), barrier(-9, -70.6, 2.8),
  thing('beacon', MOUND.x, MOUND.z, 1.5, 1.5, 3.4),
  // Seats all round, the pavilions past the wall, and the two boards over them.
  ...[-1, 1].flatMap((s): Prop[] => [
    scenery('stands', s * 51, -45, 22, 16, 6, { turn: s * (Math.PI / 2) }),
    scenery('pavilion', s * 39.6, -66.6, 24, 11, 4.6, { turn: s * 0.96 }), scenery('pavilion', s * 22.6, -81, 21, 11, 4.6, { turn: s * 0.51 }),
    scenery('board', s * 25, -95, 15, 1, 8, { turn: s * 0.35, y: 6, text: s < 0 ? 'AVOIDERS|0' : 'VISITORS|0' }),
    ...WALL.slice(0, -1).map(([x1, z1], i): Prop => { const [x0, z0] = WALL[i + 1]!; return scenery('outwall', (s * (x0 + x1)) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) + 0.2, 0.4, 2.4, { turn: s * Math.atan2(z1 - z0, x1 - x0), text: i === 0 ? '330' : i === 1 ? '375' : '395' }); }),
  ]),
  ...[-34, -16, 0, 16, 34].map((x): Prop => ({ ...palm(x, -99), scenery: true })),
];

/** Rooms nobody can see into until a door opens or someone looks round the corner. */
const zone = (id: string, r: Rect, from: Vec2[]): Zone => ({ id, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, from });
const zones: Zone[] = [
  zone('concourse', ROOMS.concourse, [{ x: 0, z: 81.8 }, { x: -2.5, z: 81.8 }, { x: 2.5, z: 81.8 }]),
  zone('office', ROOMS.office, []), zone('hall', ROOMS.hall, [{ x: -9, z: 50.2 }]),
  zone('cage', ROOMS.cage, []), zone('tunnel', ROOMS.tunnel, [{ x: 24, z: 34.2 }]),
  zone('locker', ROOMS.locker, []), zone('shower', ROOMS.shower, [{ x: -0.1, z: 12.4 }]),
];

export const extraInnings: Level = {
  name: 'Extra Innings',
  half: { x: HALF, z: 120 },
  roadIn: { x: 2, w: 12, length: 40 },
  open: true,
  playerSpawn: { x: 1, z: 117.4, yaw: north },
  caches: [{ x: 25.6, z: 79.8 }, { x: -24.4, z: 37.4 }, { x: 28.6, z: 32.6 }, { x: 23.4, z: -12.2 }],
  keepClear: [{ x: -3.2, z: -60, w: 13.4, d: 3.4, h: 0.5 }],
  doors: [
    { x: -13, z: 63.4, w: 2, into: 'n', zone: 'office' }, { x: 8.2, z: 42, w: 2, into: 'e', zone: 'cage' }, { x: 9, z: 27.4, w: 2, into: 'n', zone: 'locker' },
    { x: 17, z: 8.8, w: 2.8, into: 'n', sealed: true },
  ],
  zones,
  slabs: [
    { x: 0, z: 121, w: 84, d: 78, kind: 'lot' }, { x: 2, z: 124, w: 12, d: 76, kind: 'road' }, { x: 0, z: 84.6, w: 84, d: 5.4, kind: 'deck' },
    { x: 0, z: 41, w: 84, d: 82, kind: 'alley' }, { x: 0, z: 72.6, w: 54.6, d: 18.8, kind: 'deck' }, { x: -13, z: 56.8, w: 14.4, d: 13.2, kind: 'floor' }, { x: -9, z: 43, w: 34.4, d: 14.4, kind: 'carpet' },
    { x: 18.2, z: 42.2, w: 20, d: 16, kind: 'grass', bands: 40 }, { x: 10, z: 18, w: 20.4, d: 18.8, kind: 'carpet' }, { x: -5.4, z: 14.5, w: 10.4, d: 9.4, kind: 'floor' },
    { x: 0, z: -60, w: 84, d: 120, kind: 'grass', bands: 5.25 },
  ],
  paint: [
    ...[146, 133, 114.5, 107, 97].flatMap(stallLines),
    { x: 0, z: 86, w: 11.5, d: 3, color: 'rgba(47,95,158,.85)', text: 'WELCOME TO AVOIDERS' },
    { x: -9, z: 48.2, w: 9, d: 1.5, color: 'rgba(216,208,189,.5)', text: 'HALL OF NEAR MISSES' },
    { x: 9, z: 20, w: 7, d: 1.7, color: 'rgba(216,208,189,.35)', text: 'VISITORS' },
    { x: -5.4, z: 14.5, w: 10, d: 9, color: 'rgba(196,216,218,.62)' },
    // A plate and two lines in every lane of the cage.
    ...[36.2, 40.1, 44.4, 48.2].flatMap((z): Paint[] => [{ x: 12.2, z, w: 0.5, d: 0.5, color: '#f6f2e6' }, ...[-0.8, 0.8].map((o): Paint => ({ x: 12.2, z: z + o, w: 1.8, d: 0.1, color: 'rgba(244,240,228,.8)' }))]),
    ...diamond(),
  ],
  streetLines: [{ x: 2, z0: 104, z1: 159 }],
  props,
};

const at = (x: number, z: number, yaw: number): Post => ({ x, z, yaw });
/** Where things happen. */
export const places = {
  start: extraInnings.playerSpawn as Post,
  ride: { from: { x: 2, z: 157 }, stop: { x: 2, z: 115.6 }, yaw: north },
  /** The lot: one team by the burned car, one at the gates. */
  lot: [at(-2.6, 101.4, 0.2), at(3.2, 100.6, 0), at(0.4, 99.6, 0)], gate: [at(-6.4, 84.2, 0), at(0.6, 84, 0), at(7.4, 84.4, 0), at(-2.8, 82.8, 0)],
  lotCentre: { x: 1, z: 101 } as Vec2, gateCentre: { x: 0, z: 84.6 } as Vec2,
  /** Halls: who stands there when somebody first looks in, and who turns up once it gets loud. */
  concourse: { first: [at(-4, 71, 0), at(4.6, 71.2, 0), at(-14.6, 73.4, 0.9), at(0.4, 68.6, 0)], late: [at(21, 66.8, -0.8), at(25, 71, west), at(23.4, 67.9, -1)] },
  hall: { first: [at(-15.6, 41.4, 0.4), at(-4, 40.8, 0), at(1.8, 44, -0.6), at(-9.6, 38.1, 0)], late: [at(-23.6, 44, east), at(5.6, 38, -0.8), at(-22.5, 39, 0.9)] },
  tunnel: { first: [at(16.8, 29.4, 1), at(12.6, 31.6, east), at(5.1, 29, east), at(9.4, 29.6, east)], late: [at(-3, 31, east), at(-3.6, 29.2, east)] },
  /** What might be behind each door. Nobody knows which until it opens. */
  rooms: {
    office: [
      [at(-16, 57.8, 0), at(-10.6, 55.8, 0.2), at(-13.6, 52.2, 0), at(-8.2, 59.8, -1)],
      [at(-18.4, 60.6, east), at(-8, 54.6, -0.5), at(-15, 52, 0.2), at(-10.8, 59.6, -0.9), at(-12.6, 55.6, 0)],
      [at(-13, 56.4, 0), at(-8, 59, west), at(-18.2, 53, 0.6), at(-17.8, 59.6, 1)],
    ],
    cage: [
      [at(16.6, 43.8, west), at(21, 40.9, west), at(13, 37.6, -0.8), at(23.6, 47.8, west), at(18.4, 37, west)],
      [at(13.4, 46, -2), at(18.6, 43.3, west), at(26.4, 42.4, west), at(21, 39.4, west), at(12.4, 38, -0.6)],
      [at(11.2, 37, -0.4), at(11.4, 47.2, -2.6), at(23.4, 43.3, west), at(20, 36, west), at(17.4, 44.6, west)],
    ],
    /** The guards. The commander stands at `throne`. */
    locker: [
      [at(3, 20.4, 0.6), at(17, 21.6, -0.6), at(13.4, 13.4, 0), at(5.3, 14.5, 0.2)],
      [at(6.8, 20, 0.2), at(17.6, 24, -1.2), at(-5.4, 12.8, east), at(13.7, 13.9, -0.2)],
      [at(2, 24, 1.2), at(12.6, 18.4, -0.3), at(17.6, 16.6, -0.5), at(6, 14.4, 0.2)],
    ],
  } as Record<'office' | 'cage' | 'locker', Post[][]>,
  throne: at(9.4, 11.6, 0),
  /** Breach objectives: where to stand to look at each door. */
  doors: [{ x: -13, z: 67 }, { x: 4.4, z: 42 }, { x: 9, z: 30.6 }] as Vec2[],
  /** The far side of each room, as the way on. */
  exits: [{ x: -9, z: 51 }, { x: 24, z: 35.4 }, { x: 17, z: 10 }] as Vec2[],
  dugout: { x: 18.6, z: -8.2 } as Vec2,
  mound: MOUND,
  guards: [at(-4.4, -19.4, 0.5), at(4.6, -20, 0.4), at(8.8, -30, 0.6), at(-7.4, -29, 0.6), at(0.4, -27.6, 0.4), at(5.4, -26.4, 0.5)],
  /** Well away from the mound before it goes up. */
  away: { x: 0, z: -37 } as Vec2,
  entries: [{ x: -36, z: -46 }, { x: 36, z: -46 }, { x: -26, z: -66 }, { x: 26, z: -66 }, { x: -21, z: -10.8 }, { x: 21, z: -10.8 }] as Vec2[],
  pad: at(0, -60, east), landing: { x: 0, z: -55 } as Vec2, farewell: { x: 0, z: -66 } as Vec2,
  resume: { concourse: at(0, 84.2, north), hall: at(-9, 52.4, north), tunnel: at(24, 37, north), field: at(17, 6, north) } as Record<'concourse' | 'hall' | 'tunnel' | 'field', Post>,
};
