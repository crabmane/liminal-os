"""Render only the actual exported calculator mesh on a preview-only floor."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

asset,output=map(Path,sys.argv[sys.argv.index("--")+1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
assert "FINISHED" in bpy.ops.import_scene.gltf(filepath=str(asset.resolve()))
scene=bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object
m=bpy.data.materials.new("Preview muted terrazzo")
m.use_nodes=True;shader=m.node_tree.nodes["Principled BSDF"]
shader.inputs["Base Color"].default_value=(.14,.17,.16,1);shader.inputs["Roughness"].default_value=.94
floor.data.materials.append(m)
def aim(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.object.camera_add(location=(1.42,-2.8,1.85))
camera=bpy.context.object;aim(camera,(0,0,.66));camera.data.type="ORTHO";camera.data.ortho_scale=1.78;scene.camera=camera
scene.world=bpy.data.worlds.new("Preview subdued mall light")
scene.world.use_nodes=True
scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.22,.25,.23,1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value=.45
for at,power,color,size in [((-2,-3,3),210,(1,.91,.79),2.7),((2,-1,2.5),110,(.83,.95,1),2.2),((0,2.5,2.5),160,(1,.97,.88),2.4)]:
    bpy.ops.object.light_add(type="AREA",location=at);lamp=bpy.context.object
    lamp.data.energy=power;lamp.data.color=color;lamp.data.shape="DISK";lamp.data.size=size;aim(lamp,(0,0,.7))
scene.render.engine="CYCLES";scene.cycles.device="CPU";scene.cycles.samples=32;scene.cycles.use_denoising=False
scene.render.resolution_x=900;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.render.image_settings.file_format="JPEG";scene.render.image_settings.quality=92
scene.render.filepath=str(output.resolve())
bpy.ops.render.render(write_still=True)
print("ATRIUM_CALCULATOR_PREVIEW_OK")
