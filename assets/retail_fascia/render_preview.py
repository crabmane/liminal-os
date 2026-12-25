"""Render actual exported original Retail fascia module on a separate preview-only shelf backing in Blender."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

asset,output=map(Path,sys.argv[sys.argv.index("--")+1:])
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(asset.resolve()))
s=bpy.context.scene
# Actual existing primitive bay context for preview only (not exported).
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,.76,1.1))
back=bpy.context.object;back.dimensions=(3.6,1.4,2.2)
mat=bpy.data.materials.new("Preview original seeded sample bay")
mat.diffuse_color=(.24,.32,.27,1);back.data.materials.append(mat)
bpy.ops.mesh.primitive_plane_add(size=200)
floor=bpy.context.object
m=bpy.data.materials.new("Preview quiet flooring");m.use_nodes=True
shader=m.node_tree.nodes["Principled BSDF"];shader.inputs["Base Color"].default_value=(.075,.10,.097,1);shader.inputs["Roughness"].default_value=.94
floor.data.materials.append(m)
def aim(o,target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.object.camera_add(location=(2.3,-7,3.3))
camera=bpy.context.object;aim(camera,(0,.1,1.12));camera.data.type="ORTHO";camera.data.ortho_scale=4.7;s.camera=camera
s.world=bpy.data.worlds.new("Preview ambient");s.world.use_nodes=True
s.world.node_tree.nodes["Background"].inputs[0].default_value=(.15,.17,.16,1);s.world.node_tree.nodes["Background"].inputs[1].default_value=.4
for position,power,color,size in [((-3,-4,5),540,(1,.91,.79),4),((4,-1,4),300,(.84,.95,1),3),((0,4,4),180,(.91,.98,.9),2)]:
    bpy.ops.object.light_add(type="AREA",location=position)
    lamp=bpy.context.object;lamp.data.energy=power;lamp.data.color=color;lamp.data.shape="DISK";lamp.data.size=size
    aim(lamp,(0,0,1.1))
s.render.engine="CYCLES";s.cycles.device="CPU";s.cycles.samples=24;s.cycles.use_denoising=False
s.render.resolution_x=1000;s.render.resolution_y=650;s.render.resolution_percentage=100
s.render.image_settings.file_format="JPEG";s.render.image_settings.quality=92;s.render.filepath=str(output.resolve())
bpy.ops.render.render(write_still=True);print("RETAIL_FASCIA_PREVIEW_OK")
