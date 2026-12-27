"""Validate the checked-in asset bytes without Blender, optionally compare a rebuild."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import stat

EXPECTED = ["CITY_OfficeTower", "CITY_HotelFacade", "CITY_SubwayEntrance", "CITY_StreetModule"]
LIMIT = 1_048_576

def require(ok, why):
    if not ok:
        raise ValueError(why)

def glb(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and 20 <= info.st_size <= LIMIT, "GLB is not a bounded regular file")
    raw = path.read_bytes()
    require(len(raw) == info.st_size, "GLB changed during read")
    magic, version, length = struct.unpack_from("<4sII", raw)
    require(magic == b"glTF" and version == 2 and length == len(raw), "GLB header invalid")
    at, chunks = 12, {}
    while at < len(raw):
        require(at+8 <= len(raw), "Truncated GLB chunk header")
        size, kind = struct.unpack_from("<I4s", raw, at)
        at += 8
        require(size % 4 == 0 and size <= len(raw)-at and kind not in chunks, "Bad GLB chunk")
        chunks[kind] = raw[at:at+size]
        at += size
    require(at == len(raw) and list(chunks) == [b"JSON",b"BIN\0"], "Unexpected GLB chunks")
    scene = json.loads(chunks[b"JSON"])
    require(scene.get("asset", {}).get("version") == "2.0", "Bad glTF version")
    require(len(scene["buffers"]) == 1 and "uri" not in scene["buffers"][0], "External buffer")
    require(scene["buffers"][0]["byteLength"] <= len(chunks[b"BIN\0"]), "Buffer overflow")
    require(not any(scene.get(key) for key in ("images","textures","animations","skins","cameras","extensionsUsed")),
            "Kit must have no external textures, cameras, rigs, extensions or animation")
    for view in scene["bufferViews"]:
        require(view["buffer"] == 0 and view["byteLength"] > 0 and
                0 <= view.get("byteOffset",0) <= scene["buffers"][0]["byteLength"] - view["byteLength"],
                "Invalid packed buffer range")
    return raw, scene, chunks[b"BIN\0"]

def vec_eq(x,y,tol=0.0001):
    return len(x)==len(y) and all(abs(a-b)<=tol for a,b in zip(x,y))

def validate(folder):
    manifest = folder/"manifest.json"
    info = manifest.lstat()
    require(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= 100_000,"Manifest not a bounded regular file")
    data = json.loads(manifest.read_text(encoding="utf8"))
    require(data["schema"] == "liminal-city-modular-kit/v1" and data["license"]=="MIT", "Invalid kit schema/license")
    require(data["units"]=="metres" and data["grid_m"]==1, "Invalid unit contract")
    require([e["id"] for e in data["assets"]]==EXPECTED, "Unexpected asset IDs/order")
    editable = (folder/"city-kit.blend").lstat()
    require(stat.S_ISREG(editable.st_mode) and 0 < editable.st_size <= LIMIT, "Editable library missing/oversized")
    for e in data["assets"]:
        ident = e["id"]
        require(e["file"] == ident+".glb", "Unsafe file name")
        raw, s, bin_data=glb(folder/e["file"])
        require(len(raw)==e["bytes"] and hashlib.sha256(raw).hexdigest()==e["sha256"], "GLB checksum mismatch")
        require(len(s["meshes"])==1 and len(s["nodes"])==1, "Expected one mesh and one origin")
        n=s["nodes"][0]
        require(n.get("name")==ident and n.get("mesh")==0 and n.get("extras",{}).get("asset_id")==ident,
                "Stable ID missing")
        require(all(k not in n for k in ("matrix","translation","rotation","scale")), "Non-local transform")
        require([m["name"] for m in s["materials"]]==e["materials"] or
                set(m["name"] for m in s["materials"])==set(e["materials"]), "Materials mismatch")
        mins=[math.inf]*3; maxs=[-math.inf]*3; triangles=0
        for primitive in s["meshes"][0]["primitives"]:
            require(primitive.get("mode",4)==4 and "indices" in primitive, "Non-triangle primitive")
            require(0<=primitive["material"]<len(s["materials"]), "Bad material")
            pos=s["accessors"][primitive["attributes"]["POSITION"]]
            ix=s["accessors"][primitive["indices"]]
            require(pos["componentType"]==5126 and pos["type"]=="VEC3" and pos["count"]>0, "Bad vertex accessor")
            require(ix["componentType"] in (5121,5123,5125) and ix["type"]=="SCALAR" and ix["count"]%3==0, "Bad index accessor")
            triangles += ix["count"]//3
            # Check actual POSITION bytes, not just advertised accessor min/max.
            view=s["bufferViews"][pos["bufferView"]]
            stride=view.get("byteStride",12)
            offset=view.get("byteOffset",0)+pos.get("byteOffset",0)
            require(stride>=12 and offset+stride*(pos["count"]-1)+12<=view.get("byteOffset",0)+view["byteLength"],
                    "Vertex bytes exceed buffer view")
            points=[struct.unpack_from("<3f",bin_data,offset+i*stride) for i in range(pos["count"])]
            require(all(math.isfinite(v) for p in points for v in p), "Nonfinite vertex")
            local_min=[min(p[i] for p in points) for i in range(3)]
            local_max=[max(p[i] for p in points) for i in range(3)]
            require(vec_eq(local_min,pos["min"]) and vec_eq(local_max,pos["max"]), "Advertised bounds not actual")
            for i in range(3):
                mins[i]=min(mins[i],local_min[i]); maxs[i]=max(maxs[i],local_max[i])
            iv=s["bufferViews"][ix["bufferView"]]
            fmt={5121:"B",5123:"H",5125:"I"}[ix["componentType"]]
            sz=struct.calcsize("<"+fmt)
            io=iv.get("byteOffset",0)+ix.get("byteOffset",0)
            require(io+sz*ix["count"]<=iv.get("byteOffset",0)+iv["byteLength"], "Index bytes exceed buffer view")
            require(all(x[0]<pos["count"] for x in struct.iter_unpack("<"+fmt,bin_data[io:io+sz*ix["count"]])),
                    "Out-of-range triangle index")
        require(triangles==e["triangles"], "Triangle count mismatch")
        b=e["bounds"]
        # Blender XYZ -> glTF XZY with the original Y negated.
        low=b["min_blender_m"]; high=b["max_blender_m"]
        require(vec_eq(mins,[low[0],low[2],-high[1]]) and vec_eq(maxs,[high[0],high[2],-low[1]]),
                "World bounds or axes mismatch")
        fx,fy=e["footprint_grid_m"]
        require(-fx/2<=low[0] and high[0]<=fx/2 and -fy/2<=low[1] and high[1]<=fy/2,
                "Does not fit grid footprint")
        require(bool(e["collision_boxes_blender_local"]), "No collision guidance")
        for box in e["collision_boxes_blender_local"]:
            center,size=box["center_blender_m"],box["size_blender_m"]
            require(len(center)==len(size)==3 and all(math.isfinite(v) for v in center+size) and min(size)>0,
                    "Invalid collision box")
            require(all(low[i]-.0001<=center[i]-size[i]/2<=center[i]+size[i]/2<=high[i]+.0001 for i in range(3)),
                    "Collision box outside asset")
        print(f"VALID {ident} {triangles} triangles {len(raw)} bytes actual glTF bounds: {mins} / {maxs}")
    return data

def main():
    p=argparse.ArgumentParser()
    p.add_argument("folder",type=Path)
    p.add_argument("--compare",type=Path)
    a=p.parse_args()
    one=validate(a.folder)
    if a.compare:
        two=validate(a.compare)
        require(one==two,"Rebuilt manifest differs from stored")
        for e in one["assets"]:
            require((a.folder/e["file"]).read_bytes()==(a.compare/e["file"]).read_bytes(),"GLB bytes differ")
        print("CITY_KIT_REPEAT_GLB_BYTES_OK")
    print("CITY_KIT_VALID")

if __name__=="__main__":
    main()
