"""Builds the Humvee in Blender: geometry, one baked paint texture, and the file the game loads.

    pip install bpy==5.3.1        (Python 3.13)
    python art/humvee.py          writes art/humvee.blend and src/assets/humvee.glb
    python art/humvee.py --look   also renders art-preview.png into the temp folder

Everything is modelled here from plain shapes. No markings, badges or scanned parts.
Positions are (side, up, forward) in metres, the way the game counts them: forward is the nose, +side is the driver's side.
"""
import math, os, sys, tempfile
import bpy, bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, '..', 'src', 'assets', 'humvee.glb')
SIZE = 1024

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Linear paint colours, and how much dust and edge wear each takes.
def srgb(h, dust=1.0):
    f = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (f((h >> 16 & 255) / 255), f((h >> 8 & 255) / 255), f((h & 255) / 255), dust)
TAN, SHADE, DARK = srgb(0xab9b7b), srgb(0x948568), srgb(0x34322b, 0.6)
RUBBER, STEEL, BLACK = srgb(0x2b2925, 0.8), srgb(0x5d5a50, 0.8), srgb(0x171715, 0.15)
CANVAS, PACK, OLIVE, WOOD = srgb(0x8c7d5b, 0.6), srgb(0x6f6146, 0.4), srgb(0x565b3c, 0.4), srgb(0x8d7350, 0.7)
SKIN, LAMP, RED = srgb(0x9a6a48, 0), srgb(0xc9ccc2, 0.1), srgb(0x6d231c, 0.1)
CAMO = srgb(0xa9956f, 0.1)

parts = {}

def at(s, u, f): return Vector((s, -f, u))

def finish(part, bm, colour, bevel=0.0, segments=1):
    me = bpy.data.meshes.new(part)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(part, me)
    scene.collection.objects.link(o)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, segments, 'ANGLE', math.radians(35)
    o['paint'] = colour
    parts.setdefault(part, []).append(o)
    return o

