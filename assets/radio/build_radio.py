"""Original mid-century tabletop lounge radio. Blender 4.3.2, metre scale."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import bpy

ASSET="LOUNGE_RADIO"
# Fixed tabletop mounting envelope, metre-scale.
# Blender -Y front maps to Godot +Z front, Z up maps to Godot +Y.
BOXES=[{"min":[-.26,-.115,0.0],"max":[.26,.115,.30]}]
PALETTE={"Wood":"#987d5e","WoodEdge":"#695741","Olive":"#78806a","DarkOlive":"#475043",
         "Brass":"#bfaa78","Cream":"#d3c6a8","Dial":"#333833","Tick":"#b6ab8c"}
MAX_TRIANGLES=700
MAX_BYTES=65536


def linear(c):
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4


def material(name):
    h=PALETTE[name]
    rgb=tuple(linear(int(h[i:i+2],16)/255) for i in (1,3,5))
    m=bpy.data.materials.new("RADIO_"+name)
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
    def knob(self,x,y,z,r,depth,segments,name):
        rings=[]
        for yy,rr in ((y,r),(y-depth*.18,r),(y-depth,r*.82)):
            rings.append(self.verts([(x+rr*math.cos(2*math.pi*i/segments),yy,z+rr*math.sin(2*math.pi*i/segments)) for i in range(segments)]))
        self.join_rings(rings[0],rings[1],name); self.join_rings(rings[1],rings[2],name)
        self.face(rings[0][::-1],name);self.face(rings[2],name)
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


def radio():
    m=Mesh()
    # Two low continuous skids keep the compact receiver seated on a tabletop.
    for x in (-.175,.175):m.box((x,0,.011),(.09,.169,.018),"WoodEdge")
    # Rounded-octagonal case with subtle slanted bevels and flat wood tones.
    m.pedestal((.245,-.092,.10,.020,.018),(.257,-.095,.112,.043,.024),"WoodEdge")
    m.pedestal((.257,-.095,.112,.043,.024),(.257,-.095,.112,.258,.024),"Wood")
    m.pedestal((.257,-.095,.112,.258,.024),(.241,-.087,.101,.283,.021),"Wood")
    # Warm cream inset front with coherent faceted bezel.
    outer=m.ring_xz(.239,-.096,.040,.259,.021)
    trim=m.ring_xz(.226,-.104,.049,.249,.017)
    inset=m.ring_xz(.212,-.105,.060,.238,.014)
    m.frame(outer,trim,"WoodEdge");m.frame(trim,inset,"Cream");m.face(inset,"Cream")
    # Speaker recess at left, static olive grille bars, no fabric texture.
    m.box((-.102,-.107,.162),(.173,.006,.111),"DarkOlive")
    for i in range(7):
        m.box((-.102,-.110,.119+i*.0143),(.151,.005,.006),"Olive")
    # Right-side blank tuning window; tick marks are inert geometry, no number,
    # receiver state, or tune claim. Single muted brass index in the scale.
    m.box((.113,-.108,.180),(.160,.005,.075),"Dial")
    for i in range(9):
        m.box((.048+i*.016,-.111,.171),(.003,.003,.012 if i%2==0 else .007),"Tick")
    m.box((.114,-.112,.190),(.004,.004,.024),"Brass")
    # Two concentric low-profile knob caps. No interactions or software data.
    for x in (.069,.149):
        m.knob(x,-.105,.100,.022,.004,10,"DarkOlive")
        m.knob(x,-.109,.100,.017,.004,10,"Brass")
        m.box((x,-.113,.106),(.002,.003,.011),"DarkOlive")
    # Muted vent on back, no cables or interfaces.
    for z in (.11,.135,.16,.185,.21):
        m.box((0,.111,z),(.281,.005,.005),"WoodEdge")
    return m.obj()

def facts(obj):
    mesh=obj.data;mesh.calc_loop_triangles();points=[tuple(v.co) for v in mesh.vertices]
    for triangle in mesh.loop_triangles:
        corners=[points[n] for n in triangle.vertices]
        if not any(all(all(box["min"][a]-1e-6<=p[a]<=box["max"][a]+1e-6 for a in range(3))
                       for p in corners) for box in BOXES):
            raise RuntimeError("A triangle leaves the tabletop envelope")
    triangles=len(mesh.loop_triangles)
    if not 0<triangles<=MAX_TRIANGLES:raise RuntimeError("Triangle budget")
    return {"min_blender_m":[min(p[i] for p in points) for i in range(3)],
            "max_blender_m":[max(p[i] for p in points) for i in range(3)]},triangles


def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=Path,required=True);a=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.unit_settings.system="METRIC";bpy.context.scene.unit_settings.scale_length=1
    obj=radio();bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    file=out/(ASSET+".glb")
    if "FINISHED" not in bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,export_yup=True,
            export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_texcoords=False):
        raise RuntimeError("GLB export failed")
    data=file.read_bytes()
    if not 0<len(data)<=MAX_BYTES:raise RuntimeError("GLB byte budget")
    manifest={"schema":"liminal-lounge-radio/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"bounds":bounds,
                       "triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "palette_srgb":PALETTE,"tabletop_envelope_blender":BOXES}}
    (out/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("LOUNGE_RADIO_BUILT",triangles,len(data),manifest["asset"]["sha256"])


if __name__=="__main__":main()
