"""Actual Blender editable-library and GLB re-import checks."""
import argparse
import hashlib
import importlib.util
import math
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

def receipt_geometry(obj, bounds):
    # Convert actual Blender XYZ bounds to the exported Godot/glTF X,Y,Z
    # convention (X,Z,-Y). Integer micrometres avoid cross-language JSON
    # floating-point serialization ambiguity.
    lo, hi = bounds
    def micrometres(values):
        require(all(math.isfinite(v) and abs(v) <= 10000 for v in values), "Nonfinite/bounded geometry")
        return [str(round(v * 1_000_000)) for v in values]
    return {
        "triangles": str(len(obj.data.loop_triangles)),
        "materials": sorted(m.name for m in obj.data.materials),
        "minUm": micrometres([lo[0], lo[2], -hi[1]]),
        "maxUm": micrometres([hi[0], hi[2], -lo[1]]),
    }


def main():
    p=argparse.ArgumentParser()
    p.add_argument("folder",type=Path)
    p.add_argument("--receipt", action="store_true", help="Print one compact data-only receipt after all real checks")
    args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    folder=args.folder.resolve()
    if args.receipt:
        # Reuse the existing original-kit byte/schema validator. No new
        # paths from the receipt; only its fixed manifest/asset names.
        spec=importlib.util.spec_from_file_location("liminal_validate_kit", Path(__file__).with_name("validate_kit.py"))
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(folder)
        original={}
        def pinned(e):
            raw, _, _=validator.glb(folder/e["file"])
            require(len(raw)==e["bytes"] and hashlib.sha256(raw).hexdigest()==e["sha256"],"GLB bytes changed")
            return raw
        for e in manifest["assets"]:
            original[e["id"]]=pinned(e)
        bpy.ops.wm.open_mainfile(filepath=str(folder/"city-kit.blend"), use_scripts=False)
    else:
        manifest=json.loads((folder/"manifest.json").read_text())
        bpy.ops.wm.open_mainfile(filepath=str(folder/"city-kit.blend"))
    receipt={}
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
        if args.receipt:
            receipt[e["id"]]={"id":e["id"],"editable":receipt_geometry(o,b)}
    for e in manifest["assets"]:
        if args.receipt:
            require(pinned(e)==original[e["id"]],"GLB changed before import")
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
        if args.receipt:
            raw=pinned(e)
            require(raw==original[e["id"]],"GLB changed during import")
            receipt[e["id"]].update({"imported":receipt_geometry(o,bounds), "bytes":str(len(raw)),
                                    "sha256":hashlib.sha256(raw).hexdigest()})
    print("CITY_KIT_BLENDER_OK")
    if args.receipt:
        # Only emitted after all four editable and actual imported checks,
        # no pathname, user data, output file, or execution instruction.
        packet={"format":"liminal-city-blender-receipt/1","blenderVersion":bpy.app.version_string,
                "assets":[receipt[e["id"]] for e in manifest["assets"]]}
        print("CITY_KIT_BLENDER_RECEIPT "+json.dumps(packet,sort_keys=True,separators=(",",":"),ensure_ascii=True))
if __name__=="__main__":
    main()
