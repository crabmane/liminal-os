"""Optional, independent diagnostic of an actual failure-log screenshot.

Usage: python diagnose_work_screenshot.py /path/to/work-failed.jpg
Requires local Pillow and Tesseract; never used to authorize native keys or as
a CI dependency. The log JPEG is downscaled/quality-reduced. This demonstrates
actual right-pane OCR geometry, not Apple's native Vision result, and refuses
to call a partly recognizable caption a complete route proof.
"""
import csv
import io
import math
from pathlib import Path
import subprocess
import sys
from PIL import Image, ImageDraw
from packaged_work_macos_observe import DIRECTORY, HINT, normalized, observed_state


def rows_for(im, origin, original_size, psm=6):
    stream = io.BytesIO()
    im.save(stream, format="PNG")
    seen = subprocess.run(
        ["tesseract", "stdin", "stdout", "--psm", str(psm), "tsv"],
        input=stream.getvalue(), capture_output=True, check=True, timeout=20,
    )
    lines = {}
    for word in csv.DictReader(io.StringIO(seen.stdout.decode("utf-8")), delimiter="\t"):
        if word["level"] != "5" or not word["text"].strip():
            continue
        key = tuple(word[k] for k in ("page_num", "block_num", "par_num", "line_num"))
        lines.setdefault(key, []).append(word)
    x,y,w,h = origin
    screen_w,screen_h=original_size
    result=[]
    for words in lines.values():
        l=min(int(r["left"]) for r in words); top=min(int(r["top"]) for r in words)
        right=max(int(r["left"])+int(r["width"]) for r in words)
        bottom=max(int(r["top"])+int(r["height"]) for r in words)
        result.append({
            "text":" ".join(r["text"] for r in words),
            "confidence":max(0,min(1,min(float(r["conf"]) for r in words)/100)),
            "x":(x+(l+right)/2*w/im.width)/screen_w,
            "y":1-(y+(top+bottom)/2*h/im.height)/screen_h,
            "_box":(l,top,right,bottom),
        })
    return result


def pane(image):
    w,h=image.size
    x,y=math.floor(.50*w),math.floor(.10*h)
    right,bottom=math.ceil(.90*w),math.ceil(.85*h)
    cropped=image.crop((x,y,right,bottom))
    scale=min(3,2400/max(cropped.size))
    if scale<1: raise ValueError("Image does not permit bounded enlargement.")
    return (cropped.resize(tuple(round(n*scale) for n in cropped.size),Image.Resampling.LANCZOS),
            (x,y,right-x,bottom-y))


def verify(image):
    size=image.size
    full=rows_for(image,(0,0,*size),size)
    cropped,region=pane(image)
    local=rows_for(cropped,region,size)
    x,y,w,h=region
    crop={"left":x/size[0],"right":(x+w)/size[0],"bottom":1-(y+h)/size[1],"top":1-y/size[1]}
    names=[r for r in local if normalized(r["text"])==normalized(DIRECTORY) and r["confidence"]>=.65]
    assert len(names)==1, "No unique confident title recovered by local OCR."
    title=names[0]
    assert .498<title["x"]<.902 and .148<title["y"]<.902
    # The actual title's location, not a fixture coordinate, drives the
    # negative image transformation and the witness geometry.
    altered=cropped.copy()
    box=title["_box"]
    ImageDraw.Draw(altered).rectangle((max(0,box[0]-3),max(0,box[1]-3),
                                      min(altered.width,box[2]+3),min(altered.height,box[3]+3)),fill=(0,0,0))
    masked=rows_for(altered,region,size)
    assert not any(normalized(r["text"])==normalized(DIRECTORY) for r in masked)
    assert not observed_state({"full":[],"pane":masked,"crop":crop},"directory")
    exact_focus=any(normalized(r["text"])==normalized(HINT+"Traveler") and r["confidence"]>=.65 for r in local)
    exact_full=any(normalized(r["text"])==normalized(DIRECTORY) and r["confidence"]>=.65 for r in full)
    complete=observed_state({"full":full,"pane":local,"crop":crop},"directory")
    assert not complete or any(normalized(r["text"])==normalized(HINT+"Traveler") and r["confidence"]>=.65 for r in full+local)
    print(f"WORK_DIAGNOSTIC actual title recovered at x={title['x']:.4f} y={title['y']:.4f}, confidence={title['confidence']:.3f}; "
          f"full-frame exact title={exact_full}; localized exact focus={exact_focus}; complete proof={complete}; actual masked title refused")
    return complete


if __name__=="__main__":
    if len(sys.argv)!=2: raise SystemExit(__doc__)
    verify(Image.open(Path(sys.argv[1])).convert("RGB"))
