"""Render real asset-kit geometry for documentation; does not change the .blend."""
import argparse
import math
from pathlib import Path
import sys
import bpy
from mathutils import Vector

def aim(obj, target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()

def main():
    p=argparse.ArgumentParser()
    p.add_argument("blend",type=Path)
    p.add_argument("output",type=Path)
    a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    bpy.ops.wm.open_mainfile(filepath=str(a.blend.resolve()))
    s=bpy.context.scene
    # Display-only arrangement of the four actual source meshes.
    assets={
        "CITY_OfficeTower":(-10, 5, 0),
        "CITY_HotelFacade":(10, 5, 0),
        "CITY_SubwayEntrance":(-10,-10,2.02),
        "CITY_StreetModule":(10,-10,.24),
    }
    for name,pos in assets.items():
        bpy.data.objects[name].location=pos
    # Separate platforms, cut opening visible in raised subway sample.
    # Background does not cover the modeled descending steps.
    for name,pos in assets.items():
        x,y,z=pos
        width,depth={"CITY_OfficeTower":(13,13),"CITY_HotelFacade":(13,13),"CITY_SubwayEntrance":(6.5,8.5),"CITY_StreetModule":(4.7,8.7)}[name]
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x,y,-.18))
        o=bpy.context.object
        o.name="Display base "+name
        o.dimensions=(width,depth,.3)
        mat=bpy.data.materials.get("Display slate")
        if mat is None:
            mat=bpy.data.materials.new("Display slate")
            mat.use_nodes=True
            mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value=(.10,.12,.115,1)
        o.data.materials.append(mat)
    s.world=bpy.data.worlds.new("Display world")
    s.world.use_nodes=True
    s.world.node_tree.nodes.get("Background").inputs[0].default_value=(.12,.14,.14,1)
    s.world.node_tree.nodes.get("Background").inputs[1].default_value=.5
    bpy.ops.object.camera_add(location=(46,-64,39))
    camera=bpy.context.object
    aim(camera,(0,-1,10)); camera.data.type="ORTHO"; camera.data.ortho_scale=57
    s.camera=camera
    bpy.context.view_layer.update()
    local=[camera.matrix_world.inverted() @ (o.matrix_world @ Vector(v))
           for o in s.objects if o.type=="MESH" for v in o.bound_box]
    xmin,xmax=min(v.x for v in local),max(v.x for v in local)
    ymin,ymax=min(v.y for v in local),max(v.y for v in local)
    camera.location+=camera.rotation_euler.to_matrix() @ Vector(((xmin+xmax)/2,(ymin+ymax)/2,0))
    camera.data.ortho_scale=max(xmax-xmin,(ymax-ymin)*(1100/770))*1.14
    bpy.ops.object.light_add(type="AREA", location=(-20,-30,45))
    key=bpy.context.object; key.data.energy=45000; key.data.color=(1,.92,.78); key.data.shape="DISK"; key.data.size=24
    aim(key,(0,0,6))
    bpy.ops.object.light_add(type="AREA", location=(22,15,32))
    fill=bpy.context.object; fill.data.energy=22000; fill.data.color=(.84,.95,1); fill.data.shape="DISK"; fill.data.size=22
    aim(fill,(0,0,8))
    s.render.engine="CYCLES"
    s.cycles.device="CPU"
    s.cycles.samples=48
    s.cycles.use_denoising=False
    s.render.resolution_x=1100; s.render.resolution_y=770
    s.render.resolution_percentage=100
    s.render.image_settings.file_format="JPEG"; s.render.image_settings.quality=91
    s.render.filepath=str(a.output.resolve())
    s.render.film_transparent=False
    bpy.ops.render.render(write_still=True)
    print("CITY_KIT_RENDER_OK")
if __name__=="__main__":
    main()
