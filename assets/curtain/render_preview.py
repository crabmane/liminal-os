"""Render the original exported modules in a quiet original display."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

asset,output=map(Path,sys.argv[sys.argv.index("--")+1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(asset.resolve()))
s=bpy.context.scene
original=s.objects[0]
original.location.x=-1.0
for x in (0,1.0):
    copy=original.copy()
    copy.data=original.data
    s.collection.objects.link(copy)
    copy.location.x=x
def surface(name,color):
    m=bpy.data.materials.new(name);m.use_nodes=True
    shader=m.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value=(*color,1)
    shader.inputs["Roughness"].default_value=.9
    return m
bpy.ops.mesh.primitive_plane_add(size=200)
bpy.context.object.data.materials.append(surface("Preview teal floor",(.07,.12,.115)))
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,.25,2.05))
wall=bpy.context.object;wall.dimensions=(5,.25,4.2)
wall.data.materials.append(surface("Preview wine wall",(.045,.021,.032)))
def aim(o,target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.object.camera_add(location=(3.6,-7,2.65))
camera=bpy.context.object;aim(camera,(0,0,1.93));camera.data.type="ORTHO";camera.data.ortho_scale=4.7;s.camera=camera
s.world=bpy.data.worlds.new("Preview ambience");s.world.use_nodes=True
s.world.node_tree.nodes["Background"].inputs[0].default_value=(.105,.12,.115,1)
s.world.node_tree.nodes["Background"].inputs[1].default_value=.28
for location,power,color,size in [((-3,-4,5),390,(1,.88,.76),3),((3,-2,3),165,(.86,.94,1),2.5)]:
    bpy.ops.object.light_add(type="AREA",location=location)
    lamp=bpy.context.object;lamp.data.energy=power;lamp.data.color=color;lamp.data.shape="DISK";lamp.data.size=size
    aim(lamp,(0,0,1.9))
s.render.engine="CYCLES";s.cycles.device="CPU";s.cycles.samples=48;s.cycles.use_denoising=False
s.render.resolution_x=900;s.render.resolution_y=900;s.render.resolution_percentage=100
s.render.image_settings.file_format="JPEG";s.render.image_settings.quality=92
s.render.filepath=str(output.resolve())
bpy.ops.render.render(write_still=True)
print("CURTAIN_DRAPE_PREVIEW_OK")
