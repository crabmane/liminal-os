"""Shared helpers for the Infinite City kit's Blender scripts.

The kit itself is data: src/core/city/kit.mjs, written out as editions/godot-3d/city_data.json
(tables) and assets/city/manifest.json (the exported files). These scripts only read those two
files, so Blender builds and checks exactly what the app draws. They run inside Blender
(blender --background --python <script> -- <options>) or with the bpy Python module
(python <script> <options>).
"""
import hashlib
import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TABLES = os.path.join(ROOT, "editions", "godot-3d", "city_data.json")
ASSETS = os.path.join(ROOT, "assets", "city")
COLLISION_SUFFIX = "-colonly"


def options():
    """Options after "--" under Blender, or every argument under plain Python, as a dict."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    out, key = {}, None
    for word in argv:
        if word.startswith("--"):
            key = word[2:]
            out[key] = True
        elif key:
            out[key] = word
            key = None
    return out


def tables():
    with open(TABLES, encoding="utf-8") as handle:
        return json.load(handle)


def manifest():
    with open(os.path.join(ASSETS, "manifest.json"), encoding="utf-8") as handle:
        return json.load(handle)


def sha256(path):
    with open(path, "rb") as handle:
        return hashlib.sha256(handle.read()).hexdigest()


def to_blender(x, y, z):
    """The kit is +Y up with its front on +Z; Blender is +Z up with the front on -Y."""
    return (x, -z, y)


def linear(hex_color):
    """#rrggbb as linear RGB, which is what Blender materials hold."""
    out = []
    for i in (1, 3, 5):
        c = int(hex_color[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def write_report(path, report):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=1)
        handle.write("\n")
