"""Builds the helicopter in Blender: a skinned fuselage, glass, two rotors, one baked paint texture, and the file the game loads.

    pip install bpy==5.3.1        (Python 3.13)
    python art/huey.py            writes art/huey.blend and src/assets/huey.glb
    python art/huey.py --look     also renders pictures into the temp folder

Everything is modelled here from plain shapes and cross-sections. No markings, badges or scanned parts.
Where people sit and stand is set in src/data/mission.json: the cabin floor is at 0.95, the doorway runs from -2.4 to 1.0.
"""
import math, os, sys, tempfile
import bpy, bmesh
from mathutils import Matrix, Vector
from kit import scene, parts, srgb, at, finish, box, slab, rod, ball, lathe, cut, loft, keep

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, '..', 'src', 'assets', 'huey.glb')
SIZE = 1024

SKIN_, PANEL, DARK = srgb(0x5d6244, 0.7), srgb(0x525739, 0.7), srgb(0x2c2e27, 0.4)
STEEL, BLACK, SOOT = srgb(0x77786f, 0.5), srgb(0x191a18, 0.1), srgb(0x201e1b, 0.1)
LINING, WEB, CAMO = srgb(0x8b8a74, 0.2), srgb(0x857a58, 0.2), srgb(0xa9956f, 0.1)
FACE, HELMET, RED, LAMP = srgb(0x9a6a48, 0), srgb(0x4d5138, 0.1), srgb(0x7a2a20, 0.1), srgb(0xd2d4ca, 0.1)
WHITE = srgb(0xd8d4c6, 0.3)

FLOOR, SILL, LINTEL, AFT, FORE = 0.95, 0.95, 2.34, -2.42, 1.0

def place(o, *steps):
    """Moves the shape itself, so it still lands right when the parts are joined."""
    m = Matrix.Identity(4)
    for step in steps: m = m @ step
    o.data.transform(m)

# ---------- the fuselage: one skin from the nose to the end of the tail boom ----------
HULL = [
    (3.24, 1.22, 1.04, 0.10, 2.0), (3.20, 1.34, 0.92, 0.27, 2.1), (3.08, 1.46, 0.79, 0.50, 2.2), (2.88, 1.56, 0.69, 0.72, 2.3), (2.58, 1.68, 0.61, 0.93, 2.5),
    (2.30, 1.90, 0.57, 1.05, 2.7), (1.95, 2.18, 0.55, 1.13, 2.9), (1.55, 2.44, 0.55, 1.17, 3.2), (1.15, 2.57, 0.55, 1.19, 3.6), (0.7, 2.61, 0.55, 1.2, 4.0),
    (-1.0, 2.61, 0.55, 1.2, 4.0), (-2.5, 2.58, 0.56, 1.19, 3.8), (-2.95, 2.55, 0.64, 1.12, 3.4), (-3.35, 2.52, 0.82, 0.97, 3.0), (-3.8, 2.48, 1.08, 0.75, 2.6),
    (-4.3, 2.44, 1.33, 0.55, 2.4), (-4.9, 2.42, 1.53, 0.42, 2.3), (-6.0, 2.41, 1.68, 0.34, 2.3), (-7.4, 2.42, 1.84, 0.265, 2.3), (-8.55, 2.46, 1.98, 0.2, 2.3), (-8.9, 2.46, 2.08, 0.12, 2.2),
]
hull = loft('body', SKIN_, HULL, 28)
# Hollow from the bulkhead to the pedals, so the doors are real openings and the glass has a cockpit behind it.
room = [(f, min(top - 0.1, LINTEL + 0.08), FLOOR, half - 0.07, n) for f, top, bottom, half, n in HULL if -2.5 <= f <= 2.6]
room[0] = (2.5, 1.55, FLOOR, 0.8, 2.6)
room[-1] = (AFT, LINTEL + 0.08, FLOOR, 1.12, 4)
cut(hull, loft('tool', LINING, room, 28))
for s in (-1, 1): cut(hull, box('tool', LINING, (0.6, LINTEL - SILL, FORE - AFT), (s * 1.2, (LINTEL + SILL) / 2, (FORE + AFT) / 2), 0))

