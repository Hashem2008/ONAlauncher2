"""
VOID BETRAYAL - Blender -> Godot export.

Builds the 3D models of the Godot version and saves them as .glb files in
void-betrayal-godot/assets/models/:
  dropship.glb  - the pre-game dropship (same geometry as the 2D lobby render)
                  + invisible collision boxes (names ending in "-colonly", Godot turns them into walls)
  voidling.glb  - the player character (pod body, visor band, antenna, thruster pack, two legs).
                  Materials named "Body"/"BodyShade" are recoloured per player in Godot.

Run:  blender -b -P blender/export_godot.py
  or  python blender/export_godot.py   (with the `bpy` pip package)
Blender is Z-up, glTF/Godot is Y-up: Blender (x, y, z) -> Godot (x, z, -y). Front of a model = Blender -Y.
"""
import bpy, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_assets as M

M.EXPORT = True
OUT = os.path.join(M.HERE, '..', '..', 'void-betrayal-godot', 'assets', 'models')
os.makedirs(OUT, exist_ok=True)


def collider(name, loc, size, rot_z=0.0):
    """Invisible collision box (Godot import hint: -colonly)."""
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=(0, 0, rot_z))
    o = bpy.context.object
    o.name = name + '-colonly'
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    return o


def export(fname):
    path = os.path.join(OUT, fname)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_lights=False, export_cameras=False)
    print('exported', path)


# ------------------------------------------------------------------ dropship
def build_dropship():
    M.reset()
    crates = M.lobby_geometry()
    # props: CUSTOMIZE laptop on a crate, game-settings console
    M.crate('lapCrate', (-1.8, 0.6, 0), 0.9, 0)
    M.laptop((-1.8, 0.6, 0.86))
    M.console((1.9, 0.7, 0))
    # walls / obstacles players bump into (1.6 m tall is enough, movement is flat)
    collider('wall_back', (0, 3.2, 0.8), (13, 0.8, 1.6))
    collider('wall_front', (0, -3.85, 0.8), (13, 0.5, 1.6))
    for side in (-1, 1):
        collider(f'wall_side{side}', (side * 6.2, -0.2, 0.8), (0.6, 7.6, 1.6))
        collider(f'benches{side}', (side * 4.6, 0.9, 0.8), (2.6, 4.6, 1.6))
    for n, p, s, r in crates:
        collider('col_' + n, (p[0], p[1], 0.8), (s * 1.05, s * 1.05, 1.6), r)
    collider('col_laptop', (-1.8, 0.6, 0.8), (1.0, 1.0, 1.6))
    collider('col_console', (1.9, 0.7, 0.8), (1.1, 0.8, 1.6))
    export('dropship.glb')


# ------------------------------------------------------------------ the Voidling
def smooth(o, levels=2):
    m = o.modifiers.new('sub', 'SUBSURF'); m.levels = levels; m.render_levels = levels
    bpy.ops.object.shade_smooth()


def build_voidling():
    M.reset()
    body = M.toon('Body', (0.85, 0.2, 0.25), rough=0.35)
    shade = M.toon('BodyShade', (0.55, 0.12, 0.16), rough=0.5)
    visor = M.toon('Visor', (0.45, 0.95, 1.0), flat=1.0, rough=0.08, metal=0.2)
    trim = M.toon('Trim', (0.12, 0.13, 0.18), rough=0.6)
    tip = M.toon('Tip', (0.4, 1.0, 1.0), flat=3.0)
    # pod-shaped body: egg, slightly wider at the bottom
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1, location=(0, 0, 0.78))
    b = bpy.context.object; b.name = 'Pod'; b.scale = (0.42, 0.38, 0.52)
    bpy.ops.object.transform_apply(scale=True)
    b.data.materials.append(body); smooth(b, 1)
    # visor band wrapping the front
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1, location=(0, -0.2, 0.95))
    v = bpy.context.object; v.name = 'Visor'; v.scale = (0.32, 0.22, 0.13)
    bpy.ops.object.transform_apply(scale=True)
    v.data.materials.append(visor); smooth(v, 1)
    # antenna + glowing tip
    a = M.cyl('Antenna', (0.08, 0.02, 1.42), 0.025, 0.3, trim, verts=12)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.07, location=(0.08, 0.02, 1.6))
    t = bpy.context.object; t.name = 'AntennaTip'; t.data.materials.append(tip); bpy.ops.object.shade_smooth()
    # thruster pack on the back with two nozzles
    pk = M.box('Pack', (0, 0.4, 0.78), (0.46, 0.2, 0.5), shade, bevel=0.07)
    for x in (-0.12, 0.12):
        M.cyl(f'Nozzle{x}', (x, 0.44, 0.48), 0.06, 0.12, trim, verts=16)
    # legs: separate objects, origin at the hip so Godot can swing them
    for name, x in (('LegL', -0.17), ('LegR', 0.17)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.13, depth=0.34, location=(x, 0, 0.17))
        lg = bpy.context.object; lg.name = name; lg.data.materials.append(body)
        bpy.ops.object.shade_smooth()
        bpy.context.scene.cursor.location = (x, 0, 0.34)
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
        bev = lg.modifiers.new('bev', 'BEVEL'); bev.width = 0.06; bev.segments = 3
    bpy.context.scene.cursor.location = (0, 0, 0)
    export('voidling.glb')


if __name__ == '__main__':
    build_dropship()
    build_voidling()
