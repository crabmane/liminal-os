# LIMINAL OS — low-poly props, built in Blender and exported to src/renderer/models/props.glb.
# Run inside Blender (Scripting tab, or the Blender MCP): exec(open(r'<repo>/scripts/blender/props.py').read())
# Coordinates in the helpers are three.js ones (x right, y up, z toward the viewer); origins sit on the floor.
# Colours become flat Lambert materials in the game (world.js), so only base colours matter here.
import bpy, bmesh, math, os
from mathutils import Vector

REPO = globals().get('REPO') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, 'src', 'renderer', 'models', 'props.glb')

col = bpy.data.collections.get('liminal_props') or bpy.data.collections.new('liminal_props')
if col.name not in bpy.context.scene.collection.children:
    bpy.context.scene.collection.children.link(col)
for o in list(col.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, hexcol):
    m = bpy.data.materials.get('lp_' + name) or bpy.data.materials.new('lp_' + name)
    rgb = (*srgb(hexcol), 1)
    m.diffuse_color = rgb
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = rgb
    bsdf.inputs['Roughness'].default_value = 0.9
    return m


class Prop:
    def __init__(self, name):
        self.name, self.bm, self.mats = name, bmesh.new(), []

    def _paint(self, faces, m):
        if m not in self.mats:
            self.mats.append(m)
        for f in faces:
            f.material_index = self.mats.index(m)

    @staticmethod
    def _to_blender(x, y, z):
        return Vector((x, -z, y))  # three (x, y-up, z) -> Blender (x, y = -z, z-up)

    def box(self, w, h, d, x, y, z, m, bevel=0.0, taper=None, rot=0.0):
        """taper=(sx, sz, dz): scale the top face in x and z, and shift it in z. rot: turn about y (radians)."""
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = r['verts']
        c, s = math.cos(rot), math.sin(rot)
        for v in verts:
            tx, ty, tz = v.co.x * w, (v.co.z + 0.5) * h, v.co.y * d
            if taper and v.co.z > 0:
                tx *= taper[0]
                tz = tz * taper[1] + taper[2]
            tx, tz = tx * c + tz * s, -tx * s + tz * c
            v.co = self._to_blender(x + tx, y + ty, z + tz)
        self._paint({f for v in verts for f in v.link_faces}, m)  # before bevel: new faces inherit it
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=1, affect='EDGES', profile=0.5)

    def cyl(self, r, h, x, y, z, m, seg=8, axis='y'):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=h)
        verts = res['verts']
        for v in verts:
            a, b, c = v.co.x, v.co.y, v.co.z  # Blender cone runs along its z
            lx, ly, lz = (a, c + h / 2, b) if axis == 'y' else (c, a, b) if axis == 'x' else (a, b, c)
            v.co = self._to_blender(x + lx, y + ly, z + lz)
        self._paint({f for v in verts for f in v.link_faces}, m)

    def build(self):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        for p in me.polygons:
            p.use_smooth = False
        o = bpy.data.objects.new(self.name, me)
        col.objects.link(o)
        return o


M = {k: mat(k, v) for k, v in {
    'carpaint': '#4a5560', 'glass': '#151a1e', 'tyre': '#0e0e0f', 'hub': '#6a6e72', 'chrome': '#8c9094',
    'bumper': '#24272a', 'tail': '#5a1a14', 'head': '#c8c09a', 'plate': '#c9c2a8',
    'dumpster': '#2f4034', 'lid': '#26332a', 'rust': '#5a3a26',
    'plastic': '#1c1d1f', 'fabric': '#2b2d30', 'metal': '#3a3c3f', 'wood': '#6b5a45', 'woodDark': '#4e4132'}.items()}

# Car: front toward +z (the road), 1.9 x 1.45 x 4.3.
p = Prop('car')
p.box(1.86, 0.62, 4.3, 0, 0.3, 0, M['carpaint'], bevel=0.06)
p.box(1.62, 0.52, 2.2, 0, 0.92, -0.25, M['glass'], taper=(0.92, 0.78, -0.08))
p.box(1.66, 0.05, 1.7, 0, 1.43, -0.33, M['carpaint'])
for zz in (2.17, -2.17):
    p.box(1.9, 0.22, 0.12, 0, 0.3, zz, M['bumper'])
for sx in (-0.62, 0.62):
    p.box(0.34, 0.12, 0.04, sx, 0.68, 2.16, M['head'])
    p.box(0.36, 0.12, 0.04, sx, 0.72, -2.16, M['tail'])
p.box(0.5, 0.12, 0.02, 0, 0.42, -2.24, M['plate'])
for dx, dz in [(-0.92, -1.4), (0.92, -1.4), (-0.92, 1.35), (0.92, 1.35)]:
    p.cyl(0.33, 0.24, dx, 0.314, dz, M['tyre'], seg=10, axis='x')
    p.cyl(0.18, 0.26, dx, 0.314, dz, M['hub'], seg=8, axis='x')
