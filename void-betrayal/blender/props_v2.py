"""
VOID BETRAYAL - original station props (v2). Exports one .glb per prop to
void-betrayal-godot/assets/models/props/<name>.glb

Run:  python props_v2.py [--only=a,b]
Blender (x, y, z) -> Godot (x, z, -y). Front of every prop = Blender -Y. Origin = floor centre of footprint.
Reuses the toon material helper (glow/emission path) from make_assets.py via export_godot.py.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_assets as M
import export_godot as EG   # sets M.EXPORT = True

M.EXPORT = True
OUT = os.path.abspath(os.path.join(M.HERE, '..', '..', 'void-betrayal-godot', 'assets', 'models', 'props'))
os.makedirs(OUT, exist_ok=True)
PI = math.pi

# ------------------------------------------------------------------ palette: name -> (rgb, toon kwargs)
SPEC = {
    'hull':        ((0.30, 0.36, 0.47), dict(rough=0.55, metal=0.1)),
    'hull_light':  ((0.52, 0.58, 0.68), dict(rough=0.5, metal=0.1)),
    'hull_dark':   ((0.15, 0.17, 0.23), dict(rough=0.6)),
    'steel':       ((0.62, 0.66, 0.72), dict(rough=0.35, metal=0.5)),
    'rubber':      ((0.07, 0.07, 0.09), dict(rough=0.9)),
    'accent_orange': ((0.95, 0.5, 0.12), dict(rough=0.5)),
    'accent_yellow': ((1.0, 0.78, 0.08), dict(rough=0.5)),
    'accent_red':  ((0.85, 0.18, 0.18), dict(rough=0.5)),
    'accent_blue': ((0.15, 0.42, 0.85), dict(rough=0.5)),
    'accent_teal': ((0.16, 0.55, 0.52), dict(rough=0.5)),
    'accent_teal_d': ((0.1, 0.36, 0.34), dict(rough=0.55)),
    'black':       ((0.03, 0.03, 0.04), dict(rough=0.7)),
    'white':       ((0.92, 0.94, 0.96), dict(rough=0.5)),
    'keycap':      ((0.72, 0.76, 0.82), dict(rough=0.5)),
    'btn_red':     ((0.9, 0.2, 0.2), dict(rough=0.4)),
    'btn_green':   ((0.2, 0.75, 0.3), dict(rough=0.4)),
    'btn_amber':   ((1.0, 0.7, 0.1), dict(rough=0.4)),
    'btn_blue':    ((0.2, 0.45, 0.95), dict(rough=0.4)),
    'mattress':    ((0.62, 0.82, 0.9), dict(rough=0.8)),
    'blanket':     ((0.2, 0.55, 0.62), dict(rough=0.9)),
    'pillow':      ((0.93, 0.95, 0.97), dict(rough=0.9)),
    'soil':        ((0.28, 0.17, 0.1), dict(rough=1.0)),
    'leaf_a':      ((0.25, 0.72, 0.3), dict(rough=0.7)),
    'leaf_b':      ((0.42, 0.85, 0.3), dict(rough=0.7)),
    'leaf_c':      ((0.12, 0.5, 0.25), dict(rough=0.7)),
    'fruit':       ((0.95, 0.3, 0.35), dict(rough=0.5)),
    'barrel_red':  ((0.78, 0.2, 0.15), dict(rough=0.45, metal=0.2)),
    'barrel_blue': ((0.15, 0.4, 0.75), dict(rough=0.45, metal=0.2)),
    'crate':       ((0.16, 0.52, 0.5), dict(rough=0.6)),
    'crate_d':     ((0.1, 0.34, 0.33), dict(rough=0.65)),
    'crate_o':     ((0.72, 0.45, 0.2), dict(rough=0.7)),
    'crate_o_d':   ((0.45, 0.27, 0.12), dict(rough=0.75)),
    'strap':       ((0.95, 0.72, 0.1), dict(rough=0.6)),
    'pipe_a':      ((0.55, 0.6, 0.66), dict(rough=0.4, metal=0.5)),
    'pipe_b':      ((0.7, 0.42, 0.18), dict(rough=0.45, metal=0.4)),
    'pipe_c':      ((0.2, 0.5, 0.75), dict(rough=0.45, metal=0.4)),
    'glass_frame': ((0.5, 0.56, 0.66), dict(rough=0.3, metal=0.4)),
    'frost':       ((0.75, 0.92, 1.0), dict(rough=0.2)),
    # emissive (flat >= 1 -> glTF emission)
    'glow_cyan':   ((0.3, 0.95, 1.0), dict(flat=2.0, rough=0.2)),
    'glow_cyan_dim': ((0.08, 0.42, 0.52), dict(flat=1.3, rough=0.2)),
    'glow_green':  ((0.3, 1.0, 0.45), dict(flat=2.2, rough=0.2)),
    'glow_blue':   ((0.25, 0.5, 1.0), dict(flat=2.2, rough=0.2)),
    'glow_blue_glass': ((0.2, 0.6, 1.0), dict(flat=1.4, rough=0.1)),
    'glow_red':    ((1.0, 0.2, 0.2), dict(flat=2.2, rough=0.2)),
    'glow_amber':  ((1.0, 0.7, 0.15), dict(flat=2.2, rough=0.2)),
    'glow_orange': ((1.0, 0.45, 0.1), dict(flat=2.6, rough=0.2)),
    'glow_white':  ((1.0, 0.98, 0.9), dict(flat=2.5, rough=0.2)),
    'glow_grow':   ((0.4, 1.0, 0.35), dict(flat=2.5, rough=0.2)),
}


def P(n):
    rgb, kw = SPEC[n]
    return M.toon(n, rgb, **kw)


# ------------------------------------------------------------------ primitives
def bx(c, s, m, bevel=0.0, seg=1, rot=(0, 0, 0)):
    """Box centred at c, size s. bevel is clamped to the box size."""
    if bevel:
        bevel = min(bevel, min(s) * 0.35)
    o = M.box('b', c, s, P(m), rot, bevel)
    if bevel:
        o.modifiers['bev'].segments = seg
    return o


def bxz(c, s, m, **k):
    """Box with c = (x, y, z of the BOTTOM)."""
    return bx((c[0], c[1], c[2] + s[2] / 2), s, m, **k)


def _smooth(o):
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=0.6)
    except Exception:
        bpy.ops.object.shade_smooth()


def cy(c, r, h, m, axis='z', verts=16, r2=None, rot=None):
    """Cylinder (or cone when r2 is given) centred at c, axis z/x/y."""
    if rot is None:
        rot = {'z': (0, 0, 0), 'x': (0, PI / 2, 0), 'y': (PI / 2, 0, 0)}[axis]
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=c, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h, location=c, rotation=rot)
    o = bpy.context.object
    o.name = 'c'
    o.data.materials.append(P(m))
    _smooth(o)
    return o


def sph(c, r, m, seg=12, rings=6):
    rr = r if isinstance(r, (tuple, list)) else (r, r, r)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1, location=c)
    o = bpy.context.object
    o.name = 's'
    o.scale = rr
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(P(m))
    _smooth(o)
    return o


def tube(p1, p2, r, m, verts=10):
    a, b = Vector(p1), Vector(p2)
    d = b - a
    mid = (a + b) / 2
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_euler()
    return cy(tuple(mid), r, d.length, m, verts=verts, rot=tuple(rot))


def lathe(prof, m, loc=(0, 0, 0), rot=(0, 0, 0), verts=32, closed=True):
    """Revolve a closed (r, z) profile around the z axis."""
    bm = bmesh.new()
    rings = []
    for (r, z) in prof:
        rings.append([bm.verts.new((r * math.cos(2 * PI * i / verts), r * math.sin(2 * PI * i / verts), z)) for i in range(verts)])
    n = len(prof)
    for k in range(n if closed else n - 1):
        a, b = rings[k], rings[(k + 1) % n]
        for i in range(verts):
            j = (i + 1) % verts
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('lathe')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('lathe', me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    o.data.materials.append(P(m))
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    _smooth(o)
    return o


def ring(r_in, r_out, z0, h, m, verts=40):
    return lathe([(r_in, z0), (r_out, z0), (r_out, z0 + h), (r_in, z0 + h)], m, verts=verts)


class Frame:
    """Local frame tilted around X by th at origin o. u=x, v=along the slope, w=normal."""
    def __init__(s, o, th):
        s.o, s.th = Vector(o), th
        s.Y = Vector((0, math.cos(th), math.sin(th)))
        s.Z = Vector((0, -math.sin(th), math.cos(th)))

    def pt(s, u, v, w):
        return tuple(s.o + Vector((u, 0, 0)) + s.Y * v + s.Z * w)

    def box(s, u, v, w, sx, sy, sz, m, bevel=0.0, seg=1):
        return bx(s.pt(u, v, w), (sx, sy, sz), m, bevel=bevel, seg=seg, rot=(s.th, 0, 0))

    def cyl(s, u, v, w, r, h, m, axis='z', verts=10):
        ax = {'z': (0, 0, 0), 'y': (PI / 2, 0, 0), 'x': (0, PI / 2, 0)}[axis]
        # compose: tilt (about X) after local axis rotation
        from mathutils import Euler, Matrix
        mat = Matrix.Rotation(s.th, 3, 'X') @ Euler(ax).to_matrix()
        return cy(s.pt(u, v, w), r, h, m, verts=verts, rot=tuple(mat.to_euler()))


def led(c, m, s=0.025, d=0.012):
    return bx(c, (s, d, s), m)


# ------------------------------------------------------------------ finalize / export
def finalize():
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    groups = {}
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        if not o.data.materials:
            continue
        groups.setdefault(o.data.materials[0].name, []).append(o)
    for name, os_ in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in os_:
            o.select_set(True)
        bpy.context.view_layer.objects.active = os_[0]
        if len(os_) > 1:
            bpy.ops.object.join()
        j = bpy.context.view_layer.objects.active
        j.name = name
        j.data.name = name
        # make sure object transforms are baked
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def tri_count():
    dg = bpy.context.evaluated_depsgraph_get()
    t = 0
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            me = o.evaluated_get(dg).to_mesh()
            t += sum(len(p.vertices) - 2 for p in me.polygons)
    return t


def export(name):
    finalize()
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True,
                              export_lights=False, export_cameras=False)
    return path, tri_count()


# ================================================================== PROPS
def b_console_desk():
    bx((0, 0, 0.06), (1.5, 0.7, 0.12), 'hull_dark')
    bx((0, 0.02, 0.36), (1.58, 0.7, 0.48), 'hull', bevel=0.03)
    for x in (-0.52, 0, 0.52):
        bx((x, -0.338, 0.36), (0.46, 0.02, 0.38), 'hull_light', bevel=0.01)
    for i in range(7):                                    # vents on the middle panel
        bx((0, -0.35, 0.23 + i * 0.045), (0.34, 0.012, 0.018), 'black')
    for x in (-0.52, 0.52):                               # handles + LEDs
        bx((x - 0.14, -0.35, 0.36), (0.03, 0.03, 0.2), 'steel')
        for k, m in enumerate(('glow_green', 'glow_amber', 'glow_red')):
            led((x + 0.12, -0.352, 0.5 - k * 0.06), m)
    bx((0, -0.345, 0.16), (1.5, 0.03, 0.045), 'accent_orange')
    for x in (-0.76, 0.76):
        bx((x, -0.2, 0.36), (0.03, 0.05, 0.4), 'hull_dark')
    # sloped desktop
    F = Frame((0, -0.38, 0.60), 0.2)
    F.box(0, 0.39, 0.04, 1.64, 0.80, 0.08, 'hull_light', bevel=0.03, seg=2)
    F.box(0, 0.0, 0.05, 1.64, 0.04, 0.1, 'hull_dark', bevel=0.012)
    for x in (-0.76, 0.76):                               # bolts
        for v in (0.1, 0.7):
            F.cyl(x, v, 0.085, 0.015, 0.01, 'steel', verts=6)
    # keyboard
    F.box(-0.2, 0.2, 0.095, 0.74, 0.26, 0.03, 'hull_dark', bevel=0.01)
    for r in range(3):
        for i in range(12):
            F.box(-0.2 - 0.32 + i * 0.058, 0.2 - 0.07 + r * 0.07, 0.12, 0.046, 0.055, 0.02, 'keycap')
    F.box(-0.2, 0.2 - 0.12, 0.12, 0.3, 0.035, 0.02, 'keycap')
    # joystick + dials
    F.cyl(-0.7, 0.18, 0.1, 0.06, 0.04, 'hull_dark', verts=12)
    F.cyl(-0.7, 0.18, 0.15, 0.015, 0.1, 'steel', verts=8)
    sph(F.pt(-0.7, 0.18, 0.21), 0.035, 'btn_red', 8, 5)
    for k, u in enumerate((-0.74, -0.62)):
        F.cyl(u, 0.45, 0.1, 0.035, 0.03, 'accent_orange', verts=10)
        F.box(u, 0.46, 0.12, 0.008, 0.03, 0.01, 'black')
    # sliders
    for k, u in enumerate((0.26, 0.32, 0.38)):
        F.box(u, 0.18, 0.095, 0.012, 0.24, 0.012, 'black')
        F.box(u, 0.1 + k * 0.07, 0.11, 0.035, 0.03, 0.02, 'btn_amber')
    # button rows with LEDs
    cols = ('btn_red', 'btn_green', 'btn_amber', 'btn_blue')
    leds = ('glow_red', 'glow_green', 'glow_amber', 'glow_blue')
    for r in range(3):
        for i in range(6):
            F.cyl(0.46 + i * 0.065, 0.1 + r * 0.13, 0.1, 0.022, 0.025, cols[(i + r) % 4], verts=8)
        for i in range(6):
            F.box(0.46 + i * 0.065, 0.1 + r * 0.13 + 0.055, 0.092, 0.02, 0.012, 0.01, leds[(i * 2 + r) % 4])
    # riser arms + two screens
    for sx in (-0.42, 0.42):
        bx((sx, 0.3, 0.72), (0.12, 0.1, 0.18), 'hull_dark', bevel=0.015)
        FS = Frame((sx, 0.3, 0.80), -0.2)
        FS.box(0, 0, 0.17, 0.74, 0.07, 0.34, 'hull_dark', bevel=0.02, seg=2)
        FS.box(0, -0.04, 0.17, 0.64, 0.012, 0.27, 'glow_cyan_dim')
        for i in range(2):
            FS.box(0, -0.036, 0.015 + i * 0.33, 0.7, 0.01, 0.012, 'hull_light')
        if sx < 0:
            for i, h in enumerate((0.1, 0.17, 0.13, 0.2, 0.08, 0.15)):
                FS.box(-0.24 + i * 0.1, -0.05, 0.065 + h / 2, 0.06, 0.01, h, 'glow_cyan')
            FS.box(-0.0, -0.05, 0.29, 0.5, 0.01, 0.015, 'glow_cyan')
        else:
            for i in range(10):
                FS.box(-0.26 + i * 0.058, -0.05, 0.12 + 0.07 * math.sin(i * 0.8) + 0.05, 0.035, 0.01, 0.035, 'glow_green')
            FS.box(0, -0.05, 0.075, 0.55, 0.01, 0.012, 'glow_cyan')
            FS.cyl(0.22, -0.05, 0.25, 0.04, 0.01, 'glow_amber', axis='y', verts=12)
        led(FS.pt(0.32, -0.05, 0.03), 'glow_green', 0.02)


def b_wall_screen():
    bx((0, 0.02, 1.7), (1.4, 0.08, 1.6), 'hull_dark', bevel=0.04, seg=2)         # y -0.02..0.06
    bx((0, 0.03, 1.7), (1.3, 0.06, 1.5), 'hull', bevel=0.02)
    # display recess + content
    bx((0, -0.012, 1.78), (1.16, 0.014, 0.98), 'glow_cyan_dim')
    for i, h in enumerate((0.25, 0.4, 0.32, 0.55, 0.2, 0.45, 0.35)):
        bx((-0.45 + i * 0.15, -0.025, 1.38 + h / 2), (0.09, 0.012, h), 'glow_cyan')
    # line graph from steps
    for i in range(14):
        bx((-0.1 + i * 0.05, -0.025, 1.95 + 0.12 * math.sin(i * 0.7)), (0.035, 0.012, 0.035), 'glow_green')
    bx((0.2, -0.022, 1.88), (0.58, 0.012, 0.012), 'glow_cyan')
    bx((0.2, -0.022, 2.18), (0.58, 0.012, 0.012), 'glow_cyan')
    # gauge disc
    cy((-0.4, -0.024, 2.02), 0.14, 0.012, 'glow_amber', 'y', 20)
    cy((-0.4, -0.03, 2.02), 0.095, 0.012, 'glow_cyan_dim', 'y', 20)
    bx((-0.4, -0.036, 2.05), (0.016, 0.01, 0.1), 'glow_amber', rot=(0, 0.5, 0))
    # title bar + side list
    bx((0, -0.025, 2.22), (1.0, 0.012, 0.05), 'glow_white')
    for i in range(4):
        bx((0.45, -0.025, 1.46 + i * 0.07), (0.2, 0.012, 0.025), 'glow_green' if i % 2 else 'glow_cyan')
    # bottom control strip with buttons + leds
    bx((0, -0.03, 0.96), (1.2, 0.05, 0.1), 'hull_light', bevel=0.01)
    for i in range(8):
        cy((-0.5 + i * 0.1, -0.06, 0.96), 0.022, 0.025, ('btn_red', 'btn_green', 'btn_amber', 'btn_blue')[i % 4], 'y', 10)
    for i in range(4):
        led((0.46 + i * 0.04, -0.058, 0.96), ('glow_green', 'glow_green', 'glow_amber', 'glow_red')[i], 0.02)
    # vents top, bolts, brackets
    for i in range(8):
        bx((-0.45 + i * 0.13, -0.02, 2.46), (0.08, 0.012, 0.015), 'black')
    for x in (-0.66, 0.66):
        for z in (0.96, 2.44):
            cy((x, -0.025, z), 0.018, 0.02, 'steel', 'y', 6)
    bx((0, 0.075, 1.0), (0.6, 0.02, 0.1), 'hull_dark')       # back bracket (flat back at y=0.06+)
    bx((0, 0.04, 2.5), (1.2, 0.06, 0.03), 'hull_light')
    bx((0.66, 0, 1.7), (0.025, 0.01, 1.3), 'accent_orange')


def b_locker_row():
    bx((0, 0.02, 0.05), (1.76, 0.46, 0.1), 'hull_dark')
    bx((0, 0.04, 1.02), (1.8, 0.42, 1.9), 'hull_dark', bevel=0.02)
    bx((0, 0.0, 1.97), (1.8, 0.5, 0.06), 'hull_light', bevel=0.02)
    cols = ('accent_blue', 'accent_teal', 'accent_orange')
    for k in range(3):
        x = -0.6 + k * 0.6
        bx((x, -0.225, 1.0), (0.55, 0.04, 1.82), cols[k], bevel=0.02, seg=2)
        bx((x, -0.249, 1.0), (0.47, 0.01, 1.7), 'hull_light', bevel=0.01)       # raised door panel
        for i in range(7):                                                       # vent slots
            bx((x, -0.256, 1.62 + i * 0.045), (0.34, 0.012, 0.02), 'black')
        for i in range(4):                                                       # lower vents
            bx((x, -0.256, 0.26 + i * 0.04), (0.3, 0.012, 0.016), 'black')
        # handle
        tube((x + 0.16, -0.27, 1.0), (x + 0.16, -0.27, 1.25), 0.014, 'steel', 8)
        for z in (1.0, 1.25):
            bx((x + 0.16, -0.26, z), (0.03, 0.04, 0.03), 'steel')
        # lock + name plate + LED
        cy((x + 0.16, -0.26, 1.35), 0.025, 0.02, 'black', 'y', 10)
        bx((x, -0.26, 1.45), (0.3, 0.012, 0.09), 'white', bevel=0.005)
        bx((x - 0.04, -0.267, 1.45), (0.16, 0.008, 0.02), 'hull_dark')
        bx((x - 0.04, -0.267, 1.41), (0.1, 0.008, 0.012), 'hull')
        led((x + 0.17, -0.268, 1.47), ('glow_green', 'glow_amber', 'glow_green')[k], 0.028)
        # number plate + hinges
        bx((x - 0.18, -0.26, 1.78), (0.1, 0.01, 0.06), 'hull_dark')
        bx((x - 0.18, -0.267, 1.78), (0.04, 0.008, 0.035), 'glow_cyan')
        for z in (0.35, 1.0, 1.65):
            cy((x - 0.265, -0.245, z), 0.016, 0.1, 'steel', 'z', 8)
        for sx in (-0.24, 0.24):
            for z in (0.16, 1.88):
                cy((x + sx, -0.25, z), 0.011, 0.014, 'steel', 'y', 6)
    # kick stripe + side warning
    bx((0, -0.235, 0.12), (1.8, 0.02, 0.05), 'accent_yellow')
    for i in range(12):
        bx((-0.83 + i * 0.151, -0.246, 0.12), (0.05, 0.01, 0.052), 'black', rot=(0, 0.6, 0))
    for sx in (-0.905, 0.905):
        bx((sx, 0.0, 1.0), (0.012, 0.3, 1.5), 'hull')


def b_pipe_run():
    bx((0, 0.18, 1.1), (2.0, 0.04, 2.2), 'hull_dark', bevel=0.015)
    for z in (0.3, 1.0, 1.9):
        bx((0, 0.185, z), (2.0, 0.045, 0.06), 'hull')
    for x in (-0.9, 0.9):
        for z in (0.1, 1.1, 2.1):
            cy((x, 0.16, z), 0.02, 0.02, 'steel', 'y', 6)
    spec = [(0.5, 0.07, 'pipe_a'), (1.2, 0.1, 'pipe_b'), (1.82, 0.05, 'pipe_c')]
    for z, r, m in spec:
        cy((0, 0.09, z), r, 1.96, m, 'x', 16)
        for x in (-0.7, -0.15, 0.55, 0.9):                                      # flanges + bolts
            cy((x, 0.09, z), r * 1.35, 0.045, 'steel', 'x', 16)
            for a in range(4):
                cy((x, 0.09 + math.cos(a * PI / 2 + 0.78) * r * 1.25, z + math.sin(a * PI / 2 + 0.78) * r * 1.25),
                   0.011, 0.055, 'hull_dark', 'x', 6)
        for x in (-0.45, 0.75):                                                 # colour bands
            cy((x, 0.09, z), r * 1.08, 0.07, 'accent_yellow' if m != 'pipe_b' else 'black', 'x', 16)
        for x in (-0.3, 0.3):                                                   # clamps to plate
            bx((x, 0.14, z), (0.05, 0.07, r * 2.5), 'hull_dark')
    # vertical drop on the front
    cy((0.7, -0.07, 1.0), 0.075, 1.9, 'pipe_b', 'z', 16)
    tube((0.7, 0.09, 1.82), (0.7, -0.07, 1.82), 0.05, 'pipe_c', 14)
    sph((0.7, -0.07, 1.82), 0.062, 'pipe_c', 12, 8)
    for z in (0.2, 0.55, 1.1, 1.55):
        cy((0.7, -0.07, z), 0.1, 0.045, 'steel', 'z', 16)
    cy((0.7, -0.07, 0.075), 0.1, 0.05, 'hull_dark', 'z', 16)
    for z in (0.4, 1.4):
        cy((0.7, -0.07, z), 0.082, 0.06, 'accent_yellow', 'z', 16)
    # valve on the mid pipe: stem + hand wheel
    cy((-0.45, 0.09, 1.34), 0.025, 0.2, 'steel', 'z', 8)
    cy((-0.45, 0.09, 1.2 + 0.2), 0.12, 0.025, 'accent_red', 'z', 20)
    for a in range(3):
        bx((-0.45, 0.09, 1.42), (0.22, 0.02, 0.02), 'accent_red', rot=(0, 0, a * PI / 3))
    cy((-0.45, 0.09, 1.28), 0.06, 0.1, 'hull_dark', 'z', 12)
    # gauge on the small pipe
    cy((-0.15, 0.09, 1.93), 0.015, 0.1, 'steel', 'z', 8)
    cy((-0.15, 0.0, 1.99), 0.07, 0.04, 'steel', 'y', 16)
    cy((-0.15, -0.025, 1.99), 0.055, 0.012, 'white', 'y', 16)
    bx((-0.15, -0.034, 1.99), (0.01, 0.008, 0.05), 'glow_red', rot=(0, 0.7, 0))
    # bottom pipe valve box
    bx((-0.7, 0.09, 0.5), (0.18, 0.18, 0.18), 'hull_dark', bevel=0.02)
    led((-0.7, -0.005, 0.54), 'glow_green')
    led((-0.7, -0.005, 0.46), 'glow_red')
    # glowing leak indicator + warning plate
    bx((-0.6, 0.15, 0.95), (0.3, 0.01, 0.12), 'accent_yellow')
    for i in range(5):
        bx((-0.7 + i * 0.07, 0.143, 0.95), (0.025, 0.008, 0.125), 'black', rot=(0, 0.5, 0))


def b_chair():
    # star base + casters
    bx((0, 0, 0.1), (0.1, 0.1, 0.05), 'hull_dark', bevel=0.01)
    for i in range(5):
        a = i * 2 * PI / 5 + PI / 2
        x, y = math.cos(a) * 0.25, math.sin(a) * 0.25
        bx((x / 2, y / 2, 0.11), (0.27, 0.055, 0.045), 'hull_dark', bevel=0.012, rot=(0, 0, a))
        cy((x, y, 0.1), 0.02, 0.07, 'hull', verts=8)
        sph((x, y, 0.045), (0.035, 0.035, 0.045), 'rubber', 8, 5)
    cy((0, 0, 0.3), 0.04, 0.34, 'steel', verts=12)
    cy((0, 0, 0.2), 0.055, 0.12, 'hull_dark', verts=12)
    bx((0.08, -0.06, 0.34), (0.07, 0.04, 0.02), 'accent_orange')      # lever
    # seat
    bx((0, 0, 0.43), (0.5, 0.48, 0.07), 'hull_dark', bevel=0.03, seg=2)
    bx((0, -0.01, 0.485), (0.46, 0.44, 0.07), 'accent_blue', bevel=0.03, seg=2)
    bx((0, -0.235, 0.485), (0.3, 0.02, 0.04), 'accent_teal')
    # back
    bx((0, 0.24, 0.52), (0.14, 0.05, 0.14), 'hull_dark')
    bx((0, 0.27, 0.68), (0.48, 0.07, 0.34), 'hull_dark', bevel=0.03, seg=2, rot=(-0.12, 0, 0))
    bx((0, 0.255, 0.69), (0.42, 0.06, 0.29), 'accent_blue', bevel=0.03, seg=2, rot=(-0.12, 0, 0))
    bx((0, 0.285, 0.84), (0.3, 0.06, 0.1), 'accent_blue', bevel=0.03, seg=2, rot=(-0.12, 0, 0))   # headrest
    bx((0, 0.23, 0.74), (0.05, 0.03, 0.2), 'hull_light', rot=(-0.12, 0, 0))
    # arms
    for sx in (-0.27, 0.27):
        bx((sx, 0.1, 0.56), (0.035, 0.035, 0.18), 'hull')
        bx((sx, 0.0, 0.66), (0.07, 0.34, 0.04), 'hull_dark', bevel=0.015)
        bx((sx, -0.02, 0.69), (0.065, 0.28, 0.02), 'accent_orange', bevel=0.008)
        bx((sx * 0.65, 0.1, 0.46), (0.08, 0.03, 0.03), 'hull')
    # bolts / seam
    for sx in (-0.18, 0.18):
        cy((sx, 0.23, 0.62), 0.012, 0.02, 'steel', 'y', 6)
    bx((0, -0.22, 0.425), (0.4, 0.015, 0.02), 'glow_cyan')


def b_med_bed():
    bx((0, 0, 0.14), (1.7, 0.5, 0.2), 'hull_dark', bevel=0.02)
    for x in (-0.75, 0.75):
        for y in (-0.22, 0.22):
            cy((x, y, 0.07), 0.05, 0.1, 'rubber', 'z', 10)
            cy((x, y, 0.13), 0.02, 0.06, 'steel', verts=8)
    bx((0, 0, 0.3), (1.95, 0.86, 0.08), 'hull_light', bevel=0.03, seg=2)
    bx((0, 0.01, 0.4), (1.88, 0.78, 0.13), 'mattress', bevel=0.05, seg=2)
    bx((0.35, 0.0, 0.47), (1.1, 0.82, 0.07), 'blanket', bevel=0.03, seg=2)       # blanket
    for i in range(5):
        bx((-0.1 + i * 0.01, 0.0, 0.47), (0.02, 0.83, 0.075), 'accent_teal_d')
    bx((-0.72, 0.0, 0.52), (0.4, 0.5, 0.1), 'pillow', bevel=0.045, seg=2)          # pillow
    # head & foot boards
    bx((-0.99, 0, 0.5), (0.05, 0.86, 0.42), 'hull', bevel=0.02)
    bx((0.99, 0, 0.46), (0.05, 0.86, 0.34), 'hull', bevel=0.02)
    # side rails
    for sy in (-0.43, 0.43):
        for x in (-0.5, 0.4):
            bx((x, sy, 0.46), (0.04, 0.04, 0.22), 'steel')
        bx((-0.05, sy, 0.58), (1.1, 0.035, 0.04), 'steel', bevel=0.012)
        bx((-0.05, sy, 0.5), (1.1, 0.03, 0.03), 'steel')
        bx((-0.05, sy - (0.03 if sy < 0 else -0.03), 0.58), (0.12, 0.03, 0.05), 'accent_orange')
    # foot control panel
    bx((0.99, -0.2, 0.62), (0.06, 0.28, 0.14), 'hull_dark', bevel=0.01)
    for i in range(4):
        cy((1.025, -0.3 + i * 0.065, 0.62), 0.02, 0.02, ('btn_red', 'btn_green', 'btn_amber', 'btn_blue')[i], 'x', 8)
        led((1.025, -0.3 + i * 0.065, 0.66), ('glow_red', 'glow_green', 'glow_amber', 'glow_blue')[i], 0.015, 0.01)
    bx((0, -0.44, 0.22), (1.5, 0.02, 0.05), 'glow_cyan_dim')
    # monitor arm (back-left), screen faces front
    bxz((-0.38, 0.4, 0.3), (0.07, 0.07, 0.5), 'hull_dark', bevel=0.012)
    bx((-0.38, 0.28, 0.78), (0.06, 0.28, 0.05), 'hull_dark', bevel=0.012)
    cy((-0.38, 0.4, 0.78), 0.06, 0.05, 'hull', verts=12)
    bx((-0.38, 0.13, 0.64), (0.46, 0.06, 0.3), 'hull_dark', bevel=0.02, seg=2)
    bx((-0.38, 0.098, 0.64), (0.4, 0.012, 0.24), 'glow_cyan_dim')
    # heartbeat trace
    pts = [0, 0.02, 0.0, -0.03, 0.1, -0.06, 0.0, 0.02, 0.0, 0.0, 0.01, 0.0]
    for i, p in enumerate(pts):
        bx((-0.54 + i * 0.027, 0.09, 0.66 + p), (0.022, 0.01, 0.022 + abs(p) * 0.4), 'glow_green')
    led((-0.54, 0.09, 0.57), 'glow_red', 0.03)
    for i in range(3):
        bx((-0.28 + i * 0.045, 0.09, 0.57), (0.03, 0.01, 0.02), 'glow_cyan')
    # IV hook + cable
    tube((-0.2, 0.4, 0.8), (-0.05, 0.42, 0.62), 0.008, 'black', 6)
    tube((-0.05, 0.42, 0.62), (0.1, 0.4, 0.35), 0.008, 'black', 6)


def b_planter():
    for x in (-0.68, 0.68):
        for y in (-0.2, 0.2):
            bxz((x, y, 0), (0.07, 0.07, 0.38), 'hull_dark', bevel=0.01)
        bx((x, 0, 0.12), (0.06, 0.4, 0.04), 'hull_dark')
    bx((0, 0, 0.55), (1.56, 0.56, 0.3), 'hull', bevel=0.04, seg=2)
    bx((0, 0, 0.71), (1.62, 0.6, 0.04), 'hull_light', bevel=0.015)
    bx((0, 0, 0.705), (1.5, 0.48, 0.05), 'soil')
    for i in range(10):
        bx((-0.7 + i * 0.155, -0.31, 0.55), (0.08, 0.012, 0.02), 'black')
    bx((0, -0.292, 0.62), (1.5, 0.02, 0.035), 'accent_teal')
    # front status panel
    bx((0.55, -0.292, 0.5), (0.28, 0.015, 0.14), 'hull_dark', bevel=0.008)
    bx((0.53, -0.3, 0.52), (0.14, 0.008, 0.07), 'glow_green')
    led((0.64, -0.3, 0.5), 'glow_blue', 0.025)
    led((0.64, -0.3, 0.46), 'glow_amber', 0.02)
    # water line
    tube((-0.8, 0.28, 0.4), (-0.5, 0.28, 0.4), 0.025, 'pipe_c', 8)
    tube((-0.5, 0.28, 0.4), (-0.5, 0.28, 0.6), 0.025, 'pipe_c', 8)
    cy((-0.5, 0.3, 0.5), 0.045, 0.04, 'accent_red', 'z', 10)
    rnd = random.Random(4)
    for i in range(5):
        x = -0.58 + i * 0.29
        y = (-0.08, 0.06)[i % 2]
        base = (x, y, 0.73)
        for k in range(7):                                          # leaf cones fanning outward
            a = k * 2 * PI / 7 + rnd.random()
            tilt = 0.7 + rnd.random() * 0.25
            L = 0.28 + rnd.random() * 0.08
            c = (x + math.cos(a) * L * 0.4 * math.sin(tilt) * 0.5, y + math.sin(a) * L * 0.2, 0.73 + L * 0.5 * math.cos(tilt) + 0.02)
            cy(c, 0.065, L, ('leaf_a', 'leaf_b', 'leaf_c')[(i + k) % 3], r2=0.004, verts=6,
               rot=(math.sin(a) * tilt * -1, math.cos(a) * tilt, 0))
        sph((x, y, 0.82), (0.11, 0.1, 0.1), ('leaf_c', 'leaf_a')[i % 2], 8, 5)
        if i % 2 == 0:
            for k in range(3):
                a = k * 2.1 + i
                sph((x + math.cos(a) * 0.09, y + math.sin(a) * 0.08 - 0.03, 0.8 + 0.03 * k), 0.035, 'fruit', 8, 5)
    # grow-light gantry
    for x in (-0.75, 0.75):
        bxz((x, 0, 0.72), (0.06, 0.06, 0.24), 'hull_dark', bevel=0.01)
        bx((x, 0, 0.97), (0.09, 0.18, 0.06), 'hull_dark', bevel=0.01)
    bx((0, 0, 0.985), (1.6, 0.16, 0.06), 'hull_light', bevel=0.02, seg=2)
    bx((0, 0, 0.946), (1.46, 0.1, 0.02), 'glow_grow')
    for i in range(7):
        bx((-0.6 + i * 0.2, -0.083, 0.985), (0.07, 0.012, 0.025), 'black')
    led((0.7, -0.085, 0.985), 'glow_green', 0.025)


def b_server_rack():
    bx((0, 0.05, 0.05), (0.8, 0.6, 0.1), 'hull_dark', bevel=0.01)
    for x in (-0.36, 0.36):
        for y in (-0.22, 0.32):
            cy((x, y, 0.02), 0.03, 0.04, 'rubber', verts=8)
    bx((0, 0.07, 1.0), (0.78, 0.56, 1.8), 'hull', bevel=0.02, seg=1)
    bx((0, 0.04, 1.98), (0.8, 0.66, 0.05), 'hull_dark', bevel=0.015)
    for x in (-0.395, 0.395):
        for z in range(10):
            bx((x, 0.07, 0.35 + z * 0.16), (0.01, 0.42, 0.06), 'black')
        for z in range(2):
            bx((x * 1.0, -0.2, 0.5 + z * 1.0), (0.012, 0.03, 0.4), 'steel')
    # front uprights
    for x in (-0.38, 0.38):
        bx((x, -0.34, 1.0), (0.06, 0.04, 1.85), 'hull_dark')
    rnd = random.Random(7)
    ledm = ('glow_green', 'glow_green', 'glow_blue', 'glow_blue', 'glow_amber')
    for u in range(8):
        z = 0.2 + u * 0.19
        bx((0, -0.325, z + 0.08), (0.7, 0.03, 0.17), ('hull_light', 'hull')[u % 2], bevel=0.008)
        if u % 3 == 0:                                 # vent slots
            for k in range(6):
                bx((-0.15, -0.343, z + 0.035 + k * 0.025), (0.3, 0.01, 0.012), 'black')
        else:
            for k in range(3):
                bx((-0.13, -0.343, z + 0.045 + k * 0.045), (0.34, 0.01, 0.025), 'hull_dark', bevel=0.005)
        # drive bays
        for k in range(4):
            bx((0.04 + k * 0.075, -0.343, z + 0.06), (0.06, 0.012, 0.075), 'hull_dark', bevel=0.004)
        # LED rows (two rows)
        for r in range(2):
            for k in range(8):
                m = ledm[rnd.randrange(5)] if rnd.random() > 0.15 else 'black'
                bx((-0.3 + k * 0.035, -0.345, z + 0.125 - r * 0.04), (0.02, 0.01, 0.02), m)
        bx((0.32, -0.345, z + 0.04), (0.03, 0.012, 0.035), 'steel')   # handle
        cy((-0.32, -0.345, z + 0.04), 0.012, 0.012, 'steel', 'y', 6)
        led((0.3, -0.347, z + 0.125), ('glow_green', 'glow_green', 'glow_amber', 'glow_blue')[u % 4], 0.022)
    # top fan + cables
    cy((0, 0.04, 2.02), 0.14, 0.03, 'hull_dark', verts=20)
    for a in range(4):
        bx((0, 0.04, 2.04), (0.26, 0.03, 0.01), 'steel', rot=(0, 0, a * PI / 4))
    tube((0.3, 0.2, 2.0), (0.3, 0.2, 2.2 - 0.2), 0.02, 'black', 8)
    tube((0.3, 0.0, 1.95), (0.38, -0.2, 1.7), 0.02, 'accent_blue', 8)
    tube((0.38, -0.2, 1.7), (0.38, -0.34, 1.4), 0.02, 'accent_blue', 8)
    bx((0, -0.355, 1.92), (0.5, 0.012, 0.045), 'white', bevel=0.004)
    bx((-0.1, -0.362, 1.92), (0.25, 0.008, 0.015), 'hull_dark')
    led((0.2, -0.362, 1.92), 'glow_green', 0.022)


def b_cryo_pod():
    cy((0, 0, 0.12), 0.46, 0.24, 'hull_dark', verts=28)
    cy((0, 0, 0.27), 0.42, 0.06, 'accent_teal', verts=28)
    bx((0, -0.2, 0.15), (0.78, 0.42, 0.28), 'hull', bevel=0.04, seg=2)                      # front plinth block
    # control panel on plinth
    bx((0, -0.415, 0.16), (0.5, 0.03, 0.2), 'hull_dark', bevel=0.01)
    bx((-0.1, -0.434, 0.18), (0.22, 0.01, 0.1), 'glow_cyan')
    for i in range(3):
        bx((-0.16 + i * 0.07, -0.44, 0.18 + math.sin(i * 1.5) * 0.02), (0.04, 0.01, 0.03 + 0.02 * i), 'glow_green')
    for i in range(4):
        cy((0.1 + (i % 2) * 0.07, -0.435, 0.12 + (i // 2) * 0.07), 0.02, 0.02, ('btn_red', 'btn_green', 'btn_amber', 'btn_blue')[i], 'y', 8)
    led((0.16, -0.44, 0.22), 'glow_blue', 0.02)
    # shell back
    cy((0, 0.04, 1.1), 0.43, 1.7, 'hull', verts=28)
    sph((0, 0.04, 1.95), (0.43, 0.43, 0.2), 'hull', 20, 8)
    cy((0, 0.04, 2.0), 0.14, 0.12, 'hull_dark', verts=16)
    cy((0, 0.04, 2.07), 0.06, 0.08, 'steel', verts=10)
    cy((0, 0.04, 2.12), 0.025, 0.02, 'glow_cyan', verts=8)
    # window frame + glow glass
    bx((0, -0.31, 1.2), (0.62, 0.1, 1.38), 'glass_frame', bevel=0.05, seg=2)
    bx((0, -0.372, 1.2), (0.5, 0.012, 1.26), 'glow_blue_glass', bevel=0.02)
    for i in range(5):                                           # frost streaks
        bx((-0.14 + i * 0.07, -0.381, 0.95 + i * 0.1), (0.035, 0.008, 0.28), 'frost', bevel=0.003)
    bx((0, -0.378, 1.78), (0.5, 0.008, 0.04), 'glow_cyan')
    for z in (0.62, 1.78):
        for x in (-0.24, 0.24):
            cy((x, -0.382, z), 0.014, 0.014, 'steel', 'y', 6)
    # rings round the capsule
    for z in (0.5, 1.1, 1.75):
        cy((0, 0.04, z), 0.455, 0.05, 'hull_light', verts=28)
    # side tubes with elbows
    for sx in (-1, 1):
        x = sx * 0.5
        tube((x, 0.0, 0.3), (x, 0.0, 1.85), 0.04, ('pipe_c', 'pipe_b')[sx > 0], 10)
        sph((x, 0.0, 1.88), 0.055, 'steel', 10, 6)
        tube((x, 0.0, 1.88), (sx * 0.2, 0.04, 2.05), 0.035, ('pipe_c', 'pipe_b')[sx > 0], 10)
        for z in (0.5, 1.0, 1.5):
            cy((x, 0.0, z), 0.055, 0.04, 'steel', verts=10)
        bx((sx * 0.45, 0.0, 0.3), (0.08, 0.12, 0.1), 'hull_dark')
        bx((x, 0.03, 1.2), (0.05, 0.09, 0.05), 'hull_dark')
    for sx in (-1, 1):
        tube((sx * 0.46, 0.1, 0.3), (sx * 0.2, 0.3, 0.2), 0.03, 'black', 8)
    bx((0, 0.4, 0.5), (0.5, 0.08, 0.5), 'hull_dark', bevel=0.02)
    led((0, -0.2, 0.3), 'glow_cyan', 0.02)


def hazard_x(cx, y, cz, w, h, face=-1):
    """Yellow strip with black diagonal bars on a face looking along y (face -1 = -Y)."""
    bx((cx, y, cz), (w, 0.012, h), 'strap')
    n = int(w / 0.07)
    for i in range(n):
        bx((cx - w / 2 + 0.035 + i * 0.07, y + face * 0.003, cz), (0.028, 0.012, h * 1.15), 'black', rot=(0, 0.6, 0))
    bx((cx, y, cz + h / 2 + 0.012), (w + 0.01, 0.014, 0.025), 'crate_d')
    bx((cx, y, cz - h / 2 - 0.012), (w + 0.01, 0.014, 0.025), 'crate_d')


def crate_box(c, s, m, md, rot=0.0, hazard=True, strap=False):
    x, y, z0 = c
    sx, sy, sz = s
    zc = z0 + sz / 2
    bx((x, y, zc), (sx, sy, sz), m, bevel=0.03, seg=2, rot=(0, 0, rot))
    # corner beams (rotate the offsets)
    ca, sa = math.cos(rot), math.sin(rot)

    def rp(dx, dy):
        return (x + dx * ca - dy * sa, y + dx * sa + dy * ca)
    for dx in (-1, 1):
        for dy in (-1, 1):
            px, py = rp(dx * (sx / 2), dy * (sy / 2))
            bx((px, py, zc), (0.07, 0.07, sz + 0.02), md, bevel=0.01, rot=(0, 0, rot))
    for dz in (0.02, sz - 0.02):
        for dy in (-1, 1):
            px, py = rp(0, dy * sy / 2)
            bx((px, py, z0 + dz), (sx, 0.06, 0.06), md, bevel=0.01, rot=(0, 0, rot))
        for dx in (-1, 1):
            px, py = rp(dx * sx / 2, 0)
            bx((px, py, z0 + dz), (0.06, sy, 0.06), md, bevel=0.01, rot=(0, 0, rot))
    # front face details (-Y local)
    fx, fy = rp(0, -sy / 2 - 0.012)
    bx((fx, fy, zc), (sx * 0.62, 0.016, sz * 0.62), md, bevel=0.008, rot=(0, 0, rot))     # raised panel
    bx((fx, fy - 0.006 * ca, zc), (sx * 0.5, 0.02, sz * 0.5), m, bevel=0.008, rot=(0, 0, rot))
    # slot handles
    for dx in (-1, 1):
        px, py = rp(dx * sx * 0.38, -sy / 2 - 0.016)
        bx((px, py, zc + sz * 0.1), (0.1, 0.015, 0.035), 'black', rot=(0, 0, rot))
    # label plate
    lx, ly = rp(-sx * 0.2, -sy / 2 - 0.022)
    bx((lx, ly, z0 + sz * 0.8), (0.22, 0.01, 0.1), 'white', rot=(0, 0, rot))
    bx((lx - 0.03 * ca, ly, z0 + sz * 0.8), (0.12, 0.012, 0.018), 'black', rot=(0, 0, rot))
    # bolts
    for dx in (-0.4, 0.4):
        for dz in (0.2, 0.8):
            px, py = rp(dx * sx, -sy / 2 - 0.02)
            cy((px, py, z0 + sz * dz), 0.014, 0.014, 'steel', 'y', 6, rot=(PI / 2, 0, rot))
    if strap:
        for dx in (-0.25, 0.25):
            px, py = rp(dx * sx, 0)
            bx((px, py, z0 + sz + 0.004), (0.06, sy + 0.03, 0.012), 'strap', rot=(0, 0, rot))
            fx2, fy2 = rp(dx * sx, -sy / 2 - 0.018)
            bx((fx2, fy2, zc), (0.06, 0.012, sz + 0.02), 'strap', rot=(0, 0, rot))
            bx((fx2, fy2 - 0.01, zc), (0.045, 0.01, 0.04), 'steel', rot=(0, 0, rot))      # buckle


def b_crate_stack():
    crate_box((-0.0, 0, 0), (1.3, 1.0, 0.7), 'crate', 'crate_d', hazard=False, strap=True)
    hazard_x(0.0, -0.5 - 0.034, 0.12, 1.1, 0.1)
    crate_box((-0.22, 0.0, 0.7), (0.8, 0.7, 0.7), 'crate_o', 'crate_o_d', rot=0.12, strap=True)
    crate_box((0.45, -0.05, 0.7), (0.4, 0.4, 0.4), 'crate_d', 'black', rot=-0.2)
    # stencil stripes on the side of the big crate + pallet feet
    for z in (0.12, 0.25):
        bx((0.658, 0.0, z), (0.01, 0.8, 0.045), 'strap')
    for x in (-0.55, 0.0, 0.55):
        bx((x, 0, 0.02), (0.18, 1.02, 0.04), 'hull_dark')
    bx((-0.5, -0.5, 0.6), (0.13, 0.012, 0.13), 'accent_red')
    bx((-0.5, -0.511, 0.6), (0.016, 0.008, 0.07), 'white')
    bx((-0.5, -0.511, 0.545), (0.016, 0.008, 0.016), 'white')


def barrel(c, r, h, m, lid_m='hull_dark', seed=0):
    x, y, z0 = c
    cy((x, y, z0 + h / 2), r, h, m, verts=20)
    for dz in (0.07, 0.5, 0.93):                                  # ribs
        cy((x, y, z0 + h * dz), r * 1.04, 0.045, 'steel', verts=20)
    cy((x, y, z0 + h + 0.015), r * 0.95, 0.03, lid_m, verts=20)
    cy((x, y, z0 + h + 0.04), r * 0.8, 0.02, m, verts=20)
    cy((x + r * 0.35, y + r * 0.2, z0 + h + 0.07), 0.045, 0.06, 'steel', verts=10)     # bung cap
    cy((x + r * 0.35, y + r * 0.2, z0 + h + 0.105), 0.03, 0.02, 'accent_yellow', verts=8)
    cy((x - r * 0.4, y - r * 0.1, z0 + h + 0.06), 0.03, 0.04, 'black', verts=8)
    # hazard band (alternating segments)
    n = 16
    for i in range(n):
        a = i * 2 * PI / n
        bx((x + math.cos(a) * r * 1.0, y + math.sin(a) * r * 1.0, z0 + h * 0.3),
           (0.015 + 0.005, 2 * PI * r / n * 1.03, 0.13), 'strap' if i % 2 == 0 else 'black', rot=(0, 0, a))
    # label facing front
    bx((x, y - r - 0.012, z0 + h * 0.66), (r * 1.0, 0.012, 0.16), 'white', bevel=0.004)
    bx((x - 0.04, y - r - 0.02, z0 + h * 0.68), (r * 0.6, 0.008, 0.025), 'black')
    bx((x - 0.04, y - r - 0.02, z0 + h * 0.63), (r * 0.4, 0.008, 0.02), 'accent_red')
    bx((x + r * 0.35, y - r - 0.02, z0 + h * 0.66), (0.05, 0.008, 0.05), 'glow_amber')
    # carry handle ring
    tube((x - r, y, z0 + h * 0.8), (x - r - 0.04, y, z0 + h * 0.8), 0.012, 'steel', 6)


def b_barrel_set():
    barrel((-0.25, 0.02, 0), 0.24, 1.0, 'barrel_red', seed=1)
    barrel((0.26, -0.02, 0), 0.23, 0.88, 'barrel_blue', seed=2)
    # drip tray / pallet
    bx((0, 0, 0.012), (1.0, 0.56, 0.024), 'hull_dark', bevel=0.008)
    # hose between them
    tube((-0.06, -0.06, 0.8), (0.05, -0.08, 0.65), 0.014, 'black', 6)
    bx((0.4, -0.27, 0.03), (0.1, 0.03, 0.06), 'accent_yellow')


def b_power_box():
    bx((0, 0, 0.05), (1.2, 0.5, 0.1), 'hull_dark', bevel=0.012)
    bx((0, 0.03, 0.95), (1.18, 0.4, 1.7), 'hull', bevel=0.03, seg=2)
    bx((0, 0.0, 1.82), (1.2, 0.46, 0.06), 'hull_dark', bevel=0.015)
    # doors
    for sx in (-1, 1):
        bx((sx * 0.29, -0.2, 1.0), (0.55, 0.03, 1.5), 'hull_light', bevel=0.02, seg=2)
        bx((sx * 0.29, -0.222, 1.0), (0.47, 0.014, 1.4), 'hull', bevel=0.01)
        for i in range(6):                                           # vents
            bx((sx * 0.29, -0.232, 1.55 + i * 0.04), (0.34, 0.01, 0.016), 'black')
        for z in (0.45, 1.55):
            cy((sx * 0.58, -0.2, z), 0.014, 0.16, 'steel', 'z', 8)
    # handles
    for x in (-0.05, 0.05):
        bx((x, -0.24, 1.0), (0.025, 0.035, 0.24), 'accent_red', bevel=0.008)
    cy((0, -0.225, 1.2), 0.03, 0.02, 'steel', 'y', 10)
    # breaker window
    bx((-0.29, -0.236, 1.2), (0.42, 0.012, 0.3), 'hull_dark', bevel=0.005)
    for r in range(2):
        for i in range(8):
            bx((-0.43 + i * 0.04, -0.246, 1.1 + r * 0.14), (0.026, 0.01, 0.08), 'black')
            up = (i + r) % 3 != 0
            bx((-0.43 + i * 0.04, -0.252, 1.12 + r * 0.14 + (0.02 if up else -0.01)), (0.018, 0.012, 0.035),
               'btn_red' if up else 'btn_green')
        led((-0.1, -0.25, 1.1 + r * 0.14), ('glow_red', 'glow_green')[r], 0.022)
    # status lamps
    for i, m in enumerate(('glow_green', 'glow_amber', 'glow_red')):
        led((0.2 + i * 0.07, -0.236, 1.56), m, 0.04, 0.02)
    # meters
    for i in range(2):
        cy((0.28 + i * 0.16, -0.238, 1.35), 0.055, 0.02, 'steel', 'y', 14)
        cy((0.28 + i * 0.16, -0.246, 1.35), 0.043, 0.012, 'white', 'y', 14)
        bx((0.28 + i * 0.16, -0.254, 1.36), (0.008, 0.008, 0.04), 'glow_red', rot=(0, 0.6 + i, 0))
    # warning diamond sign
    bx((0.35, -0.236, 1.0), (0.2, 0.012, 0.2), 'accent_yellow', rot=(0, PI / 4, 0), bevel=0.01)
    bx((0.35, -0.244, 1.0), (0.17, 0.012, 0.17), 'black', rot=(0, PI / 4, 0))
    bx((0.35, -0.25, 1.0), (0.15, 0.012, 0.15), 'accent_yellow', rot=(0, PI / 4, 0))
    bx((0.35, -0.258, 1.02), (0.022, 0.01, 0.07), 'black')
    bx((0.35, -0.258, 0.95), (0.025, 0.01, 0.025), 'black')
    # hazard stripe at bottom
    hazard_x(0, -0.231, 0.28, 1.1, 0.12)
    # top conduit + cables down to the floor
    cy((0.0, 0.05, 1.9), 0.04, 1.0, 'steel', 'x', 12)
    for x in (-0.35, 0.35):
        cy((x, 0.05, 1.86), 0.05, 0.04, 'hull_dark', 'x', 12)
    for x, col in ((0.45, 'accent_red'), (0.5, 'black'), (0.55, 'accent_blue')):
        pass
    for k, m in enumerate(('accent_red', 'black', 'accent_yellow', 'accent_blue')):
        x = 0.63 + (k % 2) * 0.04
        tube((x, 0.1 - k * 0.015, 0.95), (x + 0.0, 0.1 - k * 0.015, 0.2), 0.026, m, 8)
        tube((x, 0.1 - k * 0.015, 0.2), (x + 0.02 + k * 0.01, -0.15 + k * 0.05, 0.02), 0.026, m, 8)
        sph((x, 0.1 - k * 0.015, 0.2), 0.026, m, 8, 5)
    bx((0.62, 0.05, 1.0), (0.04, 0.2, 0.06), 'hull_dark')
    for x in (-0.58, 0.58):
        for z in (0.2, 1.75):
            cy((x, -0.19, z), 0.013, 0.015, 'steel', 'y', 6)
    # side vent
    for i in range(8):
        bx((-0.605, 0.0, 0.8 + i * 0.07), (0.012, 0.22, 0.02), 'black')


def b_reactor_ring():
    ring(0.8, 1.3, 0.0, 0.3, 'hull_dark', 48)
    ring(0.84, 1.24, 0.3, 0.55, 'hull', 48)
    ring(0.8, 1.3, 0.85, 0.12, 'hull_light', 48)
    ring(0.8, 1.3, 0.97, 0.05, 'accent_orange', 48)
    # glowing inner strip + outer vents
    ring(0.79, 0.835, 0.42, 0.12, 'glow_orange', 48)
    ring(0.79, 0.835, 0.7, 0.05, 'glow_orange', 48)
    n = 16
    for i in range(n):
        a = i * 2 * PI / n
        ca, sa = math.cos(a), math.sin(a)
        # buttresses
        a2 = a + PI / n
        bx((ca * 1.2, sa * 1.2, 0.5), (0.2, 0.16, 0.8), 'hull_dark', rot=(0, 0, a), bevel=0.02) if i % 2 == 0 else None
        # vents between buttresses
        if i % 2 == 1:
            bx((math.cos(a) * 1.245, math.sin(a) * 1.245, 0.55), (0.014, 0.2, 0.2), 'glow_orange', rot=(0, 0, a))
            for k in range(4):
                bx((math.cos(a) * 1.255, math.sin(a) * 1.255, 0.46 + k * 0.06), (0.012, 0.22, 0.018), 'black', rot=(0, 0, a))
    # bolts on the top and bottom rims
    for i in range(24):
        a = i * 2 * PI / 24
        cy((math.cos(a) * 1.18, math.sin(a) * 1.18, 1.04), 0.02, 0.03, 'steel', verts=6)
        cy((math.cos(a) * 0.92, math.sin(a) * 0.92, 1.04), 0.016, 0.025, 'steel', verts=6)
    # heat-sink fins ring on top
    for i in range(24):
        a = i * 2 * PI / 24 + 0.05
        h = 0.3 + (0.12 if i % 3 == 0 else 0.0)
        bx((math.cos(a) * 1.02, math.sin(a) * 1.02, 1.04 + h / 2), (0.3, 0.04, h), 'hull_light' if i % 2 else 'steel',
           rot=(0, 0, a + PI / 2), bevel=0.008)
    for i in range(8):                                   # accent caps on tallest fins
        a = i * 3 * 2 * PI / 24 + 0.05
        bx((math.cos(a) * 1.02, math.sin(a) * 1.02, 1.04 + 0.42), (0.3, 0.045, 0.03), 'accent_orange', rot=(0, 0, a + PI / 2))
    # coolant pipes crossing the back
    for dy in (0.0, 0.25):
        tube((-1.3, 1.1 + dy * 0, 0.3 + dy), (-0.5, 1.15, 0.3 + dy), 0.06, ('pipe_a', 'pipe_c')[dy > 0], 12)
    for x in (-1.1, -0.8):
        cy((x, 1.12, 0.3), 0.09, 0.05, 'steel', 'x', 12)
        cy((x, 1.12, 0.55), 0.09, 0.05, 'steel', 'x', 12)
    # warning chevrons front
    for i in range(7):
        bx((-0.45 + i * 0.15, -1.28, 0.1), (0.07, 0.012, 0.1), 'accent_yellow' if i % 2 == 0 else 'black', rot=(0, 0.5, 0))
    for i, m in enumerate(('glow_red', 'glow_amber', 'glow_green')):
        led((-0.1 + i * 0.1, -1.283, 0.2), m, 0.05, 0.02)
    # core glow floor disc? keep centre open (r 0.8): a thin glowing rim only


def b_dish():
    cy((0, 0, 0.1), 0.52, 0.2, 'hull_dark', verts=24)
    cy((0, 0, 0.21), 0.46, 0.04, 'accent_orange', verts=24)
    for a in range(8):
        cy((math.cos(a * PI / 4) * 0.4, math.sin(a * PI / 4) * 0.4, 0.2), 0.02, 0.03, 'steel', verts=6)
    cy((0, 0, 0.55), 0.17, 0.62, 'hull', verts=16)
    for z in (0.35, 0.6, 0.85):
        cy((0, 0, z), 0.2, 0.03, 'hull_light', verts=16)
    bx((0, -0.17, 0.55), (0.18, 0.03, 0.22), 'hull_dark', bevel=0.01)
    bx((0, -0.188, 0.58), (0.12, 0.01, 0.06), 'glow_cyan')
    led((0, -0.19, 0.5), 'glow_green', 0.025)
    # yoke / elevation motor
    bx((0, 0, 1.0), (0.55, 0.25, 0.1), 'hull_dark', bevel=0.02)
    for sx in (-1, 1):
        bx((sx * 0.26, 0.0, 1.2), (0.06, 0.2, 0.4), 'hull_dark', bevel=0.012)
        cy((sx * 0.3, 0.0, 1.32), 0.07, 0.05, 'steel', 'x', 12)
    # dish: tilted bowl
    th = 0.85
    prof = []
    k = 0.55
    for i in range(9):
        r = 0.7 * i / 8
        prof.append((r, k * r * r))
    prof2 = [(r, z - 0.035) for (r, z) in reversed(prof)]
    lathe(prof + prof2, 'white', loc=(0, 0, 1.38), rot=(th, 0, 0), verts=32)
    lathe([(0.7, k * 0.49), (0.7, k * 0.49 - 0.035), (0.725, k * 0.49 - 0.035), (0.725, k * 0.49)], 'accent_orange', loc=(0, 0, 1.38), rot=(th, 0, 0), verts=32)
    # back hub + struts + feed horn on the dish axis
    F = Frame((0, 0, 1.38), -th)    # Frame tilts w about +x; dish axis is rotated by +th, so use matching sign
    F.th = th
    F.Y = Vector((0, math.cos(th), math.sin(th)))
    F.Z = Vector((0, -math.sin(th), math.cos(th)))
    F.cyl(0, 0, -0.1, 0.1, 0.12, 'hull_dark', verts=12)
    focus = 0.62
    for a in range(3):
        aa = a * 2 * PI / 3 + PI / 2
        tube(F.pt(math.cos(aa) * 0.5, math.sin(aa) * 0.5, k * 0.25 - 0.02), F.pt(0, 0, focus), 0.014, 'steel', 6)
    F.cyl(0, 0, focus, 0.045, 0.14, 'hull_dark', verts=10)
    F.cyl(0, 0, focus + 0.08, 0.025, 0.06, 'steel', verts=8)
    sph(F.pt(0, 0, focus + 0.13), 0.04, 'glow_red', 10, 6)
    # rear antenna whip with glowing tip on the pedestal side
    tube((0.18, 0.1, 0.85), (0.18, 0.1, 1.3), 0.01, 'steel', 6)
    sph((0.18, 0.1, 1.32), 0.025, 'glow_green', 8, 5)
    # cable
    tube((0.12, 0.17, 0.3), (0.2, 0.14, 1.0), 0.015, 'black', 6)
    for sx in (-1, 1):
        led((sx * 0.3, -0.12, 1.06), ('glow_green', 'glow_amber')[sx > 0], 0.025)


def b_telescope():
    head = Vector((0, 0.0, 0.95))
    feet = [(0.0, 0.42), (-0.5, -0.28), (0.5, -0.28)]
    for fx, fy in feet:
        tube(tuple(head + Vector((0, 0, -0.05))), (fx, fy, 0.03), 0.028, 'hull_dark', 8)
        tube((fx * 0.5, fy * 0.5, 0.6), (fx * 0.5, fy * 0.5, 0.6), 0.001, 'hull_dark', 4) if False else None
        cy((fx, fy, 0.025), 0.05, 0.05, 'rubber', verts=8)
        # leg clamp
        cy((fx * 0.55, fy * 0.55, 0.6), 0.04, 0.1, 'accent_orange', verts=8, rot=tuple(Vector((0, 0, 1)).rotation_difference(
            (Vector((fx, fy, 0.03)) - (head - Vector((0, 0, 0.05)))).normalized()).to_euler()))
    # spreader
    for i in range(3):
        a, b = feet[i], feet[(i + 1) % 3]
        tube((a[0] * 0.55, a[1] * 0.55, 0.5), (b[0] * 0.55, b[1] * 0.55, 0.5), 0.012, 'steel', 6)
    cy((0, 0, 0.5), 0.05, 0.05, 'hull_dark', verts=8)
    # mount head
    cy((0, 0, 0.95), 0.1, 0.12, 'hull_dark', verts=16)
    bx((0, 0, 1.05), (0.16, 0.18, 0.1), 'hull', bevel=0.02)
    cy((0, 0, 1.13), 0.06, 0.06, 'accent_orange', verts=12)
    for sx in (-1, 1):
        bx((sx * 0.1, 0, 1.17), (0.04, 0.16, 0.18), 'hull_dark', bevel=0.01)
    # main tube: pivot at (0,0,1.42), direction toward front +x (azimuth) and up
    th, az = 0.85, 1.1
    from mathutils import Matrix
    Rm = Matrix.Rotation(az, 3, 'Z') @ Matrix.Rotation(th, 3, 'X')
    eul = tuple(Rm.to_euler())
    d = Rm @ Vector((0, 0, 1))
    piv = Vector((0, 0, 1.17))

    def at(t):
        return tuple(piv + d * t)
    cy(at(0.25), 0.15, 1.2, 'white', verts=20, rot=eul)
    cy(at(0.3), 0.158, 0.1, 'accent_orange', verts=20, rot=eul)
    cy(at(-0.15), 0.158, 0.06, 'accent_orange', verts=20, rot=eul)
    cy(at(0.05), 0.16, 0.04, 'steel', verts=20, rot=eul)
    cy(at(0.78), 0.19, 0.28, 'hull_light', verts=20, rot=eul)                 # dew shield
    cy(at(0.93), 0.2, 0.03, 'hull_dark', verts=20, rot=eul)
    cy(at(0.915), 0.165, 0.025, 'glow_cyan', verts=20, rot=eul)               # lens
    cy(at(-0.37), 0.1, 0.1, 'hull_dark', verts=14, rot=eul)                    # rear housing
    cy(at(-0.44), 0.06, 0.1, 'steel', verts=12, rot=eul)
    cy(at(-0.5), 0.045, 0.06, 'black', verts=12, rot=eul)
    # eyepiece diagonal + focuser
    ey = Vector(at(-0.3)) + Vector((0.0, 0.0, 0.0))
    perp = Rm @ Vector((1, 0, 0))
    tube(tuple(Vector(at(-0.3)) + perp * 0.1), tuple(Vector(at(-0.3)) + perp * 0.28), 0.032, 'hull_dark', 10)
    cy(tuple(Vector(at(-0.3)) + perp * 0.3), 0.025, 0.04, 'black', verts=8, rot=tuple(Vector((0, 0, 1)).rotation_difference(perp).to_euler()))
    cy(tuple(Vector(at(-0.3)) + perp * -0.12), 0.03, 0.05, 'accent_red', verts=8, rot=tuple(Vector((0, 0, 1)).rotation_difference(perp).to_euler()))
    # finder scope on top
    up = Rm @ Vector((0, -1, 0)) * -1
    up = Rm @ Vector((0, 1, 0))
    fs = Vector(at(0.4)) + Vector((0, 0, 0.0)) + Matrix.Rotation(az, 3, 'Z') @ Matrix.Rotation(th, 3, 'X') @ Vector((0, 0, 0))
    topn = Rm @ Vector((0, -1, 0))   # local -y of tube after rotation = up-ish
    top_off = Vector((-math.sin(az) * 0, 0, 0))
    fpos = Vector(at(0.35)) + Vector((0, 0, 0.19))
    cy(tuple(fpos), 0.04, 0.4, 'hull_dark', verts=10, rot=eul)
    cy(tuple(Vector(at(0.35)) + Vector((0, 0, 0.1))), 0.012, 0.1, 'steel', verts=6)
    cy(tuple(fpos + d * 0.2), 0.043, 0.02, 'glow_cyan', verts=10, rot=eul)
    # side control panel on a pedestal box
    bx((-0.55, -0.1, 0.42), (0.28, 0.2, 0.84), 'hull', bevel=0.02, seg=2)
    bx((-0.55, -0.205, 0.65), (0.22, 0.012, 0.22), 'hull_dark', bevel=0.005)
    bx((-0.55, -0.215, 0.67), (0.18, 0.01, 0.12), 'glow_cyan')
    for i in range(5):
        bx((-0.62 + i * 0.035, -0.222, 0.65 + (i % 3) * 0.02), (0.02, 0.008, 0.03 + 0.012 * i), 'glow_green')
    for i in range(3):
        cy((-0.62 + i * 0.07, -0.21, 0.52), 0.022, 0.025, ('btn_red', 'btn_amber', 'btn_green')[i], 'y', 8)
    cy((-0.45, -0.21, 0.52), 0.03, 0.03, 'steel', 'y', 10)
    bx((-0.55, -0.205, 0.38), (0.2, 0.012, 0.12), 'hull_dark')
    for i in range(5):
        bx((-0.55, -0.212, 0.34 + i * 0.025), (0.14, 0.008, 0.012), 'black')
    bx((-0.55, -0.1, 0.85), (0.3, 0.22, 0.04), 'hull_light', bevel=0.01)
    led((-0.55, -0.1, 0.89), 'glow_red', 0.03, 0.03)
    tube((-0.45, 0.0, 0.8), (-0.1, 0.0, 1.25), 0.012, 'black', 6)


def b_bench():
    bx((0, 0, 0.45), (1.6, 0.5, 0.06), 'hull_light', bevel=0.02, seg=2)
    bx((0, 0, 0.405), (1.5, 0.4, 0.03), 'hull_dark')
    for i in range(10):
        bx((-0.7 + i * 0.155, 0, 0.485), (0.1, 0.34, 0.012), 'black')
    for sx in (-1, 1):
        x = sx * 0.66
        bx((x, 0, 0.2), (0.07, 0.4, 0.04), 'hull_dark', bevel=0.01)
        for sy in (-1, 1):
            bx((x, sy * 0.18, 0.2), (0.07, 0.06, 0.4), 'hull_dark', bevel=0.012)
            bx((x, sy * 0.18, 0.02), (0.11, 0.1, 0.04), 'rubber', bevel=0.01)
            cy((x, sy * 0.18, 0.4), 0.02, 0.02, 'steel', verts=6)
        bx((x, 0, 0.38), (0.07, 0.4, 0.04), 'hull_dark')
    bx((0, 0, 0.14), (1.3, 0.04, 0.04), 'hull_dark')
    bx((0, 0, 0.24), (1.3, 0.03, 0.025), 'hull')
    bx((0, -0.255, 0.4), (1.5, 0.01, 0.03), 'accent_yellow')
    for sx in (-0.74, 0.74):
        for sy in (-0.2, 0.2):
            cy((sx, sy, 0.485), 0.014, 0.015, 'steel', verts=6)
    bx((0.0, -0.254, 0.45), (0.2, 0.012, 0.04), 'accent_orange')
    led((0.55, -0.256, 0.4), 'glow_cyan', 0.02)


def b_floor_light():
    bx((0, 0, 0.05), (0.4, 0.4, 0.1), 'hull_dark', bevel=0.03, seg=2)
    bx((0, 0, 0.11), (0.34, 0.34, 0.03), 'hull_light', bevel=0.012)
    bx((0, 0, 0.128), (0.28, 0.28, 0.02), 'glow_white')
    for i in range(5):
        bx((-0.12 + i * 0.06, 0, 0.14), (0.014, 0.28, 0.016), 'hull_dark')
    for sx in (-1, 1):
        for sy in (-1, 1):
            cy((sx * 0.17, sy * 0.17, 0.115), 0.016, 0.03, 'steel', verts=6)
    bx((0, -0.2, 0.05), (0.2, 0.012, 0.04), 'accent_yellow')
    led((0.14, -0.201, 0.05), 'glow_green', 0.02)
    bx((0, 0.2, 0.05), (0.16, 0.012, 0.05), 'hull')


def b_ceiling_beam_lamp():
    bx((0, 0, 0.14), (1.2, 0.3, 0.14), 'hull_light', bevel=0.02, seg=2)
    bx((0, 0, 0.215), (1.1, 0.24, 0.05), 'hull_dark', bevel=0.012)
    bx((0, 0, 0.065), (1.1, 0.24, 0.02), 'glow_white')
    for sx in (-1, 1):
        bx((sx * 0.6, 0, 0.12), (0.04, 0.32, 0.17), 'hull_dark', bevel=0.012)
        led((sx * 0.6, -0.162, 0.12), ('glow_amber', 'glow_green')[sx > 0], 0.03)
    for i in range(11):
        bx((-0.5 + i * 0.1, 0, 0.052), (0.014, 0.25, 0.018), 'hull_dark')
    for sy in (-1, 1):
        bx((0, sy * 0.15, 0.1), (1.12, 0.012, 0.03), 'accent_orange')
    for x in (-0.45, 0.45):
        bx((x, 0, 0.245), (0.07, 0.1, 0.03), 'steel')
        cy((x, 0, 0.25), 0.012, 0.03, 'steel', verts=6)
    for i in range(5):
        bx((-0.3 + i * 0.15, 0.0, 0.245), (0.07, 0.2, 0.012), 'black')


PROPS = {
    'console_desk': b_console_desk, 'wall_screen': b_wall_screen, 'locker_row': b_locker_row,
    'pipe_run': b_pipe_run, 'chair': b_chair, 'med_bed': b_med_bed, 'planter': b_planter,
    'server_rack': b_server_rack, 'cryo_pod': b_cryo_pod, 'crate_stack': b_crate_stack,
    'barrel_set': b_barrel_set, 'power_box': b_power_box, 'reactor_ring': b_reactor_ring,
    'dish': b_dish, 'telescope': b_telescope, 'bench': b_bench, 'floor_light': b_floor_light,
    'ceiling_beam_lamp': b_ceiling_beam_lamp,
}


def main():
    only = None
    for a in sys.argv:
        if a.startswith('--only='):
            only = a.split('=', 1)[1].split(',')
    for name, fn in PROPS.items():
        if only and name not in only:
            continue
        M.reset()
        fn()
        path, tris = export(name)
        mats = sorted({s.material.name for o in bpy.context.scene.objects if o.type == 'MESH' for s in o.material_slots})
        em = [m for m in mats if m.startswith('glow')]
        size = os.path.getsize(path)
        # bounding box (blender coords)
        mn = [1e9] * 3
        mx = [-1e9] * 3
        for o in bpy.context.scene.objects:
            if o.type == 'MESH':
                for v in o.data.vertices:
                    for i in range(3):
                        mn[i] = min(mn[i], v.co[i]); mx[i] = max(mx[i], v.co[i])
        print(f'PROP {name}: tris={tris} bytes={size} mats={len(mats)} emissive={em} '
              f'bbox x[{mn[0]:.2f},{mx[0]:.2f}] y[{mn[1]:.2f},{mx[1]:.2f}] z[{mn[2]:.2f},{mx[2]:.2f}]')


if __name__ == '__main__':
    main()
