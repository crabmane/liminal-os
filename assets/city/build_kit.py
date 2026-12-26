"""Original meter-scale Infinite City modular kit. Run with Blender, not Python."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

VERSION = 1
PALETTE = {
    "Concrete": "#787e77",
    "WarmConcrete": "#9b9988",
    "DarkConcrete": "#4b5552",
    "Slate": "#3d484d",
    "Glass": "#516d6e",
    "WindowShadow": "#2f3e43",
    "Brass": "#ac9c7f",
    "Enamel": "#dee0c8",
    "Lamp": "#d0d7b3",
    "Asphalt": "#414849",
    "Curb": "#92978a",
    "Tile": "#676f69",
}
# Convert display-referred palette to scene-linear Blender material values.
def srgb_channel(x):
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4

def material(name, color):
    rgb = tuple(srgb_channel(int(color[i:i+2], 16) / 255.0) for i in (1, 3, 5))
    mat = bpy.data.materials.new("CITY_" + name)
    mat.diffuse_color = (*rgb, 1.0)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1.0)
    shader.inputs["Roughness"].default_value = 0.78 if name != "Glass" else 0.38
    if name == "Lamp":
        shader.inputs["Emission Color"].default_value = (*rgb, 1.0)
        shader.inputs["Emission Strength"].default_value = 0.65
    return mat

class KitAsset:
    def __init__(self, name, footprint, description):
        self.name, self.footprint, self.description = name, footprint, description
        self.vertices, self.faces, self.face_materials = [], [], []
        self.collisions = []
        self.parts = 0

    def box(self, center, dimensions, mat, *, collision=False):
        x, y, z = center
        a, b, c = [d / 2 for d in dimensions]
        assert min(dimensions) > 0 and mat in PALETTE
        i = len(self.vertices)
        self.vertices += [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                          (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
        self.faces += [tuple(i+n for n in face) for face in
                       [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]]
        self.face_materials += [mat] * 6
        self.parts += 1
        if collision:
            self.collisions.append({"center_blender_m": list(center), "size_blender_m": list(dimensions)})

    def window(self, x, front_y, z, width, height):
        # Recess-looking glass, heavy vertical mullion and individually framed pane.
        self.box((x,front_y,z),(width+0.14,.08,height+0.14),"WindowShadow")
        self.box((x,front_y-.049,z),(width,.035,height),"Glass")
        self.box((x,front_y-.075,z),(.065,.04,height),"Slate")

    def build(self, materials):
        scene = bpy.context.scene
        col = bpy.data.collections.new(self.name)
        scene.collection.children.link(col)
        mesh = bpy.data.meshes.new(self.name + "_Mesh")
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        if mesh.validate(clean_customdata=False):
            raise RuntimeError("Mesh needed repair: " + self.name)
        obj = bpy.data.objects.new(self.name, mesh)
        col.objects.link(obj)
        used = sorted(set(self.face_materials))
        for n in used:
            mesh.materials.append(materials[n])
        for poly, n in zip(mesh.polygons, self.face_materials):
            poly.material_index = used.index(n)
            poly.use_smooth = False
        obj["asset_id"] = self.name
        obj["kit_version"] = VERSION
        obj["unit"] = "meter"
        obj["front"] = "-Y"
        return obj

def office():
    a = KitAsset("CITY_OfficeTower", [12,12], "Stepped concrete office high-rise with recessed-looking paired windows and a corporate entrance canopy.")
    # Heavy plinth, pulled-back upper tower, prominent podium and cap.
    a.box((0,0,.25),(12,10,.5),"DarkConcrete",collision=True)
    a.box((0,0,2.25),(11.4,9.4,3.5),"Concrete",collision=True)
    a.box((0,0,14.4),(9.6,8.0,20.8),"Concrete",collision=True)
    a.box((0,0,25.1),(10.1,8.4,.6),"WarmConcrete",collision=True)
    a.box((0,0,26.4),(6.5,5.8,2.0),"DarkConcrete",collision=True)
    a.box((0,0,27.55),(7.0,6.2,.3),"Slate")
    for floor in range(7):
        z = 5.65 + floor*2.8
        a.box((0,-4.04,z-.97),(9.6,.14,.26),"WarmConcrete")
        for x in (-3.3,-1.1,1.1,3.3):
            a.window(x,-4.06,z,1.62,1.52)
        for side in (-1,1):
            # Side windows in the east/west walls maintain a rich silhouette.
            for y in (-2.75,-.9,.9,2.75):
                a.box((side*4.85,y,z),(.11,1.2,1.52),"WindowShadow")
                a.box((side*4.92,y,z),(.025,1.07,1.38),"Glass")
            a.box((side*4.86,0,z-.97),(.14,8.0,.26),"WarmConcrete")
        for x in (-3.3,-1.1,1.1,3.3):
            a.box((x,4.04,z),(1.62,.11,1.52),"WindowShadow")
            a.box((x,4.105,z),(1.49,.025,1.38),"Glass")
    # Ground level architectural service entrance and glass detail are modeled,
    # not marked as working door/interior. Collision remains solid.
    for x in (-4.4,-2.7,2.7,4.4):
        a.window(x,-4.76,2.25,1.1,2.2)
    a.box((0,-4.77,1.6),(2.6,.09,2.5),"WindowShadow")
    a.box((-.58,-4.83,1.6),(1.05,.04,2.28),"Glass")
    a.box((.58,-4.83,1.6),(1.05,.04,2.28),"Glass")
    a.box((0,-5.20,3.45),(5.0,1.55,.34),"DarkConcrete",collision=True)
    a.box((0,-5.84,3.58),(2.3,.06,.28),"Brass")
    return a

def hotel():
    a = KitAsset("CITY_HotelFacade", [12,12], "Low-rise liminal hotel shell with a weathered terrazzo podium, recessed-looking lobby glazing and warm covered entrance.")
    a.box((0,0,.22),(11.8,9.4,.44),"DarkConcrete",collision=True)
    a.box((0,0,6.7),(11.2,8.8,12.52),"WarmConcrete",collision=True)
    a.box((0,0,13.1),(11.8,9.3,.42),"Concrete",collision=True)
    a.box((0,0,13.45),(9.6,7.4,.32),"Slate")
    for z in (4.6,7.25,9.9,12.0):
        a.box((0,-4.44,z-1.05),(11.2,.13,.18),"Concrete")
        for x in (-4,-2.4,-.8,.8,2.4,4):
            a.window(x,-4.46,z,1.12,1.43)
        for side in (-1,1):
            for y in (-2.8,0,2.8):
                a.box((side*5.64,y,z),(.12,1.25,1.46),"WindowShadow")
                a.box((side*5.71,y,z),(.025,1.12,1.33),"Glass")
    # Distinct ballroom-style lobby bays and canopy fins.
    for x in (-4,-2.3,0,2.3,4):
        a.window(x,-4.46,1.85,1.54,2.18)
    a.box((0,-5.12,3.08),(7.5,1.62,.32),"DarkConcrete",collision=True)
    a.box((0,-5.89,3.08),(5.4,.04,.17),"Brass")
    for x in (-3.35,3.35):
        a.box((x,-5.75,1.53),(.32,.35,3.05),"Concrete",collision=True)
    for x in (-2,-1,0,1,2):
        a.box((x,-5.17,2.91),(.38,.55,.05),"Lamp")
    a.box((0,-5.08,.10),(6.7,1.28,.2),"Tile",collision=True)
    a.box((0,-4.51,13.63),(3.2,.13,.48),"Brass")
    return a

def transit():
    a = KitAsset("CITY_SubwayEntrance", [6,8], "Covered underground entrance module with open approach, descending concrete stair treads, balustrades, sign fascia and lower landing.")
    # Entrance faces the -Y street. Step in from y=-4 at ground level.
    # A receiving scene must leave a foundation opening under the descending stair.
    a.box((0,-3.5,-.10),(5.7,1.0,.2),"Tile",collision=True)
    for side in (-1,1):
        a.box((side*2.0,.2,-.15),(.32,6.6,2.1),"Concrete",collision=True)
        a.box((side*2.0,.2,1.02),(.42,6.6,.22),"WarmConcrete",collision=True)
        a.box((side*2.4,-1.9,1.61),(.26,.26,3.22),"DarkConcrete",collision=True)
        a.box((side*2.4,1.9,1.61),(.26,.26,3.22),"DarkConcrete",collision=True)
        a.box((side*2.05,.2,1.35),(.09,6.4,.08),"Brass")
    for i in range(12):
        top = -(i+1)*.15
        y = -2.8 + i*.43
        a.box((0,y,top-.11),(3.6,.43,.22),"Concrete",collision=True)
        a.box((0,y-.18,top+.012),(3.57,.052,.024),"Brass")
    a.box((0,3,-1.9),(3.6,1.15,.2),"Tile",collision=True)
    a.box((0,-.05,3.29),(5.6,5.25,.30),"Slate",collision=True)
    a.box((0,-2.63,3.30),(4.7,.085,.42),"DarkConcrete")
    a.box((-1.52,-2.69,3.30),(.51,.04,.27),"Enamel")
    a.box((.53,-2.69,3.30),(2.9,.04,.10),"Brass")
    for y in (-1.7,0,1.7):
        a.box((0,y,3.105),(3.2,.15,.08),"Lamp")
    return a

def street():
    a = KitAsset("CITY_StreetModule", [4,8], "Repeatable eight-meter sidewalk/road edge module with curb, drains, bollards, concrete paving joints and a bent-head streetlight.")
    a.box((-1,0,-.12),(2,8,.24),"Asphalt",collision=True)
    a.box((1,0,.04),(2,8,.16),"Tile",collision=True)
    a.box((-.02,0,.055),(.18,8,.19),"Curb",collision=True)
    for y in (-3,-2,-1,0,1,2,3):
        a.box((1.08,y,.125),(1.78,.025,.02),"DarkConcrete")
    a.box((1.0,0,.126),(.022,7.96,.02),"DarkConcrete")
    a.box((.13,-3,.13),(.19,.6,.02),"Slate")
    for d in range(6):
        a.box((.135,-3.25+d*.1,.145),(.14,.012,.015),"WarmConcrete")
    for y in (-3.2,3.2):
        a.box((.30,y,.48),(.19,.19,.64),"DarkConcrete",collision=True)
        a.box((.30,y,.79),(.23,.23,.08),"Brass")
    a.box((1.55,1.9,.29),(.48,.48,.32),"Concrete",collision=True)
    a.box((1.55,1.9,2.54),(.17,.17,4.45),"Slate",collision=True)
    a.box((.87,1.9,4.79),(1.52,.17,.17),"Slate")
    a.box((.22,1.9,4.68),(.58,.29,.21),"DarkConcrete")
    a.box((.22,1.9,4.56),(.45,.22,.055),"Lamp")
    return a

def bounds(obj):
    points = [obj.matrix_world @ Vector(v) for v in obj.bound_box]
    return {"min_blender_m":[round(min(v[i] for v in points),5) for i in range(3)],
            "max_blender_m":[round(max(v[i] for v in points),5) for i in range(3)]}

def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    out = parser.parse_args(args).output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "METERS"
    materials = {name: material(name,color) for name,color in PALETTE.items()}
    specs = [office(), hotel(), transit(), street()]
    objects = [(spec, spec.build(materials)) for spec in specs]
    bpy.context.view_layer.update()
    # Keep a separate, editable collection per asset; all meshes are local origin.
    # Arrange in the .blend only; GLBs are exported at local origin independently.
    entries = []
    for spec,obj in objects:
        mesh=obj.data
        mesh.calc_loop_triangles()
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        path = out/(spec.name+".glb")
        result = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
                                            use_selection=True, export_yup=True,
                                            export_extras=True, export_cameras=False,
                                            export_lights=False)
        if "FINISHED" not in result or not path.is_file():
            raise RuntimeError("GLB export failed")
        entries.append({"id":spec.name, "description":spec.description,
                        "file":path.name,"bytes":path.stat().st_size,
                        "sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
                        "footprint_grid_m":spec.footprint, "bounds":bounds(obj),
                        "mesh_vertices":len(mesh.vertices), "triangles":len(mesh.loop_triangles),
                        "modeled_parts":spec.parts,
                        "materials":[m.name for m in mesh.materials],
                        "collision_boxes_blender_local":spec.collisions})
    for i,(_,obj) in enumerate(objects):
        obj.location.x = i*18
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = objects[0][1]
    objects[0][1].select_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/"city-kit.blend"), compress=True)
    manifest={"schema":"liminal-city-modular-kit/v1","generator_blender":bpy.app.version_string,
              "units":"metres", "grid_m":1, "blender_axes":{"up":"+Z","front":"-Y"},
              "gltf_axes":{"up":"+Y","front":"+Z"},
              "license":"MIT","palette_srgb":PALETTE,
              "collision_note":"Suggested conservative local Blender-space AABBs; no collision exported. Solid office and hotel shells are not interiors; transit receiving scene must leave a foundation opening.",
              "assets":entries}
    (out/"manifest.json").write_text(json.dumps(manifest,indent=2,sort_keys=True)+"\n",encoding="utf8")
    for e in entries: print("CITY_ASSET", e["id"], e["mesh_vertices"], e["triangles"], e["bytes"], e["sha256"])
    print("CITY_KIT_GENERATED",len(entries))

if __name__ == "__main__":
    main()
