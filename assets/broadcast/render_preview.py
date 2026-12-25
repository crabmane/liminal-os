"""Render the actual exported CRT mesh as an original documentation preview."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

asset, output = map(Path,sys.argv[sys.argv.index("--")+1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(asset.resolve()))
s=bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object
mat=bpy.data.materials.new("Preview background")
mat.use_nodes=True
mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value=(.075,.085,.081,1)
mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value=.92
floor.data.materials.append(mat)
def aim(o,target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.object.camera_add(location=(-3.4,-5.4,3.1))
camera=bpy.context.object
aim(camera,(0,0,1.05))
camera.data.type="ORTHO"
camera.data.ortho_scale=3.8
s.camera=camera
s.world=bpy.data.worlds.new("Preview ambience")
s.world.use_nodes=True
s.world.node_tree.nodes["Background"].inputs[0].default_value=(.18,.20,.19,1)
s.world.node_tree.nodes["Background"].inputs[1].default_value=.5
for location,power,color,size in [((-3,-4,5),580,(1,.93,.81),3),((3,0,4),380,(.81,.91,1),2.5),((0,4,3),220,(.92,1,.9),2)]:
    bpy.ops.object.light_add(type="AREA",location=location)
    lamp=bpy.context.object
    lamp.data.energy=power
    lamp.data.color=color
    lamp.data.shape="DISK"
    lamp.data.size=size
    aim(lamp,(0,0,1.1))
s.render.engine="CYCLES"
s.cycles.device="CPU"
s.cycles.samples=48
s.cycles.use_denoising=False
s.render.resolution_x=900;s.render.resolution_y=720;s.render.resolution_percentage=100
s.render.image_settings.file_format="JPEG";s.render.image_settings.quality=92
s.render.filepath=str(output.resolve())
bpy.ops.render.render(write_still=True)
print("BROADCAST_CRT_PREVIEW_OK")
