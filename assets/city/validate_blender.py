"""Actual Blender editable-library and GLB re-import checks."""
import argparse
import json
from pathlib import Path
import sys
import bpy
from mathutils import Vector

def require(ok, msg):
    if not ok:
        raise RuntimeError(msg)

def close(a,b):
    return len(a)==len(b) and all(abs(x-y)<.0001 for x,y in zip(a,b))

def points_bounds(points):
    return [min(p[i] for p in points) for i in range(3)], [max(p[i] for p in points) for i in range(3)]

def main():
    p=argparse.ArgumentParser()
    p.add_argument("folder",type=Path)
    folder=p.parse_args(sys.argv[sys.argv.index("--")+1:]).folder.resolve()
    manifest=json.loads((folder/"manifest.json").read_text())
    bpy.ops.wm.open_mainfile(filepath=str(folder/"city-kit.blend"))
    require(bpy.context.scene.unit_settings.system=="METRIC" and bpy.context.scene.unit_settings.scale_length==1,
            "Editable library not meter-scale")
    for e in manifest["assets"]:
        o=bpy.data.objects.get(e["id"])
        require(o is not None and o.type=="MESH" and o.name in bpy.data.collections[e["id"]].objects,"Asset not in named collection")
        require(len(o.data.vertices)==e["mesh_vertices"],"Editable vertex count")
        o.data.calc_loop_triangles()
        require(len(o.data.loop_triangles)==e["triangles"],"Editable triangle count")
        require([m.name for m in o.data.materials]==e["materials"],"Editable material mismatch")
        b=points_bounds([Vector(p) for p in o.bound_box])
        require(close(b[0],e["bounds"]["min_blender_m"]) and close(b[1],e["bounds"]["max_blender_m"]),"Editable local bounds")
    for e in manifest["assets"]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        result=bpy.ops.import_scene.gltf(filepath=str(folder/e["file"]))
        require("FINISHED" in result,"GLB import failed")
        mesh=[o for o in bpy.context.scene.objects if o.type=="MESH"]
        require(len(mesh)==1 and len(bpy.context.scene.objects)==1,"Unexpected imported geometry")
        o=mesh[0]
        require(o.name==e["id"] and o.get("asset_id")==e["id"],"Imported IDs")
        o.data.calc_loop_triangles()
        require(len(o.data.loop_triangles)==e["triangles"],"Imported triangles")
        require(set(m.name for m in o.data.materials)==set(e["materials"]),"Imported materials")
        bounds=points_bounds([o.matrix_world @ Vector(p) for p in o.bound_box])
        require(close(bounds[0],e["bounds"]["min_blender_m"]) and close(bounds[1],e["bounds"]["max_blender_m"]),"Imported meter bounds")
        print("BLENDER_REIMPORT_OK",e["id"],len(o.data.loop_triangles))
    print("CITY_KIT_BLENDER_OK")
if __name__=="__main__":
    main()