# ---------- windows: the same opening is cut from the skin and filled with a pane ----------
def window(make):
    cut(hull, make())
    pane = loft('glass', BLACK, [x for x in HULL if x[0] > 0.6], 28, grow=-0.02)
    keep(pane, make())
def prism(points, s0, s1):
    """A side view pulled across: for anything seen from the side."""
    return slab('tool', BLACK, points, s0, s1, 0)
def plan(points):
    """A top view pulled upward: (side, forward) corners."""
    bm = bmesh.new()
    a, b = ([bm.verts.new(at(s, u, f)) for s, f in points] for u in (1.5, 3.0))
    bm.faces.new(a); bm.faces.new(b)
    for i in range(len(points)): j = (i + 1) % len(points); bm.faces.new((a[i], a[j], b[j], b[i]))
    return finish('tool', bm, BLACK)
def chin(s):
    bm = bmesh.new()
    pts = [(s * 0.16, 3.0), (s * 0.5, 2.96), (s * 0.66, 2.66), (s * 0.16, 2.6)]
    a, b = ([bm.verts.new(at(p, u, f)) for p, f in pts] for u in (0.4, 1.0))
    bm.faces.new(a); bm.faces.new(b)
    for i in range(4): j = (i + 1) % 4; bm.faces.new((a[i], a[j], b[j], b[i]))
    return finish('tool', bm, BLACK)
for s in (-1, 1):
    window(lambda: plan([(s * 0.045, 2.62), (s * 0.72, 2.54), (s * 0.93, 2.18), (s * 0.94, 1.66), (s * 0.045, 1.66)]))
    window(lambda: plan([(s * 0.1, 1.5), (s * 0.82, 1.5), (s * 0.86, 1.08), (s * 0.1, 1.08)]))
    window(lambda: prism([(2.1, 1.5), (1.98, 1.96), (1.62, 2.26), (1.12, 2.3), (1.12, 1.5)], s * 0.98, s * 1.4))

# Door frames between the pilots and the cabin, and the lines of the pilots' doors.
for s in (-1, 1):
    box('body', PANEL, (0.07, 1.5, 0.1), (s * 1.16, 1.64, FORE + 0.02), 0.01)
    box('body', DARK, (0.02, 0.05, 0.16), (s * 1.19, 1.38, 1.32), 0.006)
    rod('body', DARK, (s * 1.17, 0.72, 1.06), (s * 1.17, 0.72, 2.0), 0.008, 5); rod('body', DARK, (s * 1.175, 0.72, 2.0), (s * 1.06, 1.46, 2.2), 0.008, 5)
    # A rubber edge along the sill and the rail the big door slides on.
    box('body', DARK, (0.05, 0.05, FORE - AFT), (s * 1.19, SILL - 0.005, (FORE + AFT) / 2), 0.01)
    rod('body', STEEL, (s * 1.215, 0.74, FORE), (s * 1.215, 0.74, -3.5), 0.018, 6); rod('body', STEEL, (s * 1.2, 2.4, FORE), (s * 1.2, 2.4, -3.5), 0.016, 6)
    # The big door, slid all the way back.
    door = box('body', SKIN_, (0.05, 1.58, 1.34), (s * 1.245, 1.57, -3.14), 0.02, segments=2)
    for f in (-2.84, -3.44): box('body', BLACK, (0.02, 0.56, 0.46), (s * 1.273, 1.92, f), 0.008)
    for f in (-2.84, -3.44): box('body', PANEL, (0.02, 0.5, 0.46), (s * 1.27, 1.2, f), 0.008)
    box('body', STEEL, (0.03, 0.035, 0.16), (s * 1.285, 1.55, -2.58), 0.008)

