"""Check the city kit's exported files (assets/city/kit/*.glb) by opening each one in Blender.

For every part in assets/city/manifest.json: the file is the one the manifest names (SHA-256),
it imports, it holds one object named after the part and a "<part>-colonly" child exactly when
the part stops a walker, its size is the declared size, it stands on its base and is centred on
its origin to within 5 cm, its
triangle count is the manifest's, its materials follow the city_ naming, and it brings no
texture, armature or animation. Exits with status 1 when any check fails.

    blender --background --python tools/blender/validate_kit.py -- [--kit <folder>] [--report <file>]
    python tools/blender/validate_kit.py [--kit <folder>] [--report <file>]

--kit points at another folder of files with the same names, for example the output of
build_kit.py; the SHA-256 and triangle checks then apply only to assets/city/kit.
"""
import os
import re
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import citykit  # noqa: E402

TOLERANCE = 0.002  # metres
CENTRE = 0.05  # how far a part's box may sit off its origin: a screen or a handle on the front
NAME = re.compile(r"^[a-z][a-z0-9_]{1,31}$")


def check_part(part, folder, own):
    problems = []
    path = os.path.join(folder, part["id"] + ".glb")
    if not NAME.match(part["id"]):
        problems.append("the name is not lower_snake_case")
    if not os.path.isfile(path):
        return problems + ["the file is missing"], {}
    if own and citykit.sha256(path) != part["sha256"]:
        problems.append("the file is not the one the manifest names")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.ops.import_scene.gltf(filepath=path) != {"FINISHED"}:
        return problems + ["Blender could not import it"], {}
    objects = {o.name: o for o in bpy.data.objects}
    visual, collider = objects.get(part["id"]), objects.get(part["id"] + citykit.COLLISION_SUFFIX)
    extra = sorted(set(objects) - {part["id"], part["id"] + citykit.COLLISION_SUFFIX})
    if visual is None or visual.type != "MESH":
        return problems + ["no mesh object is named " + part["id"]], {}
    if extra:
        problems.append("unexpected objects: " + ", ".join(extra))
    if bool(collider) != bool(part["collision"]):
        problems.append("collision object " + ("missing" if part["collision"] else "present but the part stops nobody"))
    bpy.context.view_layer.update()
    corners = [visual.matrix_world @ Vector(c) for c in visual.bound_box]
    low = [min(c[i] for c in corners) for i in range(3)]
    high = [max(c[i] for c in corners) for i in range(3)]
    width, height, depth = part["size"]
    measured = {"width": high[0] - low[0], "depth": high[1] - low[1], "height": high[2] - low[2]}
    for label, want in (("width", width), ("depth", depth), ("height", height)):
        if measured[label] > want + TOLERANCE:
            problems.append("%s %.3f m is over the declared %.3f m" % (label, measured[label], want))
        if measured[label] < want * 0.85 - TOLERANCE:
            problems.append("%s %.3f m is well under the declared %.3f m" % (label, measured[label], want))
    if abs(low[2]) > TOLERANCE:
        problems.append("it does not stand on its base (lowest point %.3f m)" % low[2])
    if max(abs(low[0]), abs(high[0])) > width / 2 + CENTRE or max(abs(low[1]), abs(high[1])) > depth / 2 + CENTRE:
        problems.append("it is not centred on its origin")
    visual.data.calc_loop_triangles()
    triangles = len(visual.data.loop_triangles)
    if own and triangles != part["triangles"]:
        problems.append("%d triangles, the manifest says %d" % (triangles, part["triangles"]))
    materials = [m.name for m in bpy.data.materials]
    if not materials or any(not m.startswith("city_") for m in materials):
        problems.append("materials outside the city_ naming: " + ", ".join(materials))
    if len(bpy.data.images) or len(bpy.data.armatures) or len(bpy.data.actions):
        problems.append("it brings a texture, an armature or an animation")
    return problems, {"triangles": triangles, "size": [round(measured["width"], 3), round(measured["height"], 3), round(measured["depth"], 3)], "materials": materials}


def main():
    opts = citykit.options()
    own_folder = os.path.join(citykit.ASSETS, "kit")
    folder = os.path.abspath(opts.get("kit") or own_folder)
    own = os.path.samefile(folder, own_folder) if os.path.isdir(folder) else False
    listed = citykit.manifest()
    report = {"blender": bpy.app.version_string, "kit": "assets/city/kit" if own else os.path.basename(folder), "checked": 0, "failed": 0, "parts": []}
    for part in listed["parts"]:
        problems, seen = check_part(part, folder, own)
        report["checked"] += 1
        report["failed"] += 1 if problems else 0
        report["parts"].append({"id": part["id"], "ok": not problems, "problems": problems, **seen})
        if problems:
            print("FAIL %s: %s" % (part["id"], "; ".join(problems)))
    unlisted = sorted(set(f[:-4] for f in os.listdir(folder) if f.endswith(".glb")) - {p["id"] for p in listed["parts"]}) if os.path.isdir(folder) else []
    if unlisted:
        report["failed"] += len(unlisted)
        report["unlisted"] = unlisted
        print("FAIL files the manifest does not list: " + ", ".join(unlisted))
    if opts.get("report"):
        citykit.write_report(opts["report"], report)
    print("CITY KIT %s checked=%d failed=%d" % ("OK" if not report["failed"] else "FAILED", report["checked"], report["failed"]))
    sys.exit(1 if report["failed"] else 0)


main()
