#!/usr/bin/env python3
"""Bake an original periodic 512px terrazzo tile, without external images.

The tile represents roughly 1.18 m (the existing 0.85 world triplanar
scale). Angular mineral chips, cement and recessed grout share coherent
pigment/roughness/height. Normal gradients use metres, not a color image.
Only the fixed Atrium high-detail finish uses these three prepared maps.
Python standard library; no model, network, third-party textures or importer.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import zlib

SIZE=512
TEXEL_METRES=1/(0.85*SIZE)
FIELDS=("albedo","roughness","normal")
NAMES={field:f"atrium_terrazzo_512_{field}.png.raw" for field in FIELDS}
MASK=0xffffffff

def rnd(x,y,salt):
    # Explicit deterministic 32-bit avalanche, independent of hash seed.
    n=(x*0x1f123bb5 ^ y*0x05491333 ^ salt*0x9e3779b9)&MASK
    n=((n^(n>>16))*0x7feb352d)&MASK
    n=((n^(n>>15))*0x846ca68b)&MASK
    return ((n^(n>>16))&MASK)/MASK

def noise(x,y,step,salt):
    count=SIZE//step
    ix,iy=x//step,y//step
    fx,fy=(x%step)/step,(y%step)/step
    fx,fy=fx*fx*(3-2*fx),fy*fy*(3-2*fy)
    a=rnd(ix,iy,salt)*(1-fx)+rnd((ix+1)%count,iy,salt)*fx
    b=rnd(ix,(iy+1)%count,salt)*(1-fx)+rnd((ix+1)%count,(iy+1)%count,salt)*fx
    return a*(1-fy)+b*fy

def q(value):
    return int(min(1,max(0,value))*255+0.5)

def inside(x,y,polygon):
    # Original closed irregular angular chip silhouette, with antialiasing.
    hit=False
    px,py=polygon[-1]
    for ax,ay in polygon:
        if (ay>y)!=(py>y) and x<(px-ax)*(y-ay)/(py-ay)+ax:
            hit=not hit
        px,py=ax,ay
    return hit

PALETTE=((0.49,.52,.50),(.66,.68,.64),(.97,.93,.84),(.78,.70,.61),(.88,.85,.79))

def bake():
    rgb=bytearray(SIZE*SIZE*3)
    rough=[0.0]*(SIZE*SIZE)
    height=[0.0]*(SIZE*SIZE)
    for y in range(SIZE):
        for x in range(SIZE):
            i=y*SIZE+x
            coarse=noise(x,y,64,31)
            medium=noise(x,y,16,43)
            grain=rnd(x,y,19)-.5
            stone=.83+.10*coarse+.025*medium+.026*grain
            rgb[i*3:i*3+3]=bytes((q(stone),q(stone*.99),q(stone*.965)))
            rough[i]=.355+.075*medium+.020*grain
            height[i]=(coarse-.5)*.00012+(medium-.5)*.00010+grain*.00020

    # Two physically distinct mineral sizes, original irregular polygon
    # silhouettes and four subpixel coverage samples at each edge.
    for step,density,rmin,rmax,salt in [(8,.25,1.0,2.2,101),(16,.80,2.5,7.0,173)]:
        for cy in range(SIZE//step):
            for cx in range(SIZE//step):
                if rnd(cx,cy,salt)>density:
                    continue
                x=(cx+.5)*step+(rnd(cx,cy,salt+1)-.5)*step*.50
                y=(cy+.5)*step+(rnd(cx,cy,salt+2)-.5)*step*.50
                radius=rmin+(rmax-rmin)*rnd(cx,cy,salt+3)
                vertices=5+int(rnd(cx,cy,salt+4)*3)
                rotate=math.tau*rnd(cx,cy,salt+5)
                polygon=[]
                for k in range(vertices):
                    theta=rotate+math.tau*k/vertices
                    r=radius*(.72+.28*rnd(cx,cy,salt+10+k))
                    polygon.append((r*math.cos(theta),r*math.sin(theta)))
                color=PALETTE[min(len(PALETTE)-1,int(rnd(cx,cy,salt+20)*len(PALETTE)))]
                polish=.265+.105*rnd(cx,cy,salt+21)
                level=(rnd(cx,cy,salt+22)-.5)*.00030
                for iy in range(math.floor(y-radius-1),math.ceil(y+radius+1)):
                    for ix in range(math.floor(x-radius-1),math.ceil(x+radius+1)):
                        covered=sum(inside(ix+sx-x,iy+sy-y,polygon)
                                    for sx,sy in ((.25,.25),(.75,.25),(.25,.75),(.75,.75)))/4
                        if covered==0:
                            continue
                        xx,yy=ix%SIZE,iy%SIZE
                        i=yy*SIZE+xx
                        grain=rnd(xx,yy,salt+23)-.5
                        # Small internal mineral variations, not repeated
                        # squares. Polish and micro-height follow pigment.
                        for channel in range(3):
                            pigment=q(color[channel]*(.98+.055*grain))
                            rgb[i*3+channel]=int(rgb[i*3+channel]*(1-covered)+pigment*covered+.5)
                        rough[i]=rough[i]*(1-covered)+(polish+grain*.018)*covered
                        height[i]=height[i]*(1-covered)+(level+grain*.00013)*covered

    # Preserve the original full-tile grout spacing. Four texels at 512
    # are the same ~9 mm as two texels at 256; next four are the taper.
    for y in range(SIZE):
        for x in range(SIZE):
            edge=min(x,y,SIZE-1-x,SIZE-1-y)
            if edge>=8:
                continue
            i=y*SIZE+x
            blend=1.0 if edge<4 else (8-edge)/5
            grout=(q(.45),q(.43),q(.39))
            for k in range(3):
                rgb[i*3+k]=int(rgb[i*3+k]*(1-blend)+grout[k]*blend+.5)
            rough[i]=rough[i]*(1-blend)+.86*blend
            height[i]=height[i]*(1-blend)-.0018*blend

    rm=bytearray(SIZE*SIZE*3)
    nm=bytearray(SIZE*SIZE*3)
    for y in range(SIZE):
        for x in range(SIZE):
            i=y*SIZE+x
            rv=q(rough[i])
            rm[i*3:i*3+3]=bytes((rv,rv,rv))
            dx=(height[y*SIZE+(x-1)%SIZE]-height[y*SIZE+(x+1)%SIZE])/(2*TEXEL_METRES)
            dy=(height[((y-1)%SIZE)*SIZE+x]-height[((y+1)%SIZE)*SIZE+x])/(2*TEXEL_METRES)
            length=math.sqrt(dx*dx+dy*dy+1)
            nm[i*3:i*3+3]=bytes((q(.5+.5*dx/length),q(.5+.5*dy/length),q(.5+.5/length)))
    return {"albedo":rgb,"roughness":rm,"normal":nm}

def chunk(name,content):
    return struct.pack(">I",len(content))+name+content+struct.pack(">I",zlib.crc32(name+content)&MASK)

def png_rgb(data):
    assert len(data)==SIZE*SIZE*3
    # Deterministically choose among PNG None/Sub/Up filters for compact
    # fixed raw files. No metadata timestamps or external image libraries.
    stride=SIZE*3
    previous=bytes(stride)
    out=bytearray()
    for row in range(SIZE):
        line=bytes(data[row*stride:(row+1)*stride])
        sub=bytes((v-(line[i-3] if i>=3 else 0))&255 for i,v in enumerate(line))
        up=bytes((v-previous[i])&255 for i,v in enumerate(line))
        filters=(line,sub,up)
        kind=min(range(3),key=lambda k:sum(min(v,256-v) for v in filters[k]))
        out.append(kind)
        out.extend(filters[kind])
        previous=line
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",SIZE,SIZE,8,2,0,0,0))
            +chunk(b"IDAT",zlib.compress(out,9))+chunk(b"IEND",b""))

def generate(output):
    output.mkdir(parents=True,exist_ok=False)
    maps={}
    for field,data in bake().items():
        raw=png_rgb(data)
        name=NAMES[field]
        (output/name).write_bytes(raw)
        maps[field]={"file":name,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
    manifest={"format":"liminal-atrium-terrazzo/1","license":"MIT","resolution":SIZE,
              "channels":"RGB8","world_scale":0.85,"maps":maps}
    (output/"manifest.json").write_text(json.dumps(manifest,sort_keys=True,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(manifest,sort_keys=True))

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path,help="new output directory (never overwrite)")
    generate(parser.parse_args().output)
