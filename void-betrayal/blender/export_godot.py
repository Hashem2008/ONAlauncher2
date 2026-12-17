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


# ------------------------------------------------------------------ the station (Aurora)
S = 1 / 60.0   # 60 map pixels = 1 metre. Map pixel (px, py) -> Blender (px*S, -py*S) -> Godot (px*S, 0, py*S)
STATION_JSON = os.path.join(OUT, '..', 'station.json')


def hex_rgb(h, k=1.0):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 * k for i in (0, 2, 4))


def build_station():
    import json
    M.reset()
    d = json.load(open(STATION_JSON))
    areas = d['rooms'] + d['corridors']
    floor_c = M.toon('corridor', (0.3, 0.33, 0.4))
    # floors: one slab per room (tinted with the room colour) and per corridor
    for r in d['rooms']:
        base = hex_rgb(r['c'])
        tint = tuple(0.55 * b + 0.45 * f for b, f in zip(base, (0.42, 0.45, 0.52)))
        M.box('floor_' + r['id'], ((r['x'] + r['w'] / 2) * S, -(r['y'] + r['h'] / 2) * S, -0.05), (r['w'] * S, r['h'] * S, 0.1), M.toon('f_' + r['id'], tint), bevel=0)
        # floor plates (outlines draw the seams)
        nx, ny = max(1, round(r['w'] / 100)), max(1, round(r['h'] / 100))
        pw, ph = r['w'] / nx, r['h'] / ny
        plate = M.toon('p_' + r['id'], tuple(min(1, c * 1.08) for c in tint))
        for i in range(nx):
            for j in range(ny):
                M.box(f"pl_{r['id']}_{i}_{j}", ((r['x'] + pw * (i + 0.5)) * S, -(r['y'] + ph * (j + 0.5)) * S, 0.005), (pw * S - 0.08, ph * S - 0.08, 0.02), plate, bevel=0.01)
    for i, c in enumerate(d['corridors']):
        M.box(f'floor_c{i}', ((c['x'] + c['w'] / 2) * S, -(c['y'] + c['h'] / 2) * S, -0.06), (c['w'] * S, c['h'] * S, 0.1), floor_c, bevel=0)
        stripe = M.toon('stripe', M.STRIPE, flat=0.8)
        if c['w'] > c['h']:
            M.box(f'cs{i}', ((c['x'] + c['w'] / 2) * S, -(c['y'] + c['h'] / 2) * S, 0.0), (c['w'] * S, 0.08, 0.01), stripe, bevel=0)
        else:
            M.box(f'cs{i}', ((c['x'] + c['w'] / 2) * S, -(c['y'] + c['h'] / 2) * S, 0.0), (0.08, c['h'] * S, 0.01), stripe, bevel=0)
    # walls: walk a 25px grid, every open cell next to a closed one gets a wall on that side
    G = 25
    cols, rows = d['w'] // G + 2, d['h'] // G + 2
    def inside(px, py):
        return any(a['x'] <= px <= a['x'] + a['w'] and a['y'] <= py <= a['y'] + a['h'] for a in areas)
    occ = [[inside(i * G + G / 2, j * G + G / 2) for i in range(cols)] for j in range(rows)]
    def o(i, j): return 0 <= i < cols and 0 <= j < rows and occ[j][i]
    tall, side, low = M.toon('wallTall', M.PANEL), M.toon('wallSide', M.HULL), M.toon('wallLow', M.HULL_D)
    T = 0.3
    # north walls (tall, you see their face), south walls (low so they never hide players), east/west (medium)
    def runs(cells):
        """merge consecutive cells into (start, end) runs"""
        out, cur = [], None
        for c in sorted(cells):
            if cur and c == cur[1] + 1: cur[1] = c
            else:
                if cur: out.append(tuple(cur))
                cur = [c, c]
        if cur: out.append(tuple(cur))
        return out
    walls = []
    for j in range(rows):
        n = [i for i in range(cols) if o(i, j) and not o(i, j - 1)]
        sth = [i for i in range(cols) if o(i, j) and not o(i, j + 1)]
        for a, b in runs(n):
            walls.append(('N', (a * G + (b + 1) * G) / 2, j * G, (b - a + 1) * G))
        for a, b in runs(sth):
            walls.append(('S', (a * G + (b + 1) * G) / 2, (j + 1) * G, (b - a + 1) * G))
    for i in range(cols):
        w_ = [j for j in range(rows) if o(i, j) and not o(i - 1, j)]
        e_ = [j for j in range(rows) if o(i, j) and not o(i + 1, j)]
        for a, b in runs(w_):
            walls.append(('W', i * G, (a * G + (b + 1) * G) / 2, (b - a + 1) * G))
        for a, b in runs(e_):
            walls.append(('E', (i + 1) * G, (a * G + (b + 1) * G) / 2, (b - a + 1) * G))
    for k, (kind, x, y, ln) in enumerate(walls):
        if kind == 'N':
            h = 2.2; M.box(f'wN{k}-col', (x * S, -y * S + T / 2, h / 2), (ln * S + T * 2, T, h), tall, bevel=0.03)
            M.box(f'wNt{k}', (x * S, -y * S + T / 2 - 0.02, 1.9), (ln * S + T * 2, T + 0.04, 0.1), M.toon('neon', M.NEON, flat=2.5), bevel=0)
        elif kind == 'S':
            h = 0.45; M.box(f'wS{k}-col', (x * S, -y * S - T / 2, h / 2), (ln * S + T * 2, T, h), low, bevel=0.03)
        else:
            h = 1.1; sx = -T / 2 if kind == 'W' else T / 2
            M.box(f'w{kind}{k}-col', (x * S + sx, -y * S, h / 2), (T, ln * S, h), side, bevel=0.03)
    # decor -> props. Names ending in -col: Godot adds a static collider (walls also block vision)
    for k, dc in enumerate(d['decor']):
        col = hex_rgb(dc['c'])
        if dc['t'] == 'circle':
            r = dc['r'] * S
            if dc.get('glow'):
                M.cyl(f'core{k}', (dc['x'] * S, -dc['y'] * S, 0.35), r * 0.75, 0.7, M.toon(f'glow{k}', col, flat=1.6), verts=32)
                M.cyl(f'coreb{k}-col', (dc['x'] * S, -dc['y'] * S, 0.08), r, 0.16, M.toon('hullD', M.HULL_D), verts=32)
            else:
                M.cyl(f'tleg{k}', (dc['x'] * S, -dc['y'] * S, 0.25), r * 0.25, 0.5, M.toon('hullD', M.HULL_D), verts=16)
                M.cyl(f'ttop{k}-col', (dc['x'] * S, -dc['y'] * S, 0.55), r, 0.1, M.toon(f'tab{k}', tuple(c * 1.25 for c in col)), verts=40)
        else:
            w, h = dc['w'] * S, dc['h'] * S
            cx, cy = (dc['x'] + dc['w'] / 2) * S, -(dc['y'] + dc['h'] / 2) * S
            if dc.get('crate'):
                # low crates (1.0 m, below the 1.4 m player) with the full footprint, so nobody hides behind them
                hc = 1.0; cm, cd = M.toon('crate', M.CRATE), M.toon('crateD', M.CRATE_D)
                M.box(f'cr{k}-col', (cx, cy, hc / 2), (w, h, hc), cm, bevel=0.05)
                M.box(f'cr{k}_lid', (cx, cy, hc - 0.03), (w * 1.02, h * 1.02, 0.08), cd, bevel=0.02)
                for sgn in (-1, 1):
                    M.box(f'cr{k}_strap{sgn}', (cx + sgn * w * 0.32, cy, hc / 2), (0.08, h * 1.03, hc), cd, bevel=0.01)
            elif min(dc['w'], dc['h']) < 45:
                M.box(f'strip{k}', (cx, cy, 0.03), (w, h, 0.04), M.toon(f'dc{k}', col, flat=1.0 if dc.get('glow') else 0.28), bevel=0)
            else:
                M.box(f'dc{k}-col', (cx, cy, 0.3), (w, h, 0.6), M.toon(f'dc{k}', col, flat=1.2 if dc.get('glow') else 0.28), bevel=0.05)
    export('station.glb')


