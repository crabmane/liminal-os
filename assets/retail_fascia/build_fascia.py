"""Original low-poly retail shelf face trims, Blender 4.3.2."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import bpy

ASSET="RETAIL_FASCIA"
BOX={"min":[-1.75,-.13,.29],"max":[1.75,.09,2.33]}
PALETTE={"Face":"#bec1ac","Header":"#8c9079","Edge":"#a59d86","Inset":"#63706a","Brass":"#b2a17e"}


def linear(c):
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4


def material(name):
    h=PALETTE[name]
    rgb=tuple(linear(int(h[i:i+2],16)/255) for i in (1,3,5))
    out=bpy.data.materials.new("FASCIA_"+name)
    out.diffuse_color=(*rgb,1)
    out.use_nodes=True
    shader=out.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value=(*rgb,1)
    shader.inputs["Roughness"].default_value=.54 if name=="Brass" else .85
    shader.inputs["Metallic"].default_value=.18 if name=="Brass" else 0
    return out


class Mesh:
    def __init__(self):
        self.points=[];self.uv=[];self.faces=[];self.names=[]
    def verts(self,points):
        at=len(self.points)
        self.points.extend(points)
        self.uv.extend([((p[0]+1.75)/3.5,(p[2]-.29)/2.04) for p in points])
        return list(range(at,len(self.points)))
    def face(self,indices,name):
        self.faces.append(tuple(indices));self.names.append(name)
    def profile(self,x1,x2,yz,name):
        left=self.verts([(x1,y,z) for y,z in yz])
        right=self.verts([(x2,y,z) for y,z in yz])
        for i in range(len(yz)):
            j=(i+1)%len(yz)
            self.face([left[i],left[j],right[j],right[i]],name)
        self.face(left[::-1],name);self.face(right,name)
    def box(self,center,dimensions,name):
        x,y,z=center;a,b,c=[v/2 for v in dimensions]
        self.profile(x-a,x+a,[(y-b,z-c),(y+b,z-c),(y+b,z+c),(y-b,z+c)],name)
    def obj(self):
        mesh=bpy.data.meshes.new(ASSET+"_Mesh")
        mesh.from_pydata(self.points,[],self.faces);mesh.update()
        if mesh.validate(clean_customdata=False):raise RuntimeError("Original fascia geometry needed repair")
        obj=bpy.data.objects.new(ASSET,mesh);bpy.context.scene.collection.objects.link(obj)
        names=sorted(set(self.names))
        for name in names:mesh.materials.append(material(name))
        for poly,name in zip(mesh.polygons,self.names):
            poly.material_index=names.index(name);poly.use_smooth=False
        uv=mesh.uv_layers.new(name="FasciaUV")
        for loop in mesh.loops:uv.data[loop.index].uv=self.uv[loop.vertex_index]
        obj["asset_id"]=ASSET;obj["kit_version"]=1;obj["unit"]="meter";obj["front"]="-Y"
        return obj


def fascia():
    m=Mesh()
    # Three disconnected shelf-edge channels, each within previous render-only
    # trim box. Geometric inset channels and blank metallic end tabs.
    for z in (.35,.95,1.55):
        m.profile(-1.74,1.74,[(-.087,z-.037),(-.07,z-.055),(.08,z-.055),(.08,z+.055),(-.07,z+.055),(-.087,z+.038)],"Face")
        m.box((0,-.085,z),(3.14,.008,.032),"Inset")
        for x in (-1.64,1.64):
            m.box((x,-.085,z),(.10,.008,.065),"Brass")
    # Original broad header fascia, center shifted four cm toward the aisle.
    z=2.18;y=-.04
    m.profile(-1.74,1.74,[(y-.088,z-.115),(y-.065,z-.14),(y+.085,z-.14),(y+.085,z+.14),(y-.064,z+.14),(y-.088,z+.11)],"Header")
    m.box((0,y-.085,z-.083),(3.38,.008,.024),"Edge")
    for x in (-1.57,-.52,.52,1.57):
        m.box((x,y-.085,z+.026),(.20,.008,.098),"Inset")
    return m.obj()


def facts(obj):
    mesh=obj.data;mesh.calc_loop_triangles();points=[tuple(v.co) for v in mesh.vertices]
    for p in points:
        if not all(BOX["min"][i]-1e-6<=p[i]<=BOX["max"][i]+1e-6 for i in range(3)):
            raise RuntimeError("Fascia point outside previous visual envelope")
    return {"min_blender_m":[min(p[i] for p in points) for i in range(3)],
            "max_blender_m":[max(p[i] for p in points) for i in range(3)]},len(mesh.loop_triangles)


def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True);a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system="METRIC";bpy.context.scene.unit_settings.scale_length=1
    obj=fascia();bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    file=out/(ASSET+".glb")
    result=bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,export_yup=True,
                                    export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_texcoords=True)
    if "FINISHED" not in result:raise RuntimeError("GLB export failed")
    data=file.read_bytes()
    manifest={"schema":"liminal-retail-fascia/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),
                       "bounds":bounds,"triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "existing_visual_envelope_blender":BOX,"uv_layer":"FasciaUV"}}
    (out/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("RETAIL_FASCIA_BUILT",triangles,len(data),manifest["asset"]["sha256"])
if __name__=="__main__":main()
