"""Verify original CRT GLB binary geometry, bounded points and manifest."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import stat
import struct
import sys

# Reuse the existing fixed city kit's container and byte-range verifier.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "city"))
from validate_kit import glb, require, vec_eq

ASSET = "BROADCAST_CRT"
BOXES = [
    {"min": [-1.2, -.8, 0.0], "max": [1.2, .8, 1.1]},
    {"min": [-.7, -.65, 1.1], "max": [.7, .65, 2.2]},
]


def validate(folder):
    metadata=folder/"manifest.json"
    info=metadata.lstat()
    require(stat.S_ISREG(info.st_mode) and 0<info.st_size<8192,"Broadcast manifest must be bounded regular")
    manifest=json.loads(metadata.read_text(encoding="utf8"))
    require(manifest["schema"]=="liminal-broadcast-crt/v1" and manifest["license"]=="MIT" and manifest["units"]=="metres","Broadcast manifest schema/license")
    asset=manifest["asset"]
    require(asset["id"]==ASSET and asset["file"]==ASSET+".glb" and asset["existing_collision_envelopes_blender"]==BOXES,"Broadcast identity/envelopes changed")
    data,scene,binary=glb(folder/asset["file"])
    require(len(data)==asset["bytes"] and hashlib.sha256(data).hexdigest()==asset["sha256"],"Broadcast digest mismatch")
    require(len(scene["meshes"])==1 and len(scene["nodes"])==1,"One mesh and origin required")
    node=scene["nodes"][0]
    require(node.get("name")==ASSET and node.get("mesh")==0 and node.get("extras",{}).get("asset_id")==ASSET,"Broadcast stable mesh ID missing")
    require(not any(k in node for k in ("matrix","translation","rotation","scale","children","camera","skin")),"Nonlocal transform or extraneous node")
    require(scene["scenes"][scene.get("scene",0)]["nodes"]==[0],"Unexpected root scene")
    require(set(m["name"] for m in scene["materials"])==set(asset["materials"]),"Broadcast material mismatch")
    for material in scene["materials"]:
        require(not any(material.get("emissiveFactor",[])) and not material.get("extensions"),"Inactive monitor must not emit or extend")
        require("emissiveTexture" not in material and "normalTexture" not in material and "occlusionTexture" not in material and "baseColorTexture" not in material.get("pbrMetallicRoughness",{}) and "metallicRoughnessTexture" not in material.get("pbrMetallicRoughness",{}),"No texture allowed")
    all_points=[]
    triangles=0
    for primitive in scene["meshes"][0]["primitives"]:
        require(primitive.get("mode",4)==4 and "indices" in primitive,"Unindexed or nontriangle primitive")
        accessor=scene["accessors"][primitive["attributes"]["POSITION"]]
        require(accessor["componentType"]==5126 and accessor["type"]=="VEC3" and accessor["count"]>0,"Position accessor invalid")
        view=scene["bufferViews"][accessor["bufferView"]]
        offset=view.get("byteOffset",0)+accessor.get("byteOffset",0)
        stride=view.get("byteStride",12)
        require(stride>=12 and offset>=view.get("byteOffset",0) and offset+stride*(accessor["count"]-1)+12<=view.get("byteOffset",0)+view["byteLength"],"Position bytes overflow")
        points=[struct.unpack_from("<3f",binary,offset+i*stride) for i in range(accessor["count"])]
        require(all(math.isfinite(v) for p in points for v in p),"Nonfinite mesh position")
        require(vec_eq([min(p[i] for p in points) for i in range(3)],accessor["min"]) and vec_eq([max(p[i] for p in points) for i in range(3)],accessor["max"]),"Accessor bounds differ from actual bytes")
        points=[(x,-z,y) for x,y,z in points] # glTF -> Blender
        all_points.extend(points)
        indices=scene["accessors"][primitive["indices"]]
        require(indices["type"]=="SCALAR" and indices["componentType"] in (5121,5123,5125) and indices["count"]%3==0,"Invalid index accessor")
        index_view=scene["bufferViews"][indices["bufferView"]]
        index_offset=index_view.get("byteOffset",0)+indices.get("byteOffset",0)
        fmt={5121:"B",5123:"H",5125:"I"}[indices["componentType"]]
        size=struct.calcsize("<"+fmt)
        require(index_offset>=index_view.get("byteOffset",0) and index_offset+size*indices["count"]<=index_view.get("byteOffset",0)+index_view["byteLength"],"Index bytes overflow")
        ix=[i[0] for i in struct.iter_unpack("<"+fmt,binary[index_offset:index_offset+size*indices["count"]])]
        require(all(i<len(points) for i in ix),"Index outside positions")
        for at in range(0,len(ix),3):
            corners=[points[i] for i in ix[at:at+3]]
            require(any(all(all(box["min"][a]-1e-5<=p[a]<=box["max"][a]+1e-5 for a in range(3)) for p in corners) for box in BOXES),"Actual triangle extends outside either fixed collider")
            triangles+=1
    bounds=asset["bounds"]
    require(triangles==asset["triangles"] and vec_eq([min(p[i] for p in all_points) for i in range(3)],bounds["min_blender_m"]) and vec_eq([max(p[i] for p in all_points) for i in range(3)],bounds["max_blender_m"]),"Actual geometry bounds/count mismatch")
    print("BROADCAST_CRT_VALID",triangles,len(data),asset["sha256"])
    return manifest


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    parser.add_argument("--compare",type=Path)
    args=parser.parse_args()
    one=validate(args.folder)
    if args.compare:
        require(one==validate(args.compare),"Rebuilt manifest differs")
        require((args.folder/(ASSET+".glb")).read_bytes()==(args.compare/(ASSET+".glb")).read_bytes(),"Rebuilt GLB differs")
        print("BROADCAST_CRT_REPEAT_BYTES_OK")