def build_props():
    """Small props placed by Godot: task terminal, vent, emergency button."""
    M.reset()
    dark, light = M.toon('conD', M.HULL_D), M.toon('conL', M.PANEL)
    M.box('term_base', (0, 0, 0.4), (0.55, 0.4, 0.8), dark, bevel=0.05)
    M.box('term_top', (0, -0.04, 0.86), (0.62, 0.46, 0.12), light, rot=(math.radians(-25), 0, 0), bevel=0.03)
    M.box('term_screen', (0, -0.06, 0.93), (0.46, 0.3, 0.02), M.toon('Screen', M.SCREEN, flat=1.4), rot=(math.radians(-25), 0, 0), bevel=0)
    export('terminal.glb')
    M.reset()
    M.box('vent_frame', (0, 0, 0.02), (0.85, 0.55, 0.04), M.toon('ventF', (0.42, 0.45, 0.55)), bevel=0.02)
    M.box('vent_hole', (0, 0, 0.03), (0.7, 0.42, 0.03), M.toon('ventH', (0.05, 0.05, 0.08)), bevel=0)
    for i in range(5):
        M.box(f'vent_bar{i}', (-0.26 + i * 0.13, 0, 0.05), (0.05, 0.42, 0.03), M.toon('ventB', (0.5, 0.53, 0.62)), bevel=0)
    export('vent.glb')
    M.reset()
    M.cyl('btn_base', (0, 0, 0.45), 0.45, 0.9, M.toon('hullD', M.HULL_D), verts=40)
    M.cyl('btn_ring', (0, 0, 0.92), 0.4, 0.06, M.toon('panel', M.PANEL), verts=40)
    M.cyl('btn_glass', (0, 0, 1.0), 0.3, 0.14, M.toon('Glass', (0.6, 0.85, 1.0), rough=0.05), verts=40)
    M.cyl('btn_red', (0, 0, 0.98), 0.2, 0.14, M.toon('Red', (1.0, 0.15, 0.2), flat=1.2), verts=32)
    export('emergency.glb')


if __name__ == '__main__':
    only = next((a.split('=')[1].split(',') for a in sys.argv if a.startswith('--only=')), None)
    for name, fn in (('dropship', build_dropship), ('voidling', build_voidling), ('station', build_station), ('props', build_props)):
        if not only or name in only:
            fn()
