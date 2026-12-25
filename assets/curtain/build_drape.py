"""Original modular folded textile; run with Blender 4.3.2."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import bpy

ASSET="CURTAIN_DRAPE"
# Existing per-fold world box .52 x 4 x .16 m, local Blender -Y front.
ENVELOPE={"min":[-.26,-.08,0.0],"max":[.26,.08,4.0]}
PALETTE={"Wine":"#743f50","Maroon":"#593044","FoldShadow":"#4a2939",
         "HemTeal":"#4b6260","Brass":"#af9471","DarkTrim":"#46333e"}


def linear(c):
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4


def material(name):
    code=PALETTE[name]
    rgb=tuple(linear(int(code[i:i+2],16)/255) for i in (1,3,5))
    result=bpy.data.materials.new("CURTAIN_"+name)
    result.diffuse_color=(*rgb,1)
    result.use_nodes=True
    shader=result.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value=(*rgb,1)
    shader.inputs["Roughness"].default_value=.58 if name=="Brass" else .9
    shader.inputs["Metallic"].default_value=.18 if name=="Brass" else .0
    return result


class Drape:
    def __init__(self):
        self.points=[];self.uv=[];self.faces=[];self.names=[]
    def vertex(self,position,uv):
        i=len(self.points);self.points.append(position);self.uv.append(uv);return i
    def face(self,indices,name):
        self.faces.append(tuple(indices));self.names.append(name)
    def box(self,center,dimensions,name):
        x,y,z=center;a,b,c=[v/2 for v in dimensions]
        pts=[(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
             (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
        idx=[self.vertex(p,((p[0]+.26)/.52,p[2]/4.0)) for p in pts]
        for f in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:
            self.face([idx[i] for i in f],name)
    def build(self):
        # A sewn-looking bottom hem and gradual asymmetric drape, composed
        # of faceted front/back cloth grids. No simulated cloth or texture.
        columns=[-.245,-.165,-.083,0,.083,.165,.245]
        profile=[-.022,-.064,-.021,-.071,-.022,-.064,-.022]
        levels=[.045,.105,.145,.78,1.65,2.5,3.3,3.8]
        widths=[1,1,1,.99,.98,.97,.95,.91]
        waves=[0,.002,.003,.006,-.003,.004,-.005,0]
        amplitudes=[.87,.87,.87,1.0,.94,1.0,.9,.85]
        front=[];back=[]
        for r,z in enumerate(levels):
            frow=[];brow=[]
            for c,x in enumerate(columns):
                px=x*widths[r]+waves[r]
                # The hem follows the actual fold valleys, not a flat slab.
                pz=z+(.012 if c%2 else 0)*(1 if r<3 else 0)
                depth=profile[c]*amplitudes[r]
                uv=(c/(len(columns)-1),z/4.0)
                frow.append(self.vertex((px,depth,pz),uv))
                brow.append(self.vertex((px,depth+.022,pz),uv))
            front.append(frow);back.append(brow)
        for r in range(len(levels)-1):
            for c in range(len(columns)-1):
                name="HemTeal" if r==1 else ("Maroon" if r==0 else ("Wine" if c%2==0 else "FoldShadow"))
                self.face([front[r][c],front[r][c+1],front[r+1][c+1],front[r+1][c]],name)
                self.face([back[r+1][c],back[r+1][c+1],back[r][c+1],back[r][c]],"Maroon")
        for c in range(len(columns)-1):
            self.face([front[0][c],back[0][c],back[0][c+1],front[0][c+1]],"DarkTrim")
            self.face([front[-1][c+1],back[-1][c+1],back[-1][c],front[-1][c]],"DarkTrim")
        for r in range(len(levels)-1):
            self.face([front[r+1][0],back[r+1][0],back[r][0],front[r][0]],"DarkTrim")
            self.face([front[r][-1],back[r][-1],back[r+1][-1],front[r+1][-1]],"DarkTrim")
        # Narrow old-brass mounting rail entirely in the decorative volume.
        self.box((0,-.004,3.81),(.49,.115,.07),"Brass")
        for x in (-.20,0,.20):
            self.box((x,-.063,3.81),(.028,.018,.045),"DarkTrim")
        mesh=bpy.data.meshes.new(ASSET+"_Mesh")
        mesh.from_pydata(self.points,[],self.faces);mesh.update()
        if mesh.validate(clean_customdata=False): raise RuntimeError("Original drape geometry needed repair")
        obj=bpy.data.objects.new(ASSET,mesh);bpy.context.scene.collection.objects.link(obj)
        names=sorted(set(self.names))
        for name in names: mesh.materials.append(material(name))
        for polygon,name in zip(mesh.polygons,self.names):
            polygon.material_index=names.index(name);polygon.use_smooth=False
        uv=mesh.uv_layers.new(name="ClothUV")
        for loop in mesh.loops: uv.data[loop.index].uv=self.uv[loop.vertex_index]
        obj["asset_id"]=ASSET;obj["kit_version"]=1;obj["unit"]="meter";obj["front"]="-Y"
        return obj


def facts(obj):
    mesh=obj.data;mesh.calc_loop_triangles();points=[tuple(v.co) for v in mesh.vertices]
    for p in points:
        if not all(ENVELOPE["min"][i]-1e-6<=p[i]<=ENVELOPE["max"][i]+1e-6 for i in range(3)):
            raise RuntimeError("Drape point escaped existing fold envelope")
    bounds={"min_blender_m":[min(p[i] for p in points) for i in range(3)],
            "max_blender_m":[max(p[i] for p in points) for i in range(3)]}
    return bounds,len(mesh.loop_triangles)


def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True)
    a=p.parse_args(sys.argv[sys.argv.index("--")+1:]);out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system="METRIC";bpy.context.scene.unit_settings.scale_length=1
    obj=Drape().build();bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    file=out/(ASSET+".glb")
    result=bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,
                                    export_yup=True,export_extras=True,export_cameras=False,
                                    export_lights=False,export_animations=False,export_texcoords=True)
    if "FINISHED" not in result:raise RuntimeError("GLB export failed")
    data=file.read_bytes()
    manifest={"schema":"liminal-curtain-drape/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),
                       "bounds":bounds,"triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "existing_decorative_envelope_blender":ENVELOPE,"uv_layer":"ClothUV"}}
    (out/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("CURTAIN_DRAPE_BUILT",triangles,len(data),manifest["asset"]["sha256"])
if __name__=="__main__":main()
