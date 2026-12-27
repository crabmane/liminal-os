"""Original Atrium arithmetic/directory console. Blender 4.3.2, metre scale."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import bpy

ASSET="ATRIUM_CALCULATOR"
# Existing Atrium DIRECTORY solid collider and its separate render-only display.
# Blender -Y front maps to Godot +Z front, Z up maps to Godot +Y.
BOXES=[{"min":[-.39,-.225,0.0],"max":[.39,.225,1.30]},
       {"min":[-.335,-.265,1.04],"max":[.335,-.215,1.46]}]
PALETTE={"Shell":"#b9b4a0","Deck":"#a7a58f","Teal":"#536f69","DarkTeal":"#364c49",
         "Brass":"#a08d62","Glass":"#263734","Charcoal":"#333c3c","KeyLight":"#c2beaa","KeyTeal":"#718378"}
MAX_TRIANGLES=600
MAX_BYTES=65536


def linear(c):
    return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4


def material(name):
    h=PALETTE[name]
    rgb=tuple(linear(int(h[i:i+2],16)/255) for i in (1,3,5))
    m=bpy.data.materials.new("CALCULATOR_"+name)
    m.diffuse_color=(*rgb,1);m.use_nodes=True
    shader=m.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value=(*rgb,1)
    shader.inputs["Roughness"].default_value=.29 if name=="Glass" else (.56 if name=="Brass" else .82)
    shader.inputs["Metallic"].default_value=.22 if name=="Brass" else (.04 if name=="Glass" else 0)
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
    def key(self,x,y,name):
        # Slanted deck rises toward the back. Four rows of tapered keycaps
        # are separate solid geometry, not texture or functioning buttons.
        slope=(1.00-.83)/(.095+.205)
        angle=math.atan(slope);sin,cos=math.sin(angle),math.cos(angle)
        z=.83+(y+.205)*slope
        rings=[]
        for h,w,d in ((.002,.103,.048),(.022,.089,.039)):
            rings.append(self.verts([(x+u,y+v*cos-h*sin,z+v*sin+h*cos)
                                    for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]))
        self.join_rings(*rings,name)
        self.face(rings[0][::-1],name);self.face(rings[1],name)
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


def console():
    m=Mesh()
    # Cast-metal toe kick, tapered molded pedestal and recessed service panel.
    m.pedestal((.375,-.209,.205,.008,.035),(.365,-.205,.202,.085,.035),"DarkTeal")
    m.pedestal((.300,-.194,.17,.085,.032),(.315,-.198,.178,.757,.035),"Shell")
    m.box((0,-.204,.435),(.454,.018,.48),"DarkTeal")
    m.box((0,-.213,.435),(.423,.012,.449),"Teal")
    m.box((0,-.218,.620),(.19,.008,.022),"Brass")
    for h in (.29,.327,.364):
        m.box((0,-.220,h),(.25,.006,.013),"Charcoal")
    m.box((0,-.211,.72),(.34,.013,.016),"Brass")
    # Sloping arithmetic deck; housing and every key stay within the old solid.
    m.profile(-.343,.343,[(-.214,.749),(.095,.749),(.095,1.0),(-.205,.83)],"Deck")
    # Two slender side trim strips visibly frame the four-by-four keypad.
    for x in (-.316,.316):
        m.profile(x-.014,x+.014,[(-.202,.832),(.065,.984),(.066,.993),(-.202,.843)],"DarkTeal")
    for row,y in enumerate((-.171,-.11,-.049,.012)):
        for col,x in enumerate((-.21,-.07,.07,.21)):
            n="Brass" if row==3 and col==3 else ("KeyTeal" if col==3 else ("Charcoal" if row==3 else "KeyLight"))
            m.key(x,y,n)
    # CRT body tapers in depth and width toward its warm cream crown.
    m.pedestal((.365,-.20,.205,.995,.036),(.326,-.181,.162,1.294,.04),"Shell")
    # Solid backing inside the old collision volume; shallow display face is
    # separately within exactly the former render-only screen envelope.
    m.box((0,-.212,1.169),(.645,.024,.254),"Deck")
    outer=m.ring_xz(.325,-.219,1.043,1.299,.023)
    edge=m.ring_xz(.314,-.244,1.051,1.291,.023)
    bezel=m.ring_xz(.276,-.248,1.074,1.27,.022)
    rim=m.ring_xz(.256,-.251,1.085,1.259,.022)
    inner=m.ring_xz(.184,-.260,1.104,1.240,.017)
    m.frame(outer,edge,"Shell");m.frame(edge,bezel,"Shell")
    m.frame(bezel,rim,"Charcoal");m.frame(rim,inner,"Glass");m.face(inner,"Glass")
    # Back ventilation seam — inert, no logo, lights or display content.
    for z in (1.07,1.10,1.13,1.16):
        # The taper face retreats slightly with each height.
        y=.205-(z-.995)*(.043/.299)
        m.box((0,y+.003,z),(.30,.006,.012),"Charcoal")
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
    obj=console();bounds,triangles=facts(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    file=out/(ASSET+".glb")
    if "FINISHED" not in bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,export_yup=True,
            export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_texcoords=False):
        raise RuntimeError("GLB export failed")
    data=file.read_bytes()
    if not 0<len(data)<=MAX_BYTES:raise RuntimeError("GLB byte budget")
    manifest={"schema":"liminal-atrium-calculator/v1","license":"MIT","units":"metres",
              "asset":{"id":ASSET,"file":file.name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"bounds":bounds,
                       "triangles":triangles,"materials":[m.name for m in obj.data.materials],
                       "palette_srgb":PALETTE,"existing_body_and_screen_envelopes_blender":BOXES}}
    (out/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf8")
    print("ATRIUM_CALCULATOR_BUILT",triangles,len(data),manifest["asset"]["sha256"])


if __name__=="__main__":main()
