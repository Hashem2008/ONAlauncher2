"""
VOID BETRAYAL - Blender asset generator (cel-shaded cartoon look + thick black outlines)

Renders transparent PNGs into public/assets/:
  lobby_bg.png      the pre-game dropship interior (3/4 top-down, orthographic)
  lobby_layout.json walkable floor + obstacles in image pixels (used by map.js)
  laptop.png        "customize" laptop on a crate
  console.png       game-settings console
  crate.png         cargo crate prop
  table.png         round meeting table prop
  floor.png         seamless metal floor tile (top view)
  wall.png          wall panel strip (front view)

Run with Blender:      blender -b -P blender/make_assets.py
or with the bpy wheel: python blender/make_assets.py          (pip install bpy)
Optional: --quick  (small preview renders)
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, Euler
from bpy_extras.object_utils import world_to_camera_view

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'assets')
os.makedirs(OUT, exist_ok=True)
QUICK = '--quick' in sys.argv

# ------------------------------------------------------------------ helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 8 if QUICK else 32
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'   # keep cartoon colours exact
    # world: soft ambient so nothing is pitch black
    w = bpy.data.worlds.new('W'); sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.6, 0.75, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.35
    return sc

def outlines(sc, thickness):
    """Freestyle = the thick black cartoon outline."""
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = 'ABSOLUTE'
    vl = sc.view_layers[0]
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    ls = fs.linesets[0] if fs.linesets else fs.linesets.new('L')
    ls.select_by_visibility = True
    ls.select_silhouette = True; ls.select_border = True; ls.select_crease = True
    fs.crease_angle = math.radians(140)
    if ls.linestyle is None: ls.linestyle = bpy.data.linestyles.new('Ink')
    ls.linestyle.color = (0.02, 0.02, 0.04)
    ls.linestyle.thickness = thickness

_mats = {}
EXPORT = False   # True when export_godot.py builds glTF models (plain Principled BSDF, no shader tricks)
def toon(name, rgb, flat=0.28, rough=0.45, metal=0.0, emit=0.0):
    """Cartoon material: diffuse/glossy mixed with a flat emission of the same colour.
    The flat part keeps colours readable and shadows soft (cel-like)."""
    key = (name, rgb)
    if key in _mats: return _mats[key]
    m = bpy.data.materials.new(name); m.use_nodes = True
    if EXPORT:
        # glTF only understands a Principled BSDF: glowing parts (flat >= 1) become emissive,
        # the cel look + outlines are added in Godot (scripts/toon.gd)
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = (*rgb, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        if flat >= 1.0 or emit > 0:
            b.inputs['Emission Color'].default_value = (*rgb, 1)
            b.inputs['Emission Strength'].default_value = max(flat, emit)
        _mats[key] = m
        return m
    nt = m.node_tree; n = nt.nodes; l = nt.links
    n.clear()
    out = n.new('ShaderNodeOutputMaterial')
    bsdf = n.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    em = n.new('ShaderNodeEmission')
    em.inputs[0].default_value = (*rgb, 1)
    em.inputs[1].default_value = flat + emit
    add = n.new('ShaderNodeAddShader')
    l.new(bsdf.outputs[0], add.inputs[0]); l.new(em.outputs[0], add.inputs[1]); l.new(add.outputs[0], out.inputs[0])
    _mats[key] = m
    return m

def box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.04):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object; o.name = name
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new('bev', 'BEVEL'); b.width = bevel; b.segments = 2
    o.data.materials.append(mat)
    return o

def cyl(name, loc, r, h, mat, verts=48, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o

def sun(rot, energy=2.5, color=(1, 0.96, 0.9)):
    bpy.ops.object.light_add(type='SUN', rotation=rot)
    s = bpy.context.object; s.data.energy = energy; s.data.color = color; s.data.angle = math.radians(15)
    return s

def ortho_cam(loc, rot, scale, res):
    bpy.ops.object.camera_add(location=loc, rotation=rot)
    c = bpy.context.object; c.data.type = 'ORTHO'; c.data.ortho_scale = scale
    sc = bpy.context.scene; sc.camera = c
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 35 if QUICK else 100
    return c

def render(fname):
    bpy.context.scene.render.filepath = os.path.join(OUT, fname)
    bpy.ops.render.render(write_still=True)
    print('rendered', fname)

# ------------------------------------------------------------------ palette (VOID BETRAYAL identity)
HULL = (0.27, 0.32, 0.42)      # steel blue-grey hull
HULL_D = (0.15, 0.18, 0.25)
PANEL = (0.4, 0.45, 0.55)
FLOOR = (0.36, 0.4, 0.47)
STRIPE = (1.0, 0.78, 0.1)
SEAT = (0.15, 0.42, 0.85)
CRATE = (0.16, 0.52, 0.5)      # teal cargo crates
CRATE_D = (0.1, 0.34, 0.33)
NEON = (0.3, 0.95, 1.0)
VIOLET = (0.55, 0.35, 1.0)
GLASS = (0.05, 0.12, 0.3)
SCREEN = (0.35, 1.0, 0.6)

def crate(name, loc, s=1.0, rot=0.0):
    m, d = toon('crate', CRATE), toon('crateD', CRATE_D)
    o = box(name, (loc[0], loc[1], loc[2] + 0.5 * s), (s, s, s), m, rot=(0, 0, rot), bevel=0.06 * s)
    # lid band + corner straps
    box(name + '_lid', (loc[0], loc[1], loc[2] + s * 0.98), (s * 1.02, s * 1.02, 0.08 * s), d, rot=(0, 0, rot), bevel=0.02)
    for k in (-1, 1):
        dx, dy = math.cos(rot) * k * s * 0.32, math.sin(rot) * k * s * 0.32
        box(name + f'_strap{k}', (loc[0] + dx, loc[1] + dy, loc[2] + 0.5 * s), (0.08 * s, s * 1.03, s * 1.0), d, rot=(0, 0, rot), bevel=0.01)
    return o

def laptop(loc, rot=0.0):
    body, scr = toon('laptopBody', (0.88, 0.9, 0.95)), toon('screen', SCREEN, flat=1.2)
    base = box('lap_base', (loc[0], loc[1], loc[2] + 0.04), (0.7, 0.5, 0.06), body, rot=(0, 0, rot), bevel=0.02)
    # lid hinged at the back, tilted towards the viewer
    lid = box('lap_lid', (loc[0], loc[1] + 0.27, loc[2] + 0.3), (0.7, 0.05, 0.5), body, rot=(math.radians(-15), 0, rot), bevel=0.02)
    box('lap_scr', (loc[0], loc[1] + 0.24, loc[2] + 0.31), (0.6, 0.02, 0.4), scr, rot=(math.radians(-15), 0, rot), bevel=0)
    for i in range(4):  # keyboard rows
        box(f'lap_k{i}', (loc[0], loc[1] - 0.15 + i * 0.08, loc[2] + 0.08), (0.58, 0.05, 0.015), toon('keys', (0.55, 0.58, 0.66)), bevel=0)
    return base

def console(loc):
    """Game-settings console: angled desk with glowing panels and a holo ring."""
    dark, light = toon('conD', HULL_D), toon('conL', PANEL)
    box('con_base', (loc[0], loc[1], loc[2] + 0.45), (1.0, 0.7, 0.9), dark, bevel=0.06)
    box('con_top', (loc[0], loc[1] - 0.05, loc[2] + 0.98), (1.1, 0.75, 0.16), light, rot=(math.radians(-20), 0, 0), bevel=0.04)
    for i in range(3):
        col = [NEON, VIOLET, STRIPE][i]
        box(f'con_btn{i}', (loc[0] - 0.3 + i * 0.3, loc[1] - 0.1, loc[2] + 1.08), (0.2, 0.28, 0.04), toon(f'conGlow{i}', col, flat=1.4), rot=(math.radians(-20), 0, 0), bevel=0.01)
    ring = cyl('con_holo', (loc[0], loc[1] + 0.1, loc[2] + 1.45), 0.28, 0.04, toon('holo', NEON, flat=2.0))
    cyl('con_gear', (loc[0], loc[1] + 0.1, loc[2] + 1.45), 0.14, 0.08, toon('holo2', VIOLET, flat=1.6), verts=8)
    return ring

# ------------------------------------------------------------------ 1) the dropship lobby
def build_lobby():
    sc = reset(); outlines(sc, 3.0)
    crates = lobby_geometry()
    finish_lobby(sc, crates)

def lobby_geometry():
    """All the dropship meshes (shared by the PNG render and the Godot glTF export)."""
    hull, hullD, panel, floor = toon('hull', HULL), toon('hullD', HULL_D), toon('panel', PANEL), toon('floor', FLOOR)
    # floor (x: -6..6, y: -3.6..3.4)
    # floor plates + yellow safety lines
    box('floor_under', (0, -0.1, -0.12), (12.4, 7.2, 0.2), hullD, bevel=0)
    for i in range(6):          # big metal floor plates (outlined edges = panel seams)
        for j in range(4):
            box(f'plate{i}{j}', (-5.0 + i * 2.0, -2.75 + j * 1.75, 0.0), (1.94, 1.69, 0.06), floor, bevel=0.03)
    stripe = toon('stripe', STRIPE, flat=0.8)
    for x in (-2.6, 2.6):
        box(f'stripe_v{x}', (x, -0.6, 0.045), (0.12, 5.6, 0.012), stripe, bevel=0)
    box('stripe_h', (0, -3.0, 0.045), (12.0, 0.12, 0.012), stripe, bevel=0)
    box('stripe_h2', (0, 1.6, 0.045), (5.3, 0.12, 0.012), stripe, bevel=0)
    # back wall with armoured door
    box('back_wall', (0, 3.6, 1.6), (12.6, 0.5, 3.4), hull, bevel=0.08)
    for k in range(-5, 6):
        if abs(k) <= 1: continue
        box(f'back_panel{k}', (k * 1.05, 3.33, 1.4), (0.9, 0.06, 2.2), panel, bevel=0.03)
    box('door_frame', (0, 3.3, 1.3), (2.3, 0.3, 2.7), hullD, bevel=0.12)
    box('door_l', (-0.5, 3.18, 1.15), (0.95, 0.1, 2.25), panel, bevel=0.05)
    box('door_r', (0.5, 3.18, 1.15), (0.95, 0.1, 2.25), panel, bevel=0.05)
    box('door_slit', (0, 3.12, 1.15), (0.06, 0.06, 2.2), toon('doorGlow', NEON, flat=2.0), bevel=0)
    for i in range(5):  # hazard chevrons on the door sill
        box(f'haz{i}', (-0.8 + i * 0.4, 3.1, 0.1), (0.2, 0.05, 0.16), stripe, rot=(0, math.radians(35), 0), bevel=0)
    # windows high on the back wall with stars
    for x in (-3.6, 3.6):
        box(f'win{x}', (x, 3.3, 2.75), (2.4, 0.1, 0.8), toon('glass', GLASS, flat=0.6, rough=0.05), bevel=0.05)
        for s in range(7):
            sx = x - 1.0 + (s * 0.37) % 2.0; sz = 2.5 + ((s * 0.53) % 0.5)
            cyl(f'star{x}{s}', (sx, 3.24, sz), 0.025, 0.02, toon('star', (1, 1, 1), flat=3), verts=8, rot=(math.radians(90), 0, 0))
    # curved side walls (segments rotated around the corners)
    for side in (-1, 1):
        # one curved-looking hull wall per side: leaning slab + ribs + neon strip
        box(f'side{side}', (side * 6.45, -0.2, 1.5), (0.5, 7.4, 3.2), hull, rot=(0, side * math.radians(-14), 0), bevel=0.1)
        for i in range(5):
            y = 2.6 - i * 1.55
            box(f'rib{side}{i}', (side * 6.12, y, 1.5), (0.22, 0.18, 3.0), hullD, rot=(0, side * math.radians(-14), 0), bevel=0.04)
        box(f'neon{side}', (side * 6.0, -0.2, 2.75), (0.06, 7.0, 0.07), toon('neon', NEON, flat=2.5), rot=(0, side * math.radians(-14), 0), bevel=0)
        # raised bench platform + blue seats
        box(f'plat{side}', (side * 4.6, 0.9, 0.18), (2.6, 4.6, 0.36), hullD, bevel=0.05)
        for i in range(5):
            y = 2.6 - i * 0.85
            seat, back = toon('seat', SEAT), toon('seatB', (0.1, 0.3, 0.7))
            box(f'seat{side}{i}', (side * 5.15, y, 0.55), (0.75, 0.7, 0.18), seat, bevel=0.06)
            box(f'back{side}{i}', (side * 5.55, y, 0.95), (0.16, 0.7, 0.8), back, rot=(0, side * math.radians(-12), 0), bevel=0.06)
            box(f'leg{side}{i}', (side * 5.15, y, 0.42), (0.12, 0.12, 0.12), hullD, bevel=0)
    # low front rim so the ship reads as a closed hull
    box('front_rim', (0, -3.75, 0.15), (12.6, 0.3, 0.3), hull, bevel=0.05)
    # cargo crates (obstacles)
    crates = [('crateA', (-3.9, -2.2, 0), 1.2, math.radians(25)), ('crateB', (4.0, -1.9, 0), 1.3, math.radians(-30)), ('crateC', (-4.4, -0.4, 0.36), 0.75, math.radians(10))]
    for n, p, s, r in crates: crate(n, p, s, r)
    return crates

def finish_lobby(sc, crates):
    # lighting: warm key + cool fill, nothing pitch dark
    sun(Euler((math.radians(50), math.radians(10), math.radians(-25))), 2.2)
    sun(Euler((math.radians(60), math.radians(-30), math.radians(140))), 0.8, (0.7, 0.8, 1))
    cam = ortho_cam((0, -9.2, 9.0), Euler((math.radians(48), 0, 0)), 13.4, (1600, 1100))
    # layout json: project points to image pixels
    W, H = 1600, 1100
    def px(p):
        v = world_to_camera_view(sc, cam, Vector(p))
        return [round(v.x * W, 1), round((1 - v.y) * H, 1)]
    layout = {
        'w': W, 'h': H,
        'floor': [px((-3.3, 2.9, 0)), px((3.3, 2.9, 0)), px((3.6, 2.2, 0)), px((5.9, 2.2, 0)) if False else px((3.6, -3.5, 0)), px((-3.6, -3.5, 0)), px((-3.6, 2.2, 0))],
        'floorRect': [px((-3.25, 2.9, 0)), px((3.25, -3.45, 0))],
        'wings': [[px((-5.9, -0.9, 0)), px((-3.3, -3.45, 0))], [px((3.3, -0.9, 0)), px((5.9, -3.45, 0))]],
        'crates': [{'c': px(p), 'r': round(s * 0.62 * W / 13.4, 1)} for n, p, s, r in crates],
        'laptop': px((-1.8, 0.6, 0)), 'console': px((1.9, 0.7, 0)), 'door': px((0, 3.0, 0)),
        'spawn': px((0, -0.6, 0)), 'unit': round(W / 13.4, 2)
    }
    with open(os.path.join(OUT, 'lobby_layout.json'), 'w') as f: json.dump(layout, f, indent=1)
    render('lobby_bg.png')

# ------------------------------------------------------------------ 2..) props
def prop_scene(res=(320, 320), scale=2.6, cam_loc=None, cam_rot=(52, 0, 0), thick=2.6, target=(0, 0, 0)):
    """Orthographic 3/4 view; the camera is placed so `target` lands in the middle of the frame."""
    sc = reset(); outlines(sc, thick)
    if cam_loc is None:
        a = math.radians(cam_rot[0]); fwd = Vector((0, math.sin(a), -math.cos(a)))
        cam_loc = tuple(Vector(target) - fwd * 8)
    sun(Euler((math.radians(50), math.radians(10), math.radians(-25))), 2.2)
    sun(Euler((math.radians(60), math.radians(-30), math.radians(140))), 0.7, (0.7, 0.8, 1))
    ortho_cam(cam_loc, Euler(tuple(math.radians(a) for a in cam_rot)), scale, res)
    return sc

def build_laptop():
    prop_scene(scale=2.5, target=(0, 0, -0.45))
    crate('lapCrate', (0, 0, -0.9), 1.0, 0)
    laptop((0, 0, 0.1))
    render('laptop.png')

def build_console():
    prop_scene(scale=2.5, target=(0, 0, 0.15))
    console((0, 0, -0.6))
    render('console.png')

def build_crate():
    prop_scene(scale=2.4, target=(0, 0, -0.45))
    crate('c', (0, 0, -0.5), 1.0, math.radians(20))
    render('crate.png')

def build_table():
    prop_scene(scale=3.2, cam_loc=(0, 0, 8), cam_rot=(0, 0, 0))
    top, rim = toon('tableTop', (0.34, 0.4, 0.68)), toon('tableRim', (0.2, 0.24, 0.45))
    cyl('rim', (0, 0, 0), 1.35, 0.2, rim, 64)
    cyl('top', (0, 0, 0.08), 1.2, 0.1, top, 64)
    cyl('ring', (0, 0, 0.14), 0.75, 0.02, toon('tRing', NEON, flat=1.5), 64)
    cyl('inner', (0, 0, 0.16), 0.7, 0.02, top, 64)
    render('table.png')

def build_floor_tile():
    sc = reset()  # no outlines on textures
    sc.render.film_transparent = False
    sun(Euler((math.radians(25), math.radians(15), 0)), 2.0)
    ortho_cam((0, 0, 5), Euler((0, 0, 0)), 2.0, (256, 256))
    plate, seam, bolt = toon('plate', (0.5, 0.53, 0.6), flat=0.5, rough=0.35, metal=0.3), toon('seam', (0.24, 0.26, 0.32)), toon('bolt', (0.7, 0.72, 0.78))
    box('base', (0, 0, -0.05), (2.2, 2.2, 0.1), seam, bevel=0)
    for i in (-0.5, 0.5):
        for j in (-0.5, 0.5):
            box(f'p{i}{j}', (i, j, 0.01), (0.96, 0.96, 0.06), plate, bevel=0.03)
            for bx in (-0.38, 0.38):
                for by in (-0.38, 0.38):
                    cyl(f'b{i}{j}{bx}{by}', (i + bx, j + by, 0.05), 0.035, 0.03, bolt, 12)
            for g in range(3):  # anti-slip grooves
                box(f'g{i}{j}{g}', (i, j - 0.2 + g * 0.2, 0.045), (0.5, 0.03, 0.01), seam, bevel=0)
    render('floor.png')

def build_wall():
    sc = reset(); outlines(sc, 1.6)
    sc.render.film_transparent = False
    sun(Euler((math.radians(70), 0, math.radians(10))), 2.2)
    ortho_cam((0, -5, 0), Euler((math.radians(90), 0, 0)), 2.0, (256, 128))
    hull, panel, d = toon('wHull', HULL), toon('wPanel', PANEL), toon('wD', HULL_D)
    box('back', (0, 0.1, 0), (2.4, 0.1, 1.2), hull, bevel=0)
    for i in (-0.5, 0.5):
        box(f'pan{i}', (i, 0, 0.05), (0.9, 0.08, 0.75), panel, bevel=0.03)
        box(f'vent{i}', (i, -0.05, -0.38), (0.6, 0.04, 0.1), d, bevel=0.01)
    box('pipe', (0, -0.06, 0.46), (2.4, 0.06, 0.06), toon('pipe', NEON, flat=1.8), bevel=0)
    render('wall.png')

if __name__ == '__main__':
    only = [a for a in sys.argv if a.startswith('--only=')]
    jobs = {'lobby': build_lobby, 'laptop': build_laptop, 'console': build_console, 'crate': build_crate,
            'table': build_table, 'floor': build_floor_tile, 'wall': build_wall}
    names = only[0][7:].split(',') if only else list(jobs)
    for n in names: jobs[n]()
    print('done ->', os.path.abspath(OUT))
