"""Check the actual bounded raw mesh, materials and original visual envelopes."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import stat
import struct
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "city"))
from validate_kit import glb, require, vec_eq

ID = "LOUNGE_RADIO"
SHA = "27864e624ba0007fb900a500c17029bda104a73b69e994cad9ec8ea17e0cd0af"
PALETTE = {"Wood":"#987d5e","WoodEdge":"#695741","Olive":"#78806a","DarkOlive":"#475043",
           "Brass":"#bfaa78","Cream":"#d3c6a8","Dial":"#333833","Tick":"#b6ab8c"}
BOXES = [{"min":[-.26,-.115,0.0],"max":[.26,.115,.30]}]

def linear(c):
    return c / 12.92 if c <= .04045 else ((c+.055)/1.055)**2.4

def validate(folder):
    manifest = folder/"manifest.json"
    source = folder/(ID+".glb")
    for path,cap in ((manifest,8192),(source,65536)):
        info=path.lstat()
        require(stat.S_ISREG(info.st_mode) and 0<info.st_size<=cap,"Unbounded or nonregular asset")
    m=json.loads(manifest.read_text(encoding="utf8"))
    e=m["asset"]
    require(set(m)=={"asset","license","schema","units"} and m["license"]=="MIT"
            and m["schema"]=="liminal-lounge-radio/v1" and m["units"]=="metres","Incorrect manifest")
    require(e["id"]==ID and e["file"]==source.name and e["sha256"]==SHA and e["bytes"]==41792
            and e["triangles"]==682 and e["palette_srgb"]==PALETTE
            and e["tabletop_envelope_blender"]==BOXES,"Unexpected asset contract")
    raw,s,b=glb(source)
    require(len(raw)==e["bytes"] and hashlib.sha256(raw).hexdigest()==SHA,"Incorrect asset pin")
    require(set(s)=={"asset","scene","scenes","nodes","materials","meshes","accessors","bufferViews","buffers"}
            and s["scene"]==0 and len(s["scenes"])==1 and s["scenes"][0]["nodes"]==[0]
            and len(s["meshes"])==1 and len(s["nodes"])==1,"Unexpected geometry or behavior")
    require(s["nodes"][0]=={"extras":{"asset_id":ID,"kit_version":1,"unit":"meter","front":"-Y"},
                            "mesh":0,"name":ID},"Unexpected node or transform")
    require(s["meshes"][0]["name"]==ID+"_Mesh","Unexpected mesh identity")
    require(len(s["materials"])==8 and {x["name"] for x in s["materials"]}=={"RADIO_"+n for n in PALETTE}
            and {x["name"] for x in s["materials"]}==set(e["materials"]),"Material identities")
    for mat in s["materials"]:
        n=mat["name"].removeprefix("RADIO_")
        require(set(mat)=={"doubleSided","name","pbrMetallicRoughness"} and mat["doubleSided"] is True,"Unexpected material behavior")
        p=mat["pbrMetallicRoughness"]
        h=PALETTE[n]
        require(set(p)=={"baseColorFactor","metallicFactor","roughnessFactor"}
                and vec_eq(p["baseColorFactor"],[linear(int(h[i:i+2],16)/255) for i in (1,3,5)]+[1])
                and math.isclose(p["metallicFactor"],.22 if n=="Brass" else 0,abs_tol=1e-5)
                and math.isclose(p["roughnessFactor"],.56 if n=="Brass" else .82,abs_tol=1e-5),
                "Unexpected PBR values")
    def read(ix,typ,component,fmt):
        a=s["accessors"][ix];v=s["bufferViews"][a["bufferView"]]
        require(a["type"]==typ and a["componentType"]==component and 0<a["count"]<=2048 and "sparse" not in a,"Unexpected accessor")
        size=struct.calcsize(fmt);stride=v.get("byteStride",size)
        offset=v.get("byteOffset",0)+a.get("byteOffset",0)
        require(size<=stride and offset+stride*(a["count"]-1)+size<=v.get("byteOffset",0)+v["byteLength"],"Accessor overflow")
        values=[struct.unpack_from(fmt,b,offset+i*stride) for i in range(a["count"])]
        require(all(math.isfinite(x) for value in values for x in value),"Nonfinite accessor")
        if typ=="VEC3" and "min" in a:
            require(vec_eq(a["min"],[min(p[k] for p in values) for k in range(3)])
                    and vec_eq(a["max"],[max(p[k] for p in values) for k in range(3)]),"False vertex bounds")
        return values
    points=[];count=0
    for p in s["meshes"][0]["primitives"]:
        require(set(p)=={"attributes","indices","material"} and set(p["attributes"])=={"POSITION","NORMAL"}
                and 0<=p["material"]<8,"Unexpected primitive")
        pos=read(p["attributes"]["POSITION"],"VEC3",5126,"<3f")
        norms=read(p["attributes"]["NORMAL"],"VEC3",5126,"<3f")
        require(len(norms)==len(pos) and all(abs(sum(x*x for x in v)-1)<.001 for v in norms),"Invalid normals")
        a=s["accessors"][p["indices"]];comp=a["componentType"]
        require(comp in (5121,5123,5125),"Invalid index type")
        indices=[x[0] for x in read(p["indices"],"SCALAR",comp,{5121:"<B",5123:"<H",5125:"<I"}[comp])]
        require(len(indices)%3==0 and all(i<len(pos) for i in indices),"Invalid indices")
        local=[(v[0],-v[2],v[1]) for v in pos]
        points.extend(local)
        for i in range(0,len(indices),3):
            tri=[local[j] for j in indices[i:i+3]]
            require(len(set(tri))==3 and any(all(all(box["min"][k]-1e-5<=v[k]<=box["max"][k]+1e-5 for k in range(3)) for v in tri) for box in BOXES),"Triangle outside existing envelope")
            count+=1
    require(count==682 and count<=700,"Unexpected triangle count")
    require(vec_eq([min(p[k] for p in points) for k in range(3)],e["bounds"]["min_blender_m"])
            and vec_eq([max(p[k] for p in points) for k in range(3)],e["bounds"]["max_blender_m"]),"Actual bounds mismatch")
    print("LOUNGE_RADIO_RAW_OK",count,len(raw))
    return m

if __name__=="__main__":
    cli=argparse.ArgumentParser();cli.add_argument("folder",type=Path);cli.add_argument("--compare",type=Path);a=cli.parse_args()
    one=validate(a.folder)
    if a.compare:
        require(one==validate(a.compare) and all((a.folder/f).read_bytes()==(a.compare/f).read_bytes() for f in (ID+".glb","manifest.json")),"Repeat bytes differ")
        print("LOUNGE_RADIO_REPEAT_BYTES_OK")
