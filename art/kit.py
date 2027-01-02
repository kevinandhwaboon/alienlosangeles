"""Shapes the vehicle scripts share. Importing it empties the scene.

Positions are (side, up, forward) in metres, the way the game counts them: forward is the nose, +side is the left-hand side.
"""
import math
import bpy, bmesh
from mathutils import Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Linear paint colours, and how much dust and edge wear each takes.
def srgb(h, dust=1.0):
    f = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (f((h >> 16 & 255) / 255), f((h >> 8 & 255) / 255), f((h & 255) / 255), dust)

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

def loft(part, colour, stations, sides=24, closed=True, grow=0.0):
    """Skins a body over cross-sections along its length: (forward, top, bottom, half width, squareness). 2 is an ellipse, more is boxier."""
    bm = bmesh.new()
    rings = []
    for f, top, bottom, half, n in stations:
        mid, tall = (top + bottom) / 2, (top - bottom) / 2 + grow
        ring = []
        for i in range(sides):
            a = (i + 0.5) / sides * math.tau
            c, s = math.cos(a), math.sin(a)
            ring.append(bm.verts.new(at(math.copysign(abs(c) ** (2 / n), c) * (half + grow), mid + math.copysign(abs(s) ** (2 / n), s) * tall, f)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(sides): bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]))
    if closed: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return finish(part, bm, colour)

def keep(o, tool):
    """Keeps only what lies inside the tool."""
    cut(o, tool)
    o.modifiers['cut'].operation = 'INTERSECT'
    o.modifiers['cut'].name = 'kept'