# ---------- cabin ----------
box('body', DARK, (2.16, 0.02, 3.36), (0, FLOOR + 0.008, -0.71), 0)
for i in range(7): box('body', STEEL, (0.02, 0.012, 3.3), (-0.9 + i * 0.3, FLOOR + 0.022, -0.71), 0)
box('body', LINING, (2.1, 1.36, 0.05), (0, 1.64, AFT + 0.03), 0.01)
for i in range(5): box('body', WEB, (0.03, 1.3, 0.03), (-0.84 + i * 0.42, 1.64, AFT + 0.07), 0.006)
for seat, back in ((-1.3, -1.56), (0.55, 0.82)):
    box('body', WEB, (1.35, 0.05, 0.42), (0, 1.33, seat), 0.015); box('body', WEB, (1.35, 0.5, 0.035), (0, 1.66, back), 0.012)
    for s in (-0.66, 0, 0.66):
        for f in (seat - 0.19, seat + 0.19): rod('body', STEEL, (s, FLOOR, f), (s, 1.31, f), 0.014, 5)
        rod('body', STEEL, (s, 1.3, back), (s, 1.94, back), 0.014, 5)
# Pilots, their armoured seats, the panel and the console.
box('body', BLACK, (1.5, 0.34, 0.2), (0, 1.36, 2.34), 0.05); box('body', BLACK, (1.3, 0.05, 0.34), (0, 1.55, 2.34), 0.02)
box('body', BLACK, (0.24, 0.34, 0.8), (0, 1.12, 1.75), 0.03)
for s in (-0.52, 0.52):
    box('body', PANEL, (0.52, 0.12, 0.46), (s, 1.24, 1.38), 0.03); box('body', PANEL, (0.52, 0.76, 0.08), (s, 1.62, 1.13), 0.03, pitch=0.08)
    box('body', CAMO, (0.38, 0.46, 0.24), (s, 1.54, 1.3), 0.07, pitch=0.06, segments=2); box('body', HELMET, (0.4, 0.3, 0.28), (s, 1.56, 1.31), 0.05)
    ball('body', HELMET, (s, 1.94, 1.34), (0.14, 0.15, 0.155)); ball('body', BLACK, (s, 1.94, 1.415), (0.11, 0.075, 0.1), 1); ball('body', FACE, (s, 1.86, 1.4), (0.075, 0.07, 0.085), 1)
    for k in (-1, 1):
        rod('body', CAMO, (s + k * 0.2, 1.7, 1.34), (s + k * 0.22, 1.46, 1.56), 0.06, 6, 0.05); rod('body', CAMO, (s + k * 0.22, 1.46, 1.56), (s + k * 0.08, 1.45, 1.82), 0.05, 6, 0.04)
        rod('body', CAMO, (s + k * 0.1, 1.34, 1.4), (s + k * 0.13, 1.36, 1.84), 0.08, 6, 0.065); rod('body', CAMO, (s + k * 0.13, 1.36, 1.84), (s + k * 0.13, 1.02, 2.1), 0.06, 6, 0.05)
    rod('body', BLACK, (s, 1.0, 1.84), (s, 1.5, 1.82), 0.018, 5)

# ---------- pylon, engine deck and exhaust ----------
loft('body', SKIN_, [(0.5, 2.62, 2.45, 0.16, 2), (0.3, 2.78, 2.42, 0.3, 2.2), (0.0, 2.98, 2.4, 0.41, 2.6), (-0.45, 3.18, 2.4, 0.48, 3), (-1.15, 3.22, 2.4, 0.52, 3.2), (-1.6, 3.14, 2.4, 0.54, 3.2), (-2.4, 3.06, 2.4, 0.53, 3), (-3.0, 2.98, 2.38, 0.47, 2.7), (-3.45, 2.9, 2.36, 0.39, 2.4)], 20)
for s in (-1, 1):
    box('body', BLACK, (0.05, 0.34, 0.5), (s * 0.505, 2.84, -0.82), 0.01)
    for i in range(5): box('body', PANEL, (0.07, 0.022, 0.5), (s * 0.512, 2.71 + i * 0.066, -0.82), 0.004, roll=s * 0.5)
    for f in (-1.35, -2.05, -2.75): box('body', PANEL, (0.02, 0.44, 0.03), (s * 0.535, 2.74, f), 0.004)
    for f in (-1.7, -2.4): box('body', STEEL, (0.03, 0.05, 0.1), (s * 0.55, 2.6, f), 0.006)
    # Roof steps and the walkway mechanics stand on.
    box('body', DARK, (0.36, 0.012, 1.9), (s * 0.8, 2.603, -1.0), 0)
