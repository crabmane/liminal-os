"""Verify original fascia binary positions, triangles and normalized UVs."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import stat
import struct
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"city"))
from validate_kit import glb,require,vec_eq

ASSET="RETAIL_FASCIA"
ENVELOPE={"min":[-1.75,-.13,.29],"max":[1.75,.09,2.33]}


def floats(scene,binary,index,kind,width):
    accessor=scene["accessors"][index]
    require(accessor["type"]==kind and accessor["componentType"]==5126 and accessor["count"]>0,"Bad float accessor")
    view=scene["bufferViews"][accessor["bufferView"]]
    offset=view.get("byteOffset",0)+accessor.get("byteOffset",0)
    stride=view.get("byteStride",4*width)
    require(stride>=4*width and offset>=view.get("byteOffset",0) and
            offset+stride*(accessor["count"]-1)+4*width<=view.get("byteOffset",0)+view["byteLength"],"Accessor outside bytes")
    values=[struct.unpack_from("<"+"f"*width,binary,offset+i*stride) for i in range(accessor["count"])]
    require(all(math.isfinite(v) for p in values for v in p),"Nonfinite accessor")
    return accessor,values


def validate(folder):
    file=folder/"manifest.json";info=file.lstat()
    require(stat.S_ISREG(info.st_mode) and 0<info.st_size<8192,"Fascia manifest not bounded regular")
    manifest=json.loads(file.read_text(encoding="utf8"))
    require(manifest["schema"]=="liminal-retail-fascia/v1" and manifest["license"]=="MIT" and manifest["units"]=="metres","Manifest schema/license")
    asset=manifest["asset"]
    require(asset["id"]==ASSET and asset["file"]==ASSET+".glb" and asset["existing_visual_envelope_blender"]==ENVELOPE and asset["uv_layer"]=="FasciaUV","Manifest identity or envelope/UV changed")
    raw,scene,binary=glb(folder/asset["file"])
    require(len(raw)==asset["bytes"] and hashlib.sha256(raw).hexdigest()==asset["sha256"],"Fascia digest mismatch")
    require(len(scene["meshes"])==1 and len(scene["nodes"])==1,"Expected one mesh/origin")
    node=scene["nodes"][0]
    require(node.get("name")==ASSET and node.get("mesh")==0 and node.get("extras",{}).get("asset_id")==ASSET,"Stable mesh ID missing")
    require(not any(k in node for k in ("matrix","translation","rotation","scale","children","camera","skin")),"Nonlocal transform or extraneous node")
    require(scene["scenes"][scene.get("scene",0)]["nodes"]==[0],"Unexpected root scene")
    require(set(m["name"] for m in scene["materials"])==set(asset["materials"]),"Fascia materials mismatch")
    for m in scene["materials"]:
        require(not any(m.get("emissiveFactor",[])) and not m.get("extensions"),"Fascia must not emit or extend")
        require(not any(k in m for k in ("emissiveTexture","normalTexture","occlusionTexture")) and not any(k in m.get("pbrMetallicRoughness",{}) for k in ("baseColorTexture","metallicRoughnessTexture")),"Texture not allowed")
    all_points=[];triangles=0;uv_count=0
    for primitive in scene["meshes"][0]["primitives"]:
        require(primitive.get("mode",4)==4 and "indices" in primitive and "TEXCOORD_0" in primitive["attributes"],"Triangle/UV data required")
        accessor,positions=floats(scene,binary,primitive["attributes"]["POSITION"],"VEC3",3)
        require(vec_eq([min(p[i] for p in positions) for i in range(3)],accessor["min"]) and vec_eq([max(p[i] for p in positions) for i in range(3)],accessor["max"]),"Accessor bounds mismatch")
        _,uv=floats(scene,binary,primitive["attributes"]["TEXCOORD_0"],"VEC2",2)
        require(len(uv)==len(positions) and all(-1e-5<=v<=1.00001 for pair in uv for v in pair),"UV count/domain mismatch")
        require(len(set(uv))>1,"Collapsed UVs")
        uv_count+=len(uv)
        points=[(x,-z,y) for x,y,z in positions]
        require(all(all(ENVELOPE["min"][i]-1e-5<=p[i]<=ENVELOPE["max"][i]+1e-5 for i in range(3)) for p in points),"Actual point outside existing fascia envelope")
        all_points.extend(points)
        accessor_i=scene["accessors"][primitive["indices"]]
        require(accessor_i["type"]=="SCALAR" and accessor_i["componentType"] in (5121,5123,5125) and accessor_i["count"]%3==0,"Index accessor invalid")
        view=scene["bufferViews"][accessor_i["bufferView"]]
        offset=view.get("byteOffset",0)+accessor_i.get("byteOffset",0)
        fmt={5121:"B",5123:"H",5125:"I"}[accessor_i["componentType"]];size=struct.calcsize("<"+fmt)
        require(offset>=view.get("byteOffset",0) and offset+size*accessor_i["count"]<=view.get("byteOffset",0)+view["byteLength"],"Index bytes overflow")
        indices=[i[0] for i in struct.iter_unpack("<"+fmt,binary[offset:offset+size*accessor_i["count"]])]
        require(all(i<len(points) for i in indices),"Index outside position data")
        for i in range(0,len(indices),3):
            tri=[points[j] for j in indices[i:i+3]]
            require(any(all(abs(p[0])<=1.75001 and abs(p[1]-y)<=.09001 and abs(p[2]-z)<=h+.00001 for p in tri)
                        for y,z,h in [(0,.35,.06),(0,.95,.06),(0,1.55,.06),(-.04,2.18,.15)]),"Triangle spans outside old separate trim boxes")
        triangles+=len(indices)//3
    bounds=asset["bounds"]
    require(triangles==asset["triangles"] and vec_eq([min(p[i] for p in all_points) for i in range(3)],bounds["min_blender_m"]) and vec_eq([max(p[i] for p in all_points) for i in range(3)],bounds["max_blender_m"]),"Actual bounds/triangles mismatch")
    print("RETAIL_FASCIA_VALID",triangles,uv_count,len(raw),asset["sha256"])
    return manifest

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("folder",type=Path);p.add_argument("--compare",type=Path)
    a=p.parse_args();one=validate(a.folder)
    if a.compare:
        require(one==validate(a.compare),"Rebuilt manifest differs")
        require((a.folder/(ASSET+".glb")).read_bytes()==(a.compare/(ASSET+".glb")).read_bytes(),"Rebuilt GLB differs")
        print("RETAIL_FASCIA_REPEAT_BYTES_OK")
