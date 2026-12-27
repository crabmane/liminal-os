"""Actual clean Blender re-import, separate from the original mesh builder."""
import argparse
from pathlib import Path
import sys
import bpy

p=argparse.ArgumentParser()
p.add_argument("asset",type=Path)
a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
assert "FINISHED" in bpy.ops.import_scene.gltf(filepath=str(a.asset.resolve()))
objects=list(bpy.context.scene.objects)
assert len(objects)==1 and objects[0].type=="MESH" and objects[0].name=="ATRIUM_CALCULATOR"
obj=objects[0]
obj.data.calc_loop_triangles()
assert len(obj.data.loop_triangles)==526 and len(obj.data.materials)==9
assert not bpy.data.images and not bpy.data.actions
boxes=[((-.39,-.225,0),(.39,.225,1.30)),((-.335,-.265,1.04),(.335,-.215,1.46))]
for tri in obj.data.loop_triangles:
    pts=[obj.matrix_world@obj.data.vertices[k].co for k in tri.vertices]
    assert any(all(all(lo[i]-.0001<=v[i]<=hi[i]+.0001 for i in range(3)) for v in pts) for lo,hi in boxes)
print("ATRIUM_CALCULATOR_BLENDER_REIMPORT_OK")