pipe = lathe('body', SOOT, [(0.27, 0.0), (0.29, 0.3), (0.3, 0.62), (0.27, 0.62), (0.25, 0.1), (0.01, 0.1)], 18, closed=False)
AFTWARD = (Matrix.Translation(at(0, 2.68, -3.3)), Matrix.Rotation(math.radians(12), 4, 'X'), Matrix.Rotation(math.pi / 2, 4, 'Z'))
place(pipe, *AFTWARD)
clamp = lathe('body', STEEL, [(0.305, 0.0), (0.33, 0.02), (0.33, 0.07), (0.305, 0.09)], 18, closed=False); place(clamp, *AFTWARD)
rod('body', STEEL, (0, 3.1, -0.9), (0, 3.95, -0.9), 0.055, 10)
place(lathe('body', DARK, [(0.01, 0.0), (0.2, 0.0), (0.24, 0.05), (0.15, 0.1), (0.06, 0.11)], 16, closed=False), Matrix.Translation(at(0, 3.28, -0.9)), Matrix.Rotation(-math.pi / 2, 4, 'Y'))

# ---------- tail: drive shaft cover, swept fin, gearboxes, stabiliser, skid ----------
loft('body', PANEL, [(-3.5, 2.6, 2.3, 0.15, 2.4), (-4.2, 2.56, 2.3, 0.13, 2.4), (-8.3, 2.56, 2.3, 0.085, 2.4), (-8.5, 2.5, 2.3, 0.05, 2)], 10)
for f in (-4.9, -5.9, -6.9, -7.9): box('body', DARK, (0.235 - (-f - 4.9) * 0.022, 0.03, 0.05), (0, 2.556, f), 0.008)
def wing(colour, ribs, across):
    """An aerofoil skinned over ribs: each is where its front and back edges are, and how thick it is there."""
    shape = [(0, 0), (0.06, 0.62), (0.28, 1), (0.6, 0.7), (1, 0.06), (1, -0.06), (0.6, -0.7), (0.28, -1), (0.06, -0.62)]
    bm = bmesh.new(); rings = []
    for lead, trail, thick in ribs:
        a, b = Vector(lead), Vector(trail)
        rings.append([bm.verts.new(at(*(a.lerp(b, k) + Vector(across) * (t * thick / 2)))) for k, t in shape])
    for p, q in zip(rings, rings[1:]):
        for i in range(len(shape)): j = (i + 1) % len(shape); bm.faces.new((p[i], p[j], q[j], q[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return finish('body', bm, colour)
wing(SKIN_, [((0, 1.72, -8.05), (0, 1.66, -8.62), 0.06), ((0, 2.0, -7.72), (0, 1.94, -8.95), 0.2), ((0, 2.44, -7.75), (0, 2.38, -9.12), 0.22), ((0, 3.2, -8.42), (0, 3.1, -9.4), 0.19), ((0, 3.96, -9.06), (0, 3.9, -9.7), 0.14), ((0, 4.06, -9.24), (0, 4.03, -9.66), 0.06)], (1, 0, 0))
box('body', PANEL, (0.15, 1.5, 0.02), (0, 2.95, -9.0), 0.004, pitch=-0.36)
ball('body', STEEL, (0, 2.47, -8.72), (0.13, 0.13, 0.2)); rod('body', PANEL, (0.0, 2.5, -8.75), (0, 3.66, -9.3), 0.11, 8, 0.08)
ball('body', STEEL, (0.06, 3.7, -9.3), (0.15, 0.13, 0.15)); rod('body', STEEL, (0.06, 3.7, -9.3), (0.3, 3.7, -9.3), 0.045, 8)
for s in (-1, 1):
    wing(SKIN_, [((s * 0.18, 2.06, -6.62), (s * 0.18, 2.04, -7.28), 0.1), ((s * 1.3, 2.06, -6.7), (s * 1.3, 2.04, -7.24), 0.07), ((s * 1.4, 2.06, -6.84), (s * 1.4, 2.04, -7.18), 0.03)], (0, 1, 0))
for a, b in (((0, 1.72, -8.3), (0, 1.3, -8.75)), ((0, 1.3, -8.75), (0, 1.18, -9.15))): rod('body', STEEL, a, b, 0.03, 6)
ball('body', RED, (0, 2.62, -6.2), (0.05, 0.06, 0.05), 1); ball('body', LAMP, (0, 3.98, -9.72), (0.035, 0.035, 0.05), 1)
# Seams where the skin is riveted over the frames.
for f, half, mid, tall in ((-4.62, 0.478, 1.94, 0.495), (-5.6, 0.368, 2.02, 0.398), (-6.5, 0.318, 2.07, 0.348), (-7.6, 0.262, 2.145, 0.292)):
    seam = loft('body', PANEL, [(f + 0.025, mid + tall, mid - tall, half, 2.3), (f - 0.025, mid + tall, mid - tall, half, 2.3)], 20, closed=False)

# ---------- skids ----------
for f in (-1.8, 1.0):
    for s in (-1, 1):
        arc = [(0.3, 0.57), (0.72, 0.56), (1.0, 0.45), (1.2, 0.26), (1.33, 0.09)]
        for (a, u), (b, v) in zip(arc, arc[1:]): rod('body', DARK, (s * a, u, f), (s * b, v, f), 0.045, 7)
for s in (-1, 1):
    way = [(-2.55, 0.1), (-2.35, 0.06), (1.95, 0.06), (2.25, 0.11), (2.48, 0.22), (2.6, 0.36)]
    for (a, u), (b, v) in zip(way, way[1:]): rod('body', DARK, (s * 1.33, u, a), (s * 1.33, v, b), 0.05, 8)
    for f, _ in way[1:-1]: ball('body', DARK, (s * 1.33, dict(way)[f], f), (0.05, 0.05, 0.05), 1)
    # The step up to the cockpit, and the post the door gun hangs on.
    box('body', STEEL, (0.2, 0.03, 0.3), (s * 1.28, 0.55, 1.45), 0.008); rod('body', STEEL, (s * 1.2, 0.56, 1.45), (s * 1.02, 0.7, 1.45), 0.02, 5)
    rod('body', STEEL, (s * 1.25, 0.9, -1.95), (s * 1.25, 1.85, -1.95), 0.032, 8); rod('body', STEEL, (s * 1.0, 0.86, -1.95), (s * 1.25, 0.9, -1.95), 0.035, 6); rod('body', STEEL, (s * 1.0, 0.86, -2.2), (s * 1.25, 1.3, -1.95), 0.02, 5)
    box('body', PANEL, (0.15, 0.2, 0.28), (s * 1.29, 1.64, -2.2), 0.015)
# Nose: air vent, landing lamp, pitot tubes, wire brackets, antennas.
box('body', BLACK, (0.4, 0.07, 0.03), (0, 1.27, 3.235), 0.006); rod('body', LAMP, (0, 0.6, 2.35), (0, 0.53, 2.38), 0.1, 14); rod('body', DARK, (0, 0.62, 2.35), (0, 0.545, 2.37), 0.12, 14)
for s in (-1, 1): rod('body', STEEL, (s * 0.42, 1.5, 2.96), (s * 0.42, 1.56, 3.3), 0.012, 5)
for s in (-1, 1): rod('body', BLACK, (s * 0.12, 1.72, 2.57), (s * 0.5, 2.0, 2.22), 0.01, 4)
rod('body', DARK, (0.55, 2.6, -0.1), (0.62, 3.25, -0.5), 0.012, 5, 0.005); box('body', DARK, (0.03, 0.2, 0.22), (0, 2.68, 0.85), 0.01); box('body', DARK, (0.03, 0.2, 0.26), (0, 0.46, -0.6), 0.01)

# ---------- main rotor, round its own hub ----------
HUB = (0, 3.95, -0.9)
def blade(part, colour, root, tip, chord, thick, f=0.0, up=0.0, droop=0.0, tipped=None):
    for a, b, c in ((root, tip - 0.35 if tipped else tip, colour),) + (((tip - 0.35, tip, tipped),) if tipped else ()):
        o = slab(part, c, [(f + chord * k, up + thick * t) for k, t in ((0.3, 0), (0.24, 0.42), (0.02, 0.5), (-0.7, 0.05), (-0.7, -0.05), (0.02, -0.4), (0.24, -0.34))], a, b, 0)
for turn in (0, 1):
    before = len(parts.get('main', []))
    blade('main', DARK, 0.95, 6.5, 0.54, 0.07, 0.06, tipped=WHITE)
    box('main', STEEL, (0.95, 0.09, 0.2), (0.55, 0, 0), 0.02); box('main', STEEL, (0.34, 0.13, 0.3), (1.02, 0, 0), 0.02); rod('main', STEEL, (0.55, -0.02, 0.18), (0.42, -0.5, 0.22), 0.02, 6)
    # The weighted bar across the blades that keeps the disc steady.
    rod('main', STEEL, (0, 0.22, 0.1), (0, 0.22, 1.4), 0.022, 6); rod('main', DARK, (0, 0.22, 1.32), (0, 0.22, 1.56), 0.06, 8)
    if turn:
        for o in parts['main'][before:]: place(o, Matrix.Rotation(math.pi, 4, 'Z'))
place(lathe('main', STEEL, [(0.01, 0.34), (0.06, 0.33), (0.08, 0.1), (0.19, 0.08), (0.19, -0.08), (0.1, -0.1), (0.1, -0.5), (0.24, -0.52), (0.24, -0.58), (0.01, -0.58)], 14, closed=False), Matrix.Rotation(-math.pi / 2, 4, 'Y'))

# ---------- tail rotor, spinning about the side axis ----------
SPIN = (0.3, 3.7, -9.3)
for turn in (0, 1):
    for lo, hi, c in ((0.18, 1.06, DARK), (1.06, 1.25, WHITE)): box('tail', c, (0.028, hi - lo, 0.21), (0, (1 if turn else -1) * (lo + hi) / 2, 0), 0.01)
    box('tail', STEEL, (0.05, 0.24, 0.1), (0, (1 if turn else -1) * 0.14, 0), 0.01)
rod('tail', STEEL, (-0.1, 0, 0), (0.08, 0, 0), 0.06, 10)

# ---------- one mesh per moving part, its paint stored on the corners ----------
origins = {n: (0, 0, 0) for n in ('body', 'glass', 'main', 'tail')}
made = {}
bpy.context.view_layer.update()
for name, origin in origins.items():
    whole = bmesh.new()
    layer = whole.loops.layers.float_color.new('paint')
    graph = bpy.context.evaluated_depsgraph_get()
    for o in parts[name]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(graph))
        before = len(whole.faces)
        whole.from_mesh(me)
        whole.faces.ensure_lookup_table()
        for i in range(before, len(whole.faces)):
            for loop in whole.faces[i].loops: loop[layer] = o['paint']
    whole.transform(Matrix.Translation(-at(*origin)))
    bmesh.ops.dissolve_degenerate(whole, dist=1e-5, edges=whole.edges)
    me = bpy.data.meshes.new('huey_' + name)
    whole.to_mesh(me); whole.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(40))
    made[name] = o = bpy.data.objects.new(name, me)
    o.location = at(*origin)
    scene.collection.objects.link(o)
for group in parts.values():
    for o in group: bpy.data.objects.remove(o)

solid = [made[n] for n in ('body', 'main', 'tail')]
def pick(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
for o in solid:
    m = o.modifiers.new('normals', 'WEIGHTED_NORMAL'); m.keep_sharp = True
    pick([o]); bpy.ops.object.modifier_apply(modifier='normals')

# ---------- one texture for everything ----------
pick(solid)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.0015)
bpy.ops.object.mode_set(mode='OBJECT')

image = bpy.data.images.new('huey_paint', SIZE, SIZE)
def material(name):
    m = bpy.data.materials.new(name)
    if not m.node_tree: m.use_nodes = True
    m.node_tree.nodes.clear()
    return m, m.node_tree.nodes, m.node_tree.links
mat, nodes, links = material('bake')
def node(kind, **inputs):
    n = nodes.new(kind)
    for k, v in inputs.items(): n.inputs[k.replace('_', ' ')].default_value = v
    return n
def math_(op, a, b):
    n = nodes.new('ShaderNodeMath'); n.operation = op; n.use_clamp = True
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: links.new(v, n.inputs[i])
    return n.outputs[0]
def mix(kind, k, a, b):
    n = nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = kind
    for i, v in ((0, k), (6, a), (7, b)):
        if isinstance(v, (int, float, tuple)): n.inputs[i].default_value = v
        else: links.new(v, n.inputs[i])
    return n.outputs[2]
paint = nodes.new('ShaderNodeVertexColor'); paint.layer_name = 'paint'
geo = nodes.new('ShaderNodeNewGeometry')
parting = nodes.new('ShaderNodeSeparateXYZ'); links.new(geo.outputs['Position'], parting.inputs[0])
facing = nodes.new('ShaderNodeSeparateXYZ'); links.new(geo.outputs['True Normal'], facing.inputs[0])
blotch = node('ShaderNodeTexNoise', Scale=2.6, Detail=6.0, Roughness=0.62); links.new(geo.outputs['Position'], blotch.inputs['Vector'])
grit = node('ShaderNodeTexNoise', Scale=24.0, Detail=4.0, Roughness=0.7); links.new(geo.outputs['Position'], grit.inputs['Vector'])
shade = node('ShaderNodeAmbientOcclusion', Distance=0.7); shade.samples = 24
crease = node('ShaderNodeBevel', Radius=0.022); crease.samples = 12
dot = nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
links.new(crease.outputs[0], dot.inputs[0]); links.new(geo.outputs['Normal'], dot.inputs[1])
edge = math_('MULTIPLY', math_('SUBTRACT', 0.97, dot.outputs['Value']), 5.0)
# Uneven sun fade, a little dust underneath, bare edges, and shade in the corners.
colour = mix('MULTIPLY', 1.0, paint.outputs['Color'], mix('MIX', blotch.outputs['Fac'], (0.74, 0.74, 0.76, 1), (1.2, 1.18, 1.14, 1)))
low = math_('MULTIPLY', math_('SUBTRACT', 0.9, parting.outputs['Z']), 0.6)
settled = math_('MULTIPLY', facing.outputs['Z'], 0.1)
dust = math_('MULTIPLY', math_('MULTIPLY', math_('ADD', low, settled), paint.outputs['Alpha']), math_('ADD', math_('MULTIPLY', grit.outputs['Fac'], 1.1), 0.1))
colour = mix('MIX', math_('MULTIPLY', dust, 0.85), colour, srgb(0xb3a48a))
worn = math_('MULTIPLY', math_('MULTIPLY', edge, paint.outputs['Alpha']), math_('MULTIPLY', math_('SUBTRACT', grit.outputs['Fac'], 0.38), 3.0))
colour = mix('MIX', math_('MULTIPLY', worn, 0.6), colour, srgb(0x9a9a80))
dark = nodes.new('ShaderNodeGamma'); dark.inputs['Gamma'].default_value = 1.25; links.new(shade.outputs['Color'], dark.inputs['Color'])
colour = mix('MULTIPLY', 0.88, colour, dark.outputs['Color'])
glow = nodes.new('ShaderNodeEmission'); links.new(colour, glow.inputs['Color'])
out = nodes.new('ShaderNodeOutputMaterial'); links.new(glow.outputs[0], out.inputs['Surface'])
target = nodes.new('ShaderNodeTexImage'); target.image = image; nodes.active = target
for o in solid: o.data.materials.clear(); o.data.materials.append(mat)

scene.render.engine = 'CYCLES'
scene.cycles.device, scene.cycles.samples = 'CPU', 12
scene.render.bake.margin = 6
made['glass'].hide_render = True
# The rotors are baked well away from the body, or they would leave their shade on it.
made['main'].location = (0, 0, 20)
made['tail'].location = (0, 0, 30)
pick(solid)
bpy.ops.object.bake(type='EMIT')

final, nodes, links = material('huey')
bsdf = nodes.new('ShaderNodeBsdfPrincipled'); bsdf.inputs['Roughness'].default_value = 0.82; bsdf.inputs['Metallic'].default_value = 0
texture = nodes.new('ShaderNodeTexImage'); texture.image = image
out = nodes.new('ShaderNodeOutputMaterial'); links.new(texture.outputs[0], bsdf.inputs['Base Color']); links.new(bsdf.outputs[0], out.inputs['Surface'])
glass, nodes, links = material('glass')
pane = nodes.new('ShaderNodeBsdfPrincipled'); pane.inputs['Base Color'].default_value = (0.035, 0.05, 0.055, 1); pane.inputs['Roughness'].default_value = 0.12; pane.inputs['Alpha'].default_value = 0.45
out = nodes.new('ShaderNodeOutputMaterial'); links.new(pane.outputs[0], out.inputs['Surface'])
for o in solid: o.data.materials.clear(); o.data.materials.append(final); o.data.color_attributes.remove(o.data.color_attributes['paint'])
made['glass'].data.materials.clear(); made['glass'].data.materials.append(glass); made['glass'].hide_render = False
made['glass'].data.color_attributes.remove(made['glass'].data.color_attributes['paint'])
image.pack()

# ---------- put it together ----------
root = bpy.data.objects.new('huey', None); scene.collection.objects.link(root)
made['main'].location, made['tail'].location = at(*HUB), at(*SPIN)
for name, o in made.items(): o.parent = root; o.name = name; assert o.name == name
tris = {n: sum(len(p.vertices) - 2 for p in o.data.polygons) for n, o in made.items()}
print('TRIANGLES', sum(tris.values()), tris)

os.makedirs(os.path.dirname(GLB), exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86, export_yup=True, export_animations=False, use_selection=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'huey.blend'), compress=True)

if '--look' in sys.argv:
    world = bpy.data.worlds.new('sky'); scene.world = world
    world.color = (0.5, 0.52, 0.56)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4; sun.data.color = (1, 0.88, 0.74); sun.rotation_euler = (0.9, 0.2, 0.9); scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=40)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.lens = 45
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = 1000, 700, 24
    for i, eye in enumerate(((9, 6, 9), (-9, 5, -13), (-10, 13, -3), (-4, 2.4, 6.5))):
        p = at(*eye); cam.location = p; cam.rotation_euler = (at(0, 1.6, (-2.5, -6, -2.5, 0.6)[i]) - p).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(tempfile.gettempdir(), f'huey_{i}.png'); bpy.ops.render.render(write_still=True)