for sx in (-0.95, 0.95):
    p.box(0.12, 0.07, 0.16, sx, 1.0, 0.75, M['bumper'])
p.build()

# Dumpster: 1.75 x 1.3 x 2.7, slightly flared, lid shut.
p = Prop('dumpster')
p.box(1.6, 1.05, 2.6, 0, 0.18, 0, M['dumpster'], taper=(1.08, 1.0, 0))
p.box(1.7, 0.1, 2.7, 0, 1.12, 0, M['dumpster'])
p.box(1.75, 0.08, 2.66, 0, 1.23, 0, M['lid'])
for zz in (-1.32, 1.32):
    p.box(0.08, 0.08, 0.06, 0.6, 0.8, zz, M['rust'])
for dx, dz in [(-0.6, -1.05), (0.6, -1.05), (-0.6, 1.05), (0.6, 1.05)]:
    p.cyl(0.09, 0.08, dx, 0.078, dz, M['tyre'], seg=6, axis='x')
p.box(0.06, 0.5, 0.9, 0.82, 0.4, 0, M['rust'])
p.build()

# Office chair: backrest toward +z, seat at 0.47.
p = Prop('chair')
for k in range(5):
    a = k * 2 * math.pi / 5
    p.box(0.05, 0.04, 0.32, math.sin(a) * 0.16, 0.06, math.cos(a) * 0.16, M['metal'], rot=a)
    p.cyl(0.03, 0.05, math.sin(a) * 0.3, 0.0, math.cos(a) * 0.3, M['plastic'], seg=6)
p.cyl(0.03, 0.34, 0, 0.08, 0, M['metal'], seg=6)
p.box(0.48, 0.07, 0.46, 0, 0.42, 0, M['fabric'], bevel=0.02)
p.box(0.46, 0.5, 0.06, 0, 0.55, 0.24, M['fabric'], bevel=0.02, taper=(0.9, 1, 0))
p.box(0.04, 0.2, 0.04, 0, 0.45, 0.24, M['metal'])
for sx in (-0.26, 0.26):
    p.box(0.05, 0.03, 0.26, sx, 0.64, 0.02, M['plastic'])
p.build()

# Monitor body; the glowing screen is added in code (data-driven), on the +z face at y 0.48.
p = Prop('monitor')
p.box(0.62, 0.44, 0.06, 0, 0.26, 0, M['plastic'], bevel=0.01)
p.box(0.4, 0.3, 0.16, 0, 0.3, -0.1, M['plastic'], taper=(0.7, 0.7, -0.02))
p.box(0.06, 0.24, 0.05, 0, 0.04, -0.06, M['metal'])
p.box(0.3, 0.025, 0.22, 0, 0.0, -0.04, M['metal'], bevel=0.005)
p.build()

# Desk: 1.4 x 0.76 x 0.7, drawers toward +z.
p = Prop('desk')
p.box(1.4, 0.04, 0.7, 0, 0.72, 0, M['wood'], bevel=0.008)
p.box(0.04, 0.72, 0.62, -0.66, 0, 0, M['metal'])
p.box(0.42, 0.68, 0.62, 0.47, 0.02, 0, M['woodDark'])
for yy in (0.48, 0.26, 0.06):
    p.box(0.38, 0.17, 0.02, 0.47, yy, 0.315, M['wood'])
for yy in (0.58, 0.36, 0.16):
    p.box(0.12, 0.02, 0.02, 0.47, yy, 0.33, M['chrome'])
p.box(0.9, 0.35, 0.02, -0.2, 0.3, -0.3, M['metal'])
p.build()

# --- 0.22: the rest of the box-built furniture -------------------------------------------------
M.update({k: mat(k, v) for k, v in {
    'pole': '#2e3033', 'lampHousing': '#1d1f21', 'leaf': '#23301f', 'leafLight': '#2d3d27', 'leafDark': '#1a2418',
    'shelfGrey': '#9a968c', 'plinth': '#55524b', 'beige': '#c9bc9c', 'belt': '#1a1b1c', 'steel': '#77797b',
    'pallet': '#8a6d45', 'palletDark': '#6b5232'}.items()})


def blob(p, r, x, y, z, m, sub=1, squash=1.0):
    res = bmesh.ops.create_icosphere(p.bm, subdivisions=sub, radius=r)
    for v in res['verts']:
        a, b, c = v.co.x, v.co.y, v.co.z
        v.co = p._to_blender(x + a, y + c * squash, z + b)
    p._paint({f for v in res['verts'] for f in v.link_faces}, m)


