"""Original Memory Annex card catalogue. Blender 4.3.2, metre scale."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import bpy

ASSET="MEMORY_CATALOGUE"
# Existing Memory notebook registry kiosk and separate display.
# Blender -Y front maps to Godot +Z front, Z up maps to Godot +Y.
BOXES=[{"min":[-.7,-.26,0.0],"max":[.7,.26,1.30]},
       {"min":[-.6,-.31,1.06],"max":[.6,-.25,1.54]}]
PALETTE={"Wood":"#887b64","WoodEdge":"#635a49","Teal":"#546f68","DarkTeal":"#3b504b",
         "Brass":"#ae9669","Cream":"#c3bfaa","Charcoal":"#393f3b"}
MAX_TRIANGLES=600
MAX_BYTES=65536


def linear(c):
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4


def material(name):
    h=PALETTE[name]
    rgb=tuple(linear(int(h[i:i+2],16)/255) for i in (1,3,5))
    m=bpy.data.materials.new("CATALOGUE_"+name)
    m.diffuse_color=(*rgb,1);m.use_nodes=True
    shader=m.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value=(*rgb,1)
    shader.inputs["Roughness"].default_value=.56 if name=="Brass" else .82
    shader.inputs["Metallic"].default_value=.22 if name=="Brass" else 0
    return m

class Mesh:
    def __init__(self):
        self.points=[];self.faces=[];self.names=[]
    def verts(self,points):
        i=len(self.points);self.points.extend(points)
        return list(range(i,len(self.points)))
    def face(self,indices,name):
        self.faces.append(tuple(indices));self.names.append(name)
    def join_rings(self,a,b,name):
        assert len(a)==len(b)
        for i in range(len(a)):
            j=(i+1)%len(a)
            self.face((a[i],a[j],b[j],b[i]),name)
    def box(self,center,dimensions,name):
        x,y,z=center;a,b,c=(v/2 for v in dimensions)
        pts=self.verts([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                        (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        for f in ((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):
            self.face([pts[i] for i in f],name)
    def ring_xy(self,x,ymin,ymax,z,c):
        return self.verts([(-x+c,ymin,z),(x-c,ymin,z),(x,ymin+c,z),(x,ymax-c,z),
                           (x-c,ymax,z),(-x+c,ymax,z),(-x,ymax-c,z),(-x,ymin+c,z)])
    def pedestal(self,r1,r2,name):
        a=self.ring_xy(*r1);b=self.ring_xy(*r2);self.join_rings(a,b,name)
        self.face(a[::-1],name);self.face(b,name)
    def profile(self,xmin,xmax,yz,name):
        a=self.verts([(xmin,y,z) for y,z in yz]);b=self.verts([(xmax,y,z) for y,z in yz])
        self.join_rings(a,b,name);self.face(a[::-1],name);self.face(b,name)
    def ring_xz(self,x,y,low,high,c):
        return self.verts([(-x+c,y,low),(x-c,y,low),(x,y,low+c),(x,y,high-c),
                           (x-c,y,high),(-x+c,y,high),(-x,y,high-c),(-x,y,low+c)])
    def frame(self,outer,inner,name):
        for i in range(len(outer)):
            j=(i+1)%len(outer)
            self.face((outer[i],outer[j],inner[j],inner[i]),name)
    def obj(self):
        mesh=bpy.data.meshes.new(ASSET+"_Mesh")
        mesh.from_pydata(self.points,[],self.faces);mesh.update()
        if mesh.validate(clean_customdata=False):raise RuntimeError("Geometry needed repair")
        obj=bpy.data.objects.new(ASSET,mesh);bpy.context.scene.collection.objects.link(obj)
        names=sorted(set(self.names))
        for n in names:mesh.materials.append(material(n))
        for poly,n in zip(mesh.polygons,self.names):
            poly.material_index=names.index(n);poly.use_smooth=False
        obj["asset_id"]=ASSET;obj["kit_version"]=1;obj["unit"]="meter";obj["front"]="-Y"
        return obj


def catalogue():
    m=Mesh()
    # Shallow recessed plinth, faceted chest and cream upper writing ledge.
    m.pedestal((.665,-.244,.242,.008,.024),(.645,-.24,.239,.075,.024),"WoodEdge")
    m.pedestal((.674,-.220,.238,.075,.02),(.674,-.220,.238,1.02,.02),"Wood")
    m.box((0,-.223,.546),(1.27,.018,.897),"DarkTeal")
    # Nine closed drawer fronts, blank cream labels and tiny brass pull bars.
    for z in (.25,.548,.846):
        for x in (-.415,0,.415):
            m.box((x,-.239,z),(.395,.021,.278),"Teal")
            m.box((x,-.257,z+.046),(.099,.004,.029),"Cream")
            m.box((x,-.254,z-.037),(.084,.012,.017),"Brass")
    m.profile(-.676,.676,[(-.255,1.025),(.238,1.025),(.238,1.19),(-.255,1.106)],"Cream")
    for x in (-.63,.63):
        m.profile(x-.018,x+.018,[(-.252,1.106),(.18,1.18),(.18,1.19),(-.252,1.116)],"WoodEdge")
    # Blank index guide (not an active screen) lies inside the old display.
    m.box((0,.157,1.186),(1.18,.18,.197),"Wood")
    m.box((0,-.254,1.235),(1.18,.007,.35),"WoodEdge")
    outer=m.ring_xz(.577,-.258,1.070,1.400,.018)
    edge=m.ring_xz(.567,-.281,1.081,1.392,.017)
    inside=m.ring_xz(.511,-.287,1.112,1.358,.014)
    m.frame(outer,edge,"Brass");m.frame(edge,inside,"Cream");m.face(inside,"Charcoal")
    m.box((0,-.294,1.235),(.32,.014,.034),"Cream")
    return m.obj()

def facts(obj):
    mesh=obj.data;mesh.calc_loop_triangles();points=[tuple(v.co) for v in mesh.vertices]
    for triangle in mesh.loop_triangles:
        corners=[points[n] for n in triangle.vertices]
        if not any(all(all(box["min"][a]-1e-6<=p[a]<=box["max"][a]+1e-6 for a in range(3))
                       for p in corners) for box in BOXES):
            raise RuntimeError("A triangle leaves the existing body/display envelope")
    triangles=len(mesh.loop_triangles)
    if not 0<triangles<=MAX_TRIANGLES:raise RuntimeError("Triangle budget")
    return {"min_blender_m":[min(p[i] for p in points) for i in range(3)],
            "max_blender_m":[max(p[i] for p in points) for i in range(3)]},triangles


def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True);a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.unit_settings.system="METRIC";bpy.context.scene.unit_settings.scale_length=1
    obj=catalogue();bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    file=out/(ASSET+".glb")
    if "FINISHED" not in bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,export_yup=True,
            export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_texcoords=False):
        raise RuntimeError("GLB export failed")
    data=file.read_bytes()
    if not 0<len(data)<=MAX_BYTES:raise RuntimeError("GLB byte budget")
    manifest={"schema":"liminal-memory-catalogue/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"bounds":bounds,
                       "triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "palette_srgb":PALETTE,"existing_body_and_screen_envelopes_blender":BOXES}}
    (out/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("MEMORY_CATALOGUE_BUILT",triangles,len(data),manifest["asset"]["sha256"])


if __name__=="__main__":main()
