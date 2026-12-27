"""Actual Blender GLB reimport, triangle, UV and envelope validation."""
import json
import math
from pathlib import Path
import sys
import bpy

folder=Path(sys.argv[sys.argv.index("--")+1]).resolve()
asset=json.loads((folder/"manifest.json").read_text())["asset"]
bpy.ops.wm.read_factory_settings(use_empty=True)
assert "FINISHED" in bpy.ops.import_scene.gltf(filepath=str(folder/asset["file"]))
objects=list(bpy.context.scene.objects)
assert len(objects)==1 and objects[0].type=="MESH"
obj=objects[0];assert obj.name==asset["id"] and obj.get("asset_id")==asset["id"]
mesh=obj.data;mesh.calc_loop_triangles()
assert len(mesh.loop_triangles)==asset["triangles"]
assert set(m.name for m in mesh.materials)==set(asset["materials"])
assert len(mesh.uv_layers)==1
uv=[tuple(e.uv) for e in mesh.uv_layers[0].data]
assert len(uv)==len(mesh.loops) and len(set(uv))>1 and all(math.isfinite(v) and -1e-5<=v<=1.00001 for pair in uv for v in pair)
points=[tuple(obj.matrix_world@vertex.co) for vertex in mesh.vertices]
for key,fn in [("min_blender_m",min),("max_blender_m",max)]:
    assert all(abs(fn(p[i] for p in points)-asset["bounds"][key][i])<.0001 for i in range(3))
box=asset["existing_collision_envelope_blender"]
assert all(all(box["min"][i]-1e-5<=p[i]<=box["max"][i]+1e-5 for i in range(3)) for p in points)
print("CURTAIN_BANQUETTE_BLENDER_REIMPORT_OK",len(mesh.loop_triangles),len(uv))