# Streetlight: pole base at the origin, arm reaching toward -x; the lit lens stays in code (it glows).
p = Prop('streetlight')
p.box(0.42, 0.3, 0.42, 0, 0, 0, M['pole'])
p.box(0.18, 5.7, 0.18, 0, 0.3, 0, M['pole'], taper=(0.7, 0.7, 0))
p.box(2.2, 0.1, 0.12, -1.0, 5.9, 0, M['pole'], taper=(1, 0.8, 0))
p.box(0.3, 0.35, 0.12, -0.15, 5.6, 0, M['pole'], taper=(0.2, 1, 0))
p.box(0.78, 0.16, 0.4, -2.0, 5.9, 0, M['lampHousing'], bevel=0.02, taper=(0.85, 0.85, 0))
p.build()

# Shrub: a lumpy cluster about 1.4 across, sitting on y = 0 (scaled per placement in code).
p = Prop('shrub')
blob(p, 0.62, 0, 0.62, 0, M['leaf'], squash=0.9)
blob(p, 0.45, 0.42, 0.45, 0.15, M['leafLight'])
blob(p, 0.42, -0.38, 0.42, -0.2, M['leafDark'])
blob(p, 0.38, 0.05, 0.38, 0.45, M['leaf'])
blob(p, 0.34, -0.15, 0.95, -0.1, M['leafLight'])
p.build()

# Gondola shelf bay, 3 m long along z, double sided, shelf tops at the code's LEVELS + 0.04.
p = Prop('shelf')
p.box(1.1, 0.12, 3.0, 0, 0, 0, M['plinth'])
p.box(0.08, 1.9, 2.96, 0, 0, 0, M['shelfGrey'])
for zz in (-1.48, 1.48):
    p.box(0.12, 2.05, 0.06, 0, 0, zz, M['plinth'])
for y in (0.12, 0.55, 0.98, 1.41):
    p.box(1.0, 0.04, 2.96, 0, y, 0, M['shelfGrey'])
    for sx in (-0.5, 0.5):
        p.box(0.02, 0.06, 2.96, sx, y, 0, M['plinth'])  # price-rail lip
p.box(0.3, 0.22, 2.9, 0, 1.92, 0, M['plinth'], bevel=0.01)  # header
p.build()

# Checkout counter 4 x 1 x 0.9: belt, register on a stand; the screen stays in code (it glows).
p = Prop('checkout')
p.box(4.0, 0.92, 0.9, 0, 0, 0, M['beige'])
p.box(4.04, 0.06, 0.94, 0, 0.92, 0, M['plinth'], bevel=0.01)
p.box(2.4, 0.03, 0.55, 0.6, 0.98, 0, M['belt'])
for xx in (-0.62, 1.82):
    p.box(0.04, 0.05, 0.6, xx, 0.97, 0, M['steel'])
p.box(0.5, 0.35, 0.4, -1.0, 1.0, 0, M['plastic'], bevel=0.02, taper=(0.9, 0.8, 0))
p.box(0.36, 0.05, 0.18, -1.0, 1.0, 0.25, M['plastic'])  # keypad
p.box(4.0, 0.08, 0.04, 0, 0.0, 0.45, M['plinth'])  # kick plate
p.build()

# Back-room cabinet 2.6 x 1.6 x 0.5, doors toward +z.
p = Prop('cabinet')
p.box(2.6, 1.6, 0.5, 0, 0, 0, M['woodDark'])  # no bevel on boxes that stand on the floor
for xx in (-0.97, -0.33, 0.33, 0.97):
    p.box(0.6, 1.36, 0.03, xx, 0.14, 0.25, M['wood'], bevel=0.008)
    p.box(0.03, 0.18, 0.04, xx + (0.24 if xx < 0 else -0.24), 0.8, 0.28, M['chrome'])
p.box(2.66, 0.06, 0.56, 0, 1.6, 0, M['wood'], bevel=0.01)
p.build()

# Pallet 1.2 x 0.125 x 1.0: deck boards over three stringers.
p = Prop('pallet')
for xx in (-0.55, 0, 0.55):
    p.box(0.1, 0.1, 1.0, xx, 0, 0, M['palletDark'])
for k in range(7):
    p.box(1.2, 0.025, 0.11, 0, 0.1, -0.45 + k * 0.15, M['pallet'])
p.build()

# Export only this collection, each prop a named node at the origin.
for o in bpy.context.view_layer.objects:
    o.select_set(False)
for o in col.objects:
    o.location = (0, 0, 0)
    o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True,
                          export_yup=True, export_materials='EXPORT', export_cameras=False, export_lights=False)
summary = {o.name: len(o.data.polygons) for o in col.objects}
for i, o in enumerate(col.objects):
    o.location.x = i * 3.2  # spread out again for viewing in Blender