def box(part, colour, size, pos, bevel=0.012, pitch=0.0, roll=0.0, yaw=0.0, segments=1):
    """size and pos are (side, up, forward). Pitch lifts the front, yaw turns the nose to the driver's side."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    turn = Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-pitch, 4, 'X') @ Matrix.Rotation(roll, 4, 'Y')
    bm.transform(Matrix.Translation(at(*pos)) @ turn @ Matrix.Diagonal((size[0], size[2], size[1], 1)))
    return finish(part, bm, colour, min(bevel, min(size) * 0.3), segments)

def slab(part, colour, profile, s0, s1, bevel=0.015, segments=1):
    """A side view, given as (forward, up) corners, pulled from s0 to s1 across the vehicle."""
    bm = bmesh.new()
    a, b = ([bm.verts.new(at(s, u, f)) for f, u in profile] for s in (s0, s1))
    bm.faces.new(a); bm.faces.new(b)
    n = len(profile)
    for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    return finish(part, bm, colour, bevel, segments)

def rod(part, colour, p0, p1, r, sides=8, r2=None, bevel=0.0):
    a, b = at(*p0), at(*p1)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length)
    bm.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
    return finish(part, bm, colour, bevel)

def ball(part, colour, pos, size, detail=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    bm.transform(Matrix.Translation(at(*pos)) @ Matrix.Diagonal((size[0], size[2], size[1], 1)))
    return finish(part, bm, colour)

def lathe(part, colour, profile, sides=28, closed=True):
    """Spins (radius, side) points round the axle."""
    bm = bmesh.new()
    rings = [[bm.verts.new((s, r * math.cos(i / sides * math.tau), r * math.sin(i / sides * math.tau))) for i in range(sides)] for r, s in profile]
    for a, b in zip(rings, rings[1:]):
        for i in range(sides): bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
    if closed: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return finish(part, bm, colour)

def cut(o, tool):
    m = o.modifiers.new('cut', 'BOOLEAN')
    m.operation, m.object, m.solver = 'DIFFERENCE', tool, 'EXACT'
    # Cut first, then soften the edges the cut leaves.
    while o.modifiers.find('cut') > 0 and o.modifiers[0].type != 'BOOLEAN': o.modifiers.move(len(o.modifiers) - 1, 0)
    tool.hide_render = True
    parts[tool.name.split('.')[0]].remove(tool)
    parts.setdefault('tools', []).append(tool)

AXLE, HUB, ARCH = 1.65, 0.47, 0.585
def arch(f): return rod('tool', DARK, (-1.3, HUB, f), (1.3, HUB, f), ARCH, 24)

# ---------- chassis ----------
for s in (-0.42, 0.42): box('body', DARK, (0.1, 0.16, 4.3), (s, 0.58, 0))
box('body', DARK, (1.5, 0.3, 1.9), (0, 0.68, 0), 0.03)
for f in (AXLE, -AXLE):
    box('body', DARK, (0.36, 0.3, 0.4), (0, 0.52, f), 0.05)
    for s in (-1, 1):
        rod('body', STEEL, (s * 0.18, 0.5, f), (s * 0.78, HUB, f), 0.045)
        rod('body', STEEL, (s * 0.5, 0.42, f + 0.18), (s * 0.76, 0.4, f), 0.03)
        rod('body', OLIVE, (s * 0.58, 0.45, f - 0.12), (s * 0.5, 0.95, f - 0.12), 0.055)

# ---------- nose: one solid with the wheel arches taken out ----------
nose = slab('body', TAN, [(2.2, 0.72), (2.24, 1.08), (2.16, 1.16), (0.84, 1.37), (0.84, 0.62), (2.05, 0.62)], -1.07, 1.07, 0.035, 2)
cut(nose, arch(AXLE))
box('body', SHADE, (1.3, 0.5, 1.4), (0, 0.8, 1.5), 0.02)
hood = math.atan2(0.21, 1.32)
box('body', TAN, (1.02, 0.045, 1.12), (0, 1.288, 1.46), 0.018, pitch=-hood)
for s in (-1, 1):
    box('body', TAN, (0.26, 0.035, 1.0), (s * 0.84, 1.29, 1.42), 0.014, pitch=-hood)
    box('body', STEEL, (0.05, 0.05, 0.12), (s * 0.95, 1.135, 2.13), 0.01)
    rod('body', STEEL, (s * 0.6, 1.2, 2.13), (s * 0.6, 1.26, 2.13), 0.03)
# Louvres on the hood, and the air intake beside the windscreen.
box('body', DARK, (0.66, 0.02, 0.34), (0, 1.338, 1.27), 0.004, pitch=-hood)
for i in range(6): box('body', TAN, (0.66, 0.03, 0.02), (0, 1.353 - 0.058 * i * math.tan(hood), 1.13 + 0.058 * i), 0.004, pitch=0.5)
box('body', TAN, (0.2, 0.16, 0.22), (-0.86, 1.42, 0.98), 0.025)
box('body', DARK, (0.15, 0.1, 0.02), (-0.86, 1.43, 1.095), 0)
# Grille and lamps.
box('body', TAN, (1.24, 0.34, 0.05), (0, 0.92, 2.225), 0.015)
for i in range(8): box('body', BLACK, (0.075, 0.25, 0.02), (-0.4375 + i * 0.125, 0.93, 2.252), 0)
for s in (-1, 1):
    rod('body', DARK, (s * 0.78, 0.94, 2.18), (s * 0.78, 0.94, 2.262), 0.115, 16)
    rod('body', LAMP, (s * 0.78, 0.94, 2.2), (s * 0.78, 0.94, 2.272), 0.09, 16)
    box('body', LAMP, (0.13, 0.07, 0.04), (s * 0.98, 0.98, 2.215), 0.01)
    box('body', STEEL, (0.05, 0.12, 0.16), (s * 0.5, 0.58, 2.36), 0.015)
box('body', TAN, (1.72, 0.18, 0.12), (0, 0.66, 2.3), 0.025, segments=2)
rod('body', STEEL, (-0.32, 0.66, 2.39), (0.32, 0.66, 2.39), 0.05, 10)

# ---------- cab ----------
box('body', TAN, (2.14, 0.16, 1.24), (0, 0.7, 0.24), 0.03)
box('body', DARK, (1.98, 0.03, 1.1), (0, 0.79, 0.24), 0)
box('body', SHADE, (0.44, 0.34, 1.16), (0, 0.95, 0.24), 0.04)
back = slab('body', TAN, [(-0.42, 0.62), (-0.36, 0.62), (-0.36, 1.82), (-0.42, 1.82)], -1.05, 1.05, 0.012)
cut(back, box('tool', DARK, (1.2, 0.26, 0.4), (0, 1.56, -0.4), 0))
# The windscreen leans back. A frame, a post in the middle, two panes.
lean = math.atan2(0.2, 0.46)
def screen(s, up): return (s, 1.36 + up * math.cos(lean), 0.86 - up * math.sin(lean))
for s in (-1.0, 0, 1.0): rod('body', TAN, screen(s, -0.02), screen(s, 0.5), 0.034, 6)
for up in (0.015, 0.485): rod('body', TAN, screen(-1.02, up), screen(1.02, up), 0.034, 6)
for s in (-1, 1):
    box('glass', BLACK, (0.93, 0.43, 0.012), screen(s * 0.5, 0.25), 0, pitch=lean)
    rod('body', DARK, screen(s * 0.3, 0.02), (s * 0.62, 1.53, 0.8), 0.009, 5)
roof = slab('body', CANVAS, [(0.69, 1.79), (0.69, 1.835), (0.52, 1.88), (-0.36, 1.88), (-0.46, 1.84), (-0.46, 1.78)], -1.05, 1.05, 0.03, 2)
for f in (0.36, 0.06, -0.24): box('body', CANVAS, (2.06, 0.022, 0.05), (0, 1.885, f), 0.008)
# Seats, dash, wheel.
box('body', DARK, (1.94, 0.2, 0.2), (0, 1.27, 0.72), 0.03)
for s in (-0.55, 0.55):
    box('body', OLIVE, (0.5, 0.13, 0.5), (s, 1.0, 0.02), 0.04)
    box('body', OLIVE, (0.5, 0.56, 0.11), (s, 1.3, -0.26), 0.04, pitch=0.12)
bm = bmesh.new()
for i in range(18):
    a = i / 18 * math.tau
    for j in range(5):
        b = j / 5 * math.tau
        bm.verts.new(((0.19 + 0.018 * math.cos(b)) * math.cos(a), (0.19 + 0.018 * math.cos(b)) * math.sin(a), 0.018 * math.sin(b)))
bm.verts.ensure_lookup_table()
for i in range(18):
    for j in range(5): bm.faces.new([bm.verts[(i + p) % 18 * 5 + (j + q) % 5] for p, q in ((0, 0), (1, 0), (1, 1), (0, 1))])
bm.transform(Matrix.Translation(at(0.55, 1.33, 0.5)) @ Matrix.Rotation(math.radians(38), 4, 'X'))
finish('body', bm, BLACK)
rod('body', BLACK, (0.55, 1.2, 0.66), (0.55, 1.33, 0.5), 0.02)

# ---------- the driver, who stays with the vehicle ----------
D = 0.55
box('body', CAMO, (0.4, 0.5, 0.26), (D, 1.3, -0.08), 0.07, pitch=0.08, segments=2)
box('body', PACK, (0.42, 0.36, 0.31), (D, 1.32, -0.07), 0.06, pitch=0.08, segments=2)
rod('body', SKIN, (D, 1.5, -0.05), (D, 1.62, -0.03), 0.06)
ball('body', SKIN, (D, 1.63, 0.0), (0.085, 0.105, 0.095))
ball('body', CAMO, (D, 1.67, -0.02), (0.125, 0.1, 0.14))
for s in (-1, 1):
    shoulder, elbow, hand = (D + s * 0.23, 1.47, -0.04), (D + s * 0.27, 1.25, 0.18), (D + s * 0.17, 1.36, 0.47)
    rod('body', CAMO, shoulder, elbow, 0.07, 7, 0.058); rod('body', CAMO, elbow, hand, 0.058, 7, 0.045); ball('body', PACK, hand, (0.05, 0.05, 0.05), 1)
    rod('body', CAMO, (D + s * 0.12, 1.08, 0.05), (D + s * 0.14, 1.12, 0.46), 0.09, 7, 0.075); rod('body', CAMO, (D + s * 0.14, 1.12, 0.46), (D + s * 0.14, 0.84, 0.62), 0.07, 7, 0.06)

# ---------- doors: hinged at the front, so their origin is the hinge ----------
HINGE = 0.82
for name, s in (('door_l', 1), ('door_r', -1)):
    panel = slab(name, TAN, [(0.82, 0.78), (0.82, 1.35), (-0.33, 1.35), (-0.33, 0.78)], s * 1.0, s * 1.065, 0.014)
    box(name, SHADE, (0.02, 0.4, 0.84), (s * 1.072, 1.06, 0.2), 0.008)
    for a in (0.42, -0.42): box(name, TAN, (0.024, 0.045, 0.86), (s * 1.082, 1.06, 0.2), 0.006, pitch=a)
    # The window frame follows the lean of the windscreen.
    rod(name, TAN, (s * 1.03, 1.35, 0.72), (s * 1.03, 1.77, 0.54), 0.024, 6); rod(name, TAN, (s * 1.03, 1.77, 0.54), (s * 1.03, 1.77, -0.32), 0.024, 6); rod(name, TAN, (s * 1.03, 1.77, -0.32), (s * 1.03, 1.35, -0.32), 0.024, 6)
    box(name, STEEL, (0.03, 0.03, 0.14), (s * 1.09, 1.28, -0.2), 0.008)
    # Mirror on its arm.
    rod(name, DARK, (s * 1.06, 1.3, 0.68), (s * 1.25, 1.42, 0.74), 0.012, 5); rod(name, DARK, (s * 1.06, 1.12, 0.68), (s * 1.25, 1.42, 0.74), 0.012, 5)
    box(name, DARK, (0.17, 0.24, 0.035), (s * 1.27, 1.5, 0.74), 0.012)

# ---------- the bed: a solid with the arches, the trench for boots and the space above the benches taken out ----------
bed = box('body', TAN, (2.14, 0.68, 1.86), (0, 0.96, -1.35), 0.02, segments=2)
cut(bed, arch(-AXLE))
cut(bed, box('tool', DARK, (1.24, 1.0, 2.4), (0, 1.42, -1.67), 0))
cut(bed, box('tool', DARK, (1.98, 1.0, 2.4), (0, 1.58, -1.67), 0))
box('body', TAN, (1.26, 0.03, 1.82), (0, 0.905, -1.35), 0)
for i in range(7): box('body', SHADE, (0.05, 0.015, 1.78), (-0.48 + i * 0.16, 0.925, -1.34), 0)
RAIL = 1.05
for s in (-1, 1):
    for i in range(3): box('body', WOOD, (0.1, 0.03, 1.74), (s * (0.66 + i * 0.125), 1.29, -1.33), 0.006)
    for f in (-0.6, -1.33, -2.06): box('body', STEEL, (0.34, 0.16, 0.04), (s * 0.8, 1.18, f), 0.006)
    for f in (-0.55, -1.33, -2.12): box('body', STEEL, (0.035, 0.55, 0.05), (s * RAIL, 1.5, f), 0.006)
    for i in range(3): box('body', WOOD, (0.03, 0.095, 1.74), (s * (RAIL - 0.03), 1.45 + i * 0.13, -1.33), 0.006)
    # Rucksacks hung outside, ribs on the flank, lamps and flaps at the back.
    for f, c, h in (((-0.86, PACK, 0.44), (-1.5, CANVAS, 0.4)) if s > 0 else ((-1.08, PACK, 0.42), (-1.84, OLIVE, 0.36))):
        box('body', c, (0.2, h, 0.38), (s * 1.17, 1.44, f), 0.05, segments=2); box('body', c, (0.1, h * 0.45, 0.26), (s * 1.27, 1.36, f), 0.03); box('body', DARK, (0.21, 0.03, 0.05), (s * 1.17, 1.44 + h / 2, f), 0.004)
    box('body', TAN, (0.03, 0.05, 1.8), (s * 1.08, 1.24, -1.35), 0.01)
    box('body', RED, (0.12, 0.08, 0.03), (s * 0.98, 1.02, -2.285), 0.008)
    box('body', RUBBER, (0.3, 0.34, 0.02), (s * 0.9, 0.52, -2.27), 0.004)
    box('body', RUBBER, (0.3, 0.3, 0.02), (s * 0.9, 0.55, 1.03), 0.004)
box('body', TAN, (1.8, 0.14, 0.1), (0, 0.62, -2.32), 0.02)
rod('body', STEEL, (0, 0.62, -2.36), (0, 0.62, -2.48), 0.04)
# A can of water either side of the spare kit behind the cab, and the whip antenna.
for s in (-0.18, 0.18): box('body', OLIVE, (0.17, 0.44, 0.33), (s, 1.16, -0.6), 0.03, segments=2)
rod('body', CANVAS, (-0.52, 1.95, -0.2), (0.62, 1.95, -0.2), 0.085, 10, bevel=0.02)
for s in (-0.35, 0.45): rod('body', DARK, (s, 1.95, -0.2), (s + 0.03, 1.95, -0.2), 0.09, 10)
rod('body', STEEL, (-1.0, 1.3, -0.5), (-1.0, 1.95, -0.5), 0.02, 6)
rod('body', DARK, (-1.0, 1.9, -0.5), (-0.98, 3.3, -0.62), 0.009, 5, 0.004)

# ---------- tailgate: hinged along its bottom edge ----------
GATE = (0, 0.9, -2.27)
box('tailgate', TAN, (1.94, 0.36, 0.05), (0, 1.09, -2.27), 0.012)
for s in (-0.62, 0, 0.62): box('tailgate', SHADE, (0.46, 0.22, 0.02), (s, 1.09, -2.3), 0.008)

# ---------- one wheel, round its own axle, outer face to +side ----------
R = HUB
lathe('wheel', RUBBER, [(0.24, -0.15), (0.36, -0.165), (0.43, -0.15), (0.447, -0.12), (0.45, 0), (0.447, 0.12), (0.43, 0.15), (0.36, 0.165), (0.25, 0.15)], closed=False)
lugs = 26
for i in range(lugs):
    a = i / lugs * math.tau
    for s, off in ((-1, 0), (1, 0.5)):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        bm.transform(Matrix.Rotation(a + off / lugs * math.tau, 4, 'X') @ Matrix.Translation((s * 0.085, 0, R - 0.018)) @ Matrix.Rotation(s * 0.45, 4, 'Z') @ Matrix.Diagonal((0.15, 0.052, 0.045, 1)))
        finish('wheel', bm, RUBBER)
lathe('wheel', TAN, [(0.02, 0.05), (0.2, 0.05), (0.225, 0.14), (0.255, 0.155), (0.26, 0.13), (0.245, 0.0)], 20, closed=False)
lathe('wheel', DARK, [(0.02, -0.06), (0.245, -0.06), (0.245, -0.15)], 16)
lathe('wheel', TAN, [(0.01, 0.13), (0.07, 0.125), (0.085, 0.05)], 12)
for i in range(8):
    a = i / 8 * math.tau
    rod('wheel', STEEL, (0.04, 0.145 * math.sin(a), 0.145 * math.cos(a)), (0.075, 0.145 * math.sin(a), 0.145 * math.cos(a)), 0.016, 6)

# ---------- one mesh per moving part, its paint stored on the corners ----------
origins = {'body': (0, 0, 0), 'glass': (0, 0, 0), 'door_l': (1.03, 0.78, HINGE), 'door_r': (-1.03, 0.78, HINGE), 'tailgate': GATE, 'wheel': (0, 0, 0)}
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
    me = bpy.data.meshes.new('humvee_' + name)
    whole.to_mesh(me); whole.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(40))
    made[name] = o = bpy.data.objects.new(name, me)
    o.location = at(*origin)
    scene.collection.objects.link(o)
for group in parts.values():
    for o in group: bpy.data.objects.remove(o)

solid = [made[n] for n in ('body', 'door_l', 'door_r', 'tailgate', 'wheel')]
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

image = bpy.data.images.new('humvee_paint', SIZE, SIZE)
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
shade = node('ShaderNodeAmbientOcclusion', Distance=0.55); shade.samples = 24
crease = node('ShaderNodeBevel', Radius=0.022); crease.samples = 12
dot = nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
links.new(crease.outputs[0], dot.inputs[0]); links.new(geo.outputs['Normal'], dot.inputs[1])
edge = math_('MULTIPLY', math_('SUBTRACT', 0.97, dot.outputs['Value']), 5.0)
# Uneven sun fade, dust thrown up from the road and settled on top, bare edges, and shade in the corners.
colour = mix('MULTIPLY', 1.0, paint.outputs['Color'], mix('MIX', blotch.outputs['Fac'], (0.74, 0.74, 0.76, 1), (1.2, 1.18, 1.14, 1)))
low = math_('MULTIPLY', math_('SUBTRACT', 1.15, parting.outputs['Z']), 0.85)
settled = math_('MULTIPLY', facing.outputs['Z'], 0.22)
dust = math_('MULTIPLY', math_('MULTIPLY', math_('ADD', low, settled), paint.outputs['Alpha']), math_('ADD', math_('MULTIPLY', grit.outputs['Fac'], 1.1), 0.1))
colour = mix('MIX', math_('MULTIPLY', dust, 0.85), colour, srgb(0xb3a48a))
worn = math_('MULTIPLY', math_('MULTIPLY', edge, paint.outputs['Alpha']), math_('MULTIPLY', math_('SUBTRACT', grit.outputs['Fac'], 0.38), 3.0))
colour = mix('MIX', math_('MULTIPLY', worn, 0.6), colour, srgb(0xcdc2a8))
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
# The wheel is baked well away from the body, then used four times.
made['wheel'].location = (6, 0, HUB)
pick(solid)
bpy.ops.object.bake(type='EMIT')

final, nodes, links = material('humvee')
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
root = bpy.data.objects.new('humvee', None); scene.collection.objects.link(root)
wheel = made.pop('wheel')
for name, s, f in (('wheel_fl', 1, AXLE), ('wheel_fr', -1, AXLE), ('wheel_rl', 1, -AXLE), ('wheel_rr', -1, -AXLE)):
    o = bpy.data.objects.new(name, wheel.data); scene.collection.objects.link(o)
    o.location = at(s * 0.92, HUB, f)
    if s < 0: o.rotation_euler = (0, 0, math.pi)
    made[name] = o
bpy.data.objects.remove(wheel)
for name, o in made.items(): o.parent = root; o.name = name; assert o.name == name
tris = {n: sum(len(p.vertices) - 2 for p in o.data.polygons) for n, o in made.items()}
print('TRIANGLES', sum(tris.values()), tris)

os.makedirs(os.path.dirname(GLB), exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86, export_yup=True, export_animations=False, use_selection=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'humvee.blend'), compress=True)

if '--look' in sys.argv:
    world = bpy.data.worlds.new('sky'); scene.world = world
    world.color = (0.5, 0.52, 0.56)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4; sun.data.color = (1, 0.88, 0.74); sun.rotation_euler = (0.9, 0.2, 0.9); scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=40)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.lens = 55
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = 800, 600, 24
    for i, eye in enumerate(((6, 4.2, 7), (-6.5, 3.4, -7), (0.01, 11, -7), (8.5, 1.5, 0.5))):
        p = at(*eye); cam.location = p; cam.rotation_euler = (at(0, 0.95, 0) - p).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(tempfile.gettempdir(), f'humvee_{i}.png'); bpy.ops.render.render(write_still=True)
