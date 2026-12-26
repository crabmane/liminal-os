"""Build original meter-scale CRT console. Run with Blender 4.3.2 CLI."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy

ASSET = "BROADCAST_CRT"
PALETTE = {
    "Cabinet": "#74786e",
    "Case": "#96988a",
    "DarkDeck": "#414945",
    "Bezel": "#444d48",
    "Glass": "#485b55",
    "Vents": "#353f3b",
    "Controls": "#b6b09b",
    "InactiveKeys": "#736d5d",
}
# Existing Godot solid box union, in Blender -Y-front coordinates.
BOXES = [
    {"min": [-1.2, -.8, 0.0], "max": [1.2, .8, 1.1]},
    {"min": [-.7, -.65, 1.1], "max": [.7, .65, 2.2]},
]

def linear(component):
    return component / 12.92 if component <= .04045 else ((component + .055) / 1.055) ** 2.4


def material(name):
    color = PALETTE[name]
    rgb = tuple(linear(int(color[i:i+2], 16)/255) for i in (1, 3, 5))
    surface = bpy.data.materials.new("BROADCAST_" + name)
    surface.diffuse_color = (*rgb, 1)
    surface.use_nodes = True
    shader = surface.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = .27 if name == "Glass" else .77
    shader.inputs["Metallic"].default_value = .06 if name == "Glass" else .0
    # Inactive CRT: no emission, animation, screen content, images or external assets.
    return surface


class Mesh:
    def __init__(self):
        self.points, self.faces, self.materials = [], [], []

    def verts(self, points):
        at = len(self.points)
        self.points.extend(points)
        return list(range(at, len(self.points)))

    def face(self, indices, name):
        self.faces.append(tuple(indices))
        self.materials.append(name)

    def box(self, center, dimensions, name):
        x,y,z = center
        a,b,c = [v/2 for v in dimensions]
        idx = self.verts([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                          (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        for face in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:
            self.face([idx[i] for i in face], name)

    def ring(self, y, width, low, high, chamfer):
        a = width/2
        c = chamfer
        return self.verts([(-a+c,y,low),(a-c,y,low),(a,y,low+c),(a,y,high-c),
                           (a-c,y,high),(-a+c,y,high),(-a,y,high-c),(-a,y,low+c)])

    def shell(self, front, back, name):
        for i in range(8):
            j = (i+1)%8
            self.face([front[i],back[i],back[j],front[j]], name)

    def inset(self, outer, inner, name):
        for i in range(8):
            j = (i+1)%8
            self.face([outer[i],outer[j],inner[j],inner[i]], name)

    def object(self):
        mesh = bpy.data.meshes.new(ASSET+"_Mesh")
        mesh.from_pydata(self.points, [], self.faces)
        mesh.update()
        if mesh.validate(clean_customdata=False):
            raise RuntimeError("Original CRT geometry needed repair")
        obj = bpy.data.objects.new(ASSET, mesh)
        bpy.context.scene.collection.objects.link(obj)
        names = sorted(set(self.materials))
        for name in names:
            mesh.materials.append(material(name))
        for polygon, name in zip(mesh.polygons, self.materials):
            polygon.material_index=names.index(name)
            polygon.use_smooth=False
        obj["asset_id"]=ASSET
        obj["kit_version"]=1
        obj["unit"]="meter"
        obj["front"]="-Y"
        return obj


def console():
    m = Mesh()
    # Heavy service cabinet, shadow plinth and chamfered powder-coated body.
    m.box((0,0,.057),(2.12,1.36,.094),"Vents")
    front = m.ring(-.72,2.28,.1,.96,.055)
    back = m.ring(.71,2.28,.1,.96,.055)
    m.shell(front,back,"Cabinet")
    m.face(front,"Cabinet")
    m.face(back[::-1],"Cabinet")
    # Two recessed-looking maintenance plates. No readable text, branding
    # or implied live status; small dark seams and fixed handle geometry.
    for x in (-.58,.58):
        m.box((x,-.733,.48),(.99,.026,.67),"DarkDeck")
        m.box((x,-.751,.48),(.93,.026,.61),"Cabinet")
        m.box((x,-.772,.75),(.27,.032,.055),"Vents")
        for i in range(5):
            m.box((x,-.769,.26+i*.065),(.58,.014,.023),"Vents")
    # Shallow control surface; controls are passive physical ornament only.
    m.box((0,0,1.015),(2.31,1.48,.13),"DarkDeck")
    m.box((0,-.53,1.076),(2.13,.3,.026),"Bezel")
    for x in (-.91,-.76,-.61,-.46,.46,.61,.76,.91):
        m.box((x,-.55,1.095),(.11,.12,.010),"Controls" if x in (-.91,.91) else "InactiveKeys")
    for x in (-.25,0,.25):
        m.box((x,-.55,1.094),(.13,.12,.012),"Vents")
    # Monitor sits in the existing upper collision box with modeled feet.
    for x in (-.42,.42):
        m.box((x,.04,1.135),(.20,.52,.07),"Vents")
    # Faceted plastic cabinet, tapering at the rear like an original CRT.
    front = m.ring(-.60,1.36,1.16,2.17,.085)
    rear = m.ring(.61,1.02,1.25,2.08,.08)
    m.shell(front,rear,"Case")
    m.face(rear[::-1],"Case")
    # Octagonal visible bezel ring; curved, inactive glass center subtly
    # projects toward the viewer while remaining inside the original solid.
    bezel = m.ring(-.614,1.16,1.29,2.05,.075)
    glass_rim = m.ring(-.587,1.04,1.35,1.99,.08)
    m.inset(front,bezel,"Case")
    m.inset(bezel,glass_rim,"Bezel")
    mid = m.ring(-.623,.87,1.40,1.94,.066)
    center = m.ring(-.635,.55,1.48,1.86,.052)
    m.inset(glass_rim,mid,"Glass")
    m.inset(mid,center,"Glass")
    m.face(center,"Glass")
    # Inert trim and small rear ventilation recess geometry.
    for x in (-.42,-.28,.28,.42):
        m.box((x,-.621,1.238),(.09,.016,.043),"Vents")
    for i in range(6):
        m.box((0,.616,1.38+i*.088),(.64,.019,.026),"Vents")
    return m.object()


def facts(obj):
    mesh=obj.data
    mesh.calc_loop_triangles()
    points=[tuple(v.co) for v in mesh.vertices]
    bounds={"min_blender_m":[min(v[i] for v in points) for i in range(3)],
            "max_blender_m":[max(v[i] for v in points) for i in range(3)]}
    for triangle in mesh.loop_triangles:
        corners=[points[i] for i in triangle.vertices]
        if not any(all(all(box["min"][a]-1e-6<=p[a]<=box["max"][a]+1e-6 for a in range(3)) for p in corners) for box in BOXES):
            raise RuntimeError("Triangle outside either existing cabinet collider")
    return bounds,len(mesh.loop_triangles)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    output=args.output.resolve()
    output.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system="METRIC"
    bpy.context.scene.unit_settings.scale_length=1
    obj=console()
    bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    file=output/(ASSET+".glb")
    outcome=bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,
                                      export_yup=True,export_extras=True,export_cameras=False,
                                      export_lights=False,export_animations=False)
    if "FINISHED" not in outcome: raise RuntimeError("GLB export failed")
    raw=file.read_bytes()
    manifest={"schema":"liminal-broadcast-crt/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest(),
                       "bounds":bounds,"triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "existing_collision_envelopes_blender":BOXES}}
    (output/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("BROADCAST_CRT_BUILT",triangles,len(raw),manifest["asset"]["sha256"])
if __name__=="__main__":
    main()
