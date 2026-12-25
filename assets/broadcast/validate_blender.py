"""Actual Blender reimport and collision envelope verification."""
import json
from pathlib import Path
import sys
import bpy

folder=Path(sys.argv[sys.argv.index("--")+1]).resolve()
manifest=json.loads((folder/"manifest.json").read_text())["asset"]
bpy.ops.wm.read_factory_settings(use_empty=True)
assert "FINISHED" in bpy.ops.import_scene.gltf(filepath=str(folder/manifest["file"]))
objects=list(bpy.context.scene.objects)
assert len(objects)==1 and objects[0].type=="MESH"
obj=objects[0]
assert obj.name==manifest["id"] and obj.get("asset_id")==manifest["id"]
mesh=obj.data; mesh.calc_loop_triangles()
assert len(mesh.loop_triangles)==manifest["triangles"]
assert set(m.name for m in mesh.materials)==set(manifest["materials"])
points=[tuple(obj.matrix_world@v.co) for v in mesh.vertices]
for key,fn in [("min_blender_m",min),("max_blender_m",max)]:
    assert all(abs(fn(p[i] for p in points)-manifest["bounds"][key][i])<.0001 for i in range(3))
for tri in mesh.loop_triangles:
    corners=[points[i] for i in tri.vertices]
    assert any(all(all(box["min"][a]-1e-5<=p[a]<=box["max"][a]+1e-5 for a in range(3)) for p in corners) for box in manifest["existing_collision_envelopes_blender"])
print("BROADCAST_CRT_BLENDER_REIMPORT_OK",len(mesh.loop_triangles))
