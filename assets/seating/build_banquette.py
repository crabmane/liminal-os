"""Original low-poly vintage waiting-room banquette, Blender 4.3.2."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import bpy

ASSET="CURTAIN_BANQUETTE"
BOX={"min":[-2.5,-.5,0.0],"max":[2.5,.5,.9]}
PALETTE={"Plinth":"#4b414d","Upholstery":"#657e79","Back":"#526b67",
         "Arm":"#6f4d60","Brass":"#ab9471","Seam":"#435b59","Dark":"#37393f"}


def linear(c):
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4


def material(name):
    h=PALETTE[name]
    rgb=tuple(linear(int(h[i:i+2],16)/255) for i in (1,3,5))
    out=bpy.data.materials.new("SEATING_"+name)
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
        self.uv.extend([((p[0]+2.5)/5,p[2]/.9) for p in points])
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
        if mesh.validate(clean_customdata=False):raise RuntimeError("Original banquette geometry needed repair")
        obj=bpy.data.objects.new(ASSET,mesh);bpy.context.scene.collection.objects.link(obj)
        names=sorted(set(self.names))
        for name in names:mesh.materials.append(material(name))
        for poly,name in zip(mesh.polygons,self.names):
            poly.material_index=names.index(name);poly.use_smooth=False
        uv=mesh.uv_layers.new(name="UpholsteryUV")
        for loop in mesh.loops:uv.data[loop.index].uv=self.uv[loop.vertex_index]
        obj["asset_id"]=ASSET;obj["kit_version"]=1;obj["unit"]="meter";obj["front"]="-Y"
        return obj


def banquette():
    m=Mesh()
    # Continuous solid plinth: deliberately no open under-seat traversal.
    m.box((0,0,.048),(4.76,.86,.078),"Dark")
    m.profile(-2.46,2.46,[(-.43,.08),(.43,.08),(.47,.12),(.47,.39),(.42,.44),(-.42,.44),(-.47,.39),(-.47,.12)],"Plinth")
    m.box((0,-.478,.18),(4.68,.024,.044),"Brass")
    m.box((0,-.471,.37),(4.72,.018,.028),"Seam")
    # Five faceted continuous row seats with restrained seams and backs.
    for x in (-1.92,-.96,0,.96,1.92):
        m.profile(x-.465,x+.465,[(-.425,.405),(.24,.405),(.29,.435),(.28,.54),(.23,.575),
                                 (-.40,.575),(-.466,.535),(-.466,.455)],"Upholstery")
        m.profile(x-.465,x+.465,[(.18,.51),(.445,.51),(.47,.55),(.47,.83),(.415,.88),
                                 (.30,.88),(.245,.835),(.17,.57)],"Back")
        # Dark horizontal piping and lower seam, no labels or textures.
        m.box((x,-.469,.485),(.88,.014,.018),"Seam")
        m.box((x,.177,.565),(.85,.014,.020),"Seam")
    # Rounded-looking solid end panels and narrow brass caps.
    for side in (-1,1):
        x=side*2.39
        m.profile(x-.09,x+.09,[(-.44,.43),(.44,.43),(.47,.47),(.46,.77),(.39,.84),
                               (-.29,.84),(-.43,.76),(-.47,.50)],"Arm")
        m.box((x,-.015,.847),(.17,.58,.033),"Brass")
        m.box((x,-.475,.32),(.16,.018,.06),"Dark")
    return m.obj()


def facts(obj):
    mesh=obj.data;mesh.calc_loop_triangles();points=[tuple(v.co) for v in mesh.vertices]
    for p in points:
        if not all(BOX["min"][i]-1e-6<=p[i]<=BOX["max"][i]+1e-6 for i in range(3)):
            raise RuntimeError("Furniture point outside existing seating collider")
    return {"min_blender_m":[min(p[i] for p in points) for i in range(3)],
            "max_blender_m":[max(p[i] for p in points) for i in range(3)]},len(mesh.loop_triangles)


def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True);a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system="METRIC";bpy.context.scene.unit_settings.scale_length=1
    obj=banquette();bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    file=out/(ASSET+".glb")
    result=bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,export_yup=True,
                                    export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_texcoords=True)
    if "FINISHED" not in result:raise RuntimeError("GLB export failed")
    data=file.read_bytes()
    manifest={"schema":"liminal-curtain-banquette/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),
                       "bounds":bounds,"triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "existing_collision_envelope_blender":BOX,"uv_layer":"UpholsteryUV"}}
    (out/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("CURTAIN_BANQUETTE_BUILT",triangles,len(data),manifest["asset"]["sha256"])
if __name__=="__main__":main()
