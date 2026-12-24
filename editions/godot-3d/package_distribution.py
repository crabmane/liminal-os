"""Build reproducible 3D preview archives using pinned Godot export templates.
This Linux build driver never publishes or installs the archives.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import plistlib
import struct
import shutil
import stat
import subprocess
import sys
import tempfile
from zipfile import ZipFile

PROJECT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT.parent / "godot" / "tests"))
from pack_godot_preview import package as package_flat
from pack_godot_macos import package as package_mac

TEMPLATE_SHA = "1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307"
PLATFORMS = {
    "linux-x64": ("Linux x64 Preview", "Archive01.x86_64", "linux_release.x86_64"),
    "windows-x64": ("Windows x64 Preview", "Archive01.exe", "windows_release_x86_64.exe"),
    "macos-universal": ("macOS Universal Preview", "Archive01.zip", "macos.zip"),
}

def version():
    text = (PROJECT / "project.godot").read_text()
    value = re.findall(r'^config/version="([0-9]+\.[0-9]+\.[0-9]+)"$', text, re.M)
    presets = (PROJECT / "export_presets.cfg").read_text()
    if len(value) != 1 or not all(f'application/{key}="{value[0]}"' in presets for key in ("version", "short_version")):
        raise ValueError("Project and macOS preset versions must agree")
    return value[0]

def name(target, v):
    if target not in PLATFORMS or not re.fullmatch(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)", v):
        raise ValueError("Unsupported platform or version")
    return f"LIMINAL-OS-Godot-3D-{v}-{target}.zip"

def normalize(target, source, destination):
    if target not in PLATFORMS:
        raise ValueError("Unsupported platform")
    launcher = PLATFORMS[target][1]
    if target == "macos-universal":
        return package_mac(source / launcher, destination)[0]
    return package_flat(source, launcher, destination)

def verify_preview(archive_path, target, v):
    """Check actual archive CRC, expected launcher metadata and architecture.
    This does not launch or authenticate the archive."""
    with ZipFile(archive_path) as archive:
        infos = archive.infolist()
        if not infos or len(infos) > 100 or len({i.filename for i in infos}) != len(infos):
            raise ValueError("Missing or duplicate preview files")
        for info in infos:
            parts = info.filename.split("/")
            if (not info.filename.isprintable() or "\\" in info.filename or ":" in info.filename
                    or any(p in ("", ".", "..") for p in parts)
                    or not stat.S_ISREG(info.external_attr >> 16)):
                raise ValueError("Unexpected preview archive member")
        if archive.testzip() is not None:
            raise ValueError("Preview archive CRC mismatch")
        if target == "macos-universal":
            roots = {i.filename.split("/")[0] for i in infos}
            if len(roots) != 1 or not next(iter(roots)).endswith(".app"):
                raise ValueError("Expected one universal macOS app")
            root = next(iter(roots))
            facts = plistlib.loads(archive.read(root + "/Contents/Info.plist"))
            if facts.get("CFBundleVersion") != v or facts.get("CFBundleShortVersionString") != v:
                raise ValueError("Wrong macOS app version")
            launcher = facts.get("CFBundleExecutable")
            if not isinstance(launcher, str) or "/" in launcher or "\\" in launcher:
                raise ValueError("Invalid macOS launcher")
            launcher = root + "/Contents/MacOS/" + launcher
        else:
            launcher = PLATFORMS[target][1]
            if launcher not in archive.namelist() or any("/" in i.filename for i in infos):
                raise ValueError("Expected flat preview with its own launcher")
        if not archive.getinfo(launcher).external_attr >> 16 & 0o111:
            raise ValueError("Missing executable mode")
        with archive.open(launcher) as stream:
            header = stream.read(4096)
        try:
            if target == "linux-x64":
                valid = header[:6] == b"\x7fELF\x02\x01" and struct.unpack_from("<H",header,18)[0] == 0x3e
            elif target == "windows-x64":
                offset = struct.unpack_from("<I",header,60)[0]
                valid = header[:2] == b"MZ" and header[offset:offset+4] == b"PE\0\0" and struct.unpack_from("<H",header,offset+4)[0] == 0x8664
            else:
                valid = (header[:4] == b"\xca\xfe\xba\xbe" and struct.unpack_from(">I",header,4)[0] == 2
                         and {struct.unpack_from(">I",header,8+i*20)[0] for i in range(2)} == {0x100000c,0x1000007})
        except struct.error:
            valid = False
        if not valid:
            raise ValueError("Preview launcher architecture mismatch")


def run(args, env, timeout=180):
    result = subprocess.run(args, env=env, capture_output=True, text=True, timeout=timeout)
    if result.returncode or re.search(r"(?m)^(SCRIPT )?ERROR:", result.stdout + result.stderr):
        raise ValueError(f"Godot command failed: {result.stdout[-3000:]}\n{result.stderr[-3000:]}")
    return result.stdout

def copy_project(destination):
    destination.mkdir()
    # Source project is flat. Do not carry machine imports, build tools, smoke
    # scripts, or any non-regular inputs into the exported project.
    for item in PROJECT.iterdir():
        if item.name.startswith("smoke") or item.suffix not in {".gd", ".tscn", ".godot", ".cfg", ".uid"}:
            continue
        if not stat.S_ISREG(item.lstat().st_mode):
            raise ValueError("Project input must be regular: " + item.name)
        shutil.copyfile(item, destination / item.name)

def build(editor, template, target, output):
    if sys.platform != "linux":
        raise ValueError("Run the build driver on Linux; validate archives natively separately")
    v = version()
    if output.exists() or output.is_symlink() or not output.parent.is_dir():
        raise ValueError("Output must be a new directory inside an existing directory")
    if not stat.S_ISREG(template.lstat().st_mode):
        raise ValueError("Expected a regular official template archive")
    with template.open("rb") as stream:
        if hashlib.file_digest(stream, "sha512").hexdigest() != TEMPLATE_SHA:
            raise ValueError("Official Godot 4.8 stable template SHA-512 mismatch")
        stream.seek(0)
        with tempfile.TemporaryDirectory(prefix=".godot3d-build-", dir=output.parent) as tmp:
            root = Path(tmp)
            env = dict(os.environ, HOME=str(root/"home"), XDG_DATA_HOME=str(root/"data"),
                       XDG_CONFIG_HOME=str(root/"config"), XDG_CACHE_HOME=str(root/"cache"))
            for key in ("HOME", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"):
                Path(env[key]).mkdir()
            templates = root/"data"/"godot"/"export_templates"/"4.8.stable"
            templates.mkdir(parents=True)
            expected = PLATFORMS[target][2]
            with ZipFile(stream) as archive:
                with archive.open("templates/"+expected) as src, (templates/expected).open("xb") as dst:
                    shutil.copyfileobj(src, dst)
            if run([str(editor), "--version"], env).strip() != "4.8.stable.official.6b1d9928d":
                raise ValueError("Use the official Godot 4.8 stable editor")
            produced = []
            for ix in (1,2):
                project, exported = root/f"project{ix}", root/f"out{ix}"
                copy_project(project)
                exported.mkdir()
                run([str(editor), "--headless", "--path", str(project), "--editor", "--import"], env)
                run([str(editor), "--headless", "--path", str(project), "--export-release", PLATFORMS[target][0],
                     str(exported/PLATFORMS[target][1])], env)
                archive = root/f"repeat{ix}.zip"
                produced.append((archive, normalize(target, exported, archive)))
                verify_preview(archive, target, v)
            if produced[0][1] != produced[1][1]:
                raise ValueError(f"Independent source imports and exports produced different archives; no distribution written: {produced[0][1]} vs {produced[1][1]}")
            output.mkdir()
            archive = output/name(target,v)
            with archive.open("xb") as dst, produced[0][0].open("rb") as src:
                shutil.copyfileobj(src,dst)
            result = {"version":v, "platform":target, "name":archive.name, "bytes":archive.stat().st_size,
                      "sha256":produced[0][1], "repeatSha256":produced[1][1], "nativeValidated":False}
            (output/"SHA256SUMS.txt").write_text(result["sha256"]+"  "+archive.name+"\n")
            return result

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--editor", required=True, type=Path)
    p.add_argument("--templates", required=True, type=Path)
    p.add_argument("--platform", required=True, choices=PLATFORMS)
    p.add_argument("--output", required=True, type=Path)
    args = p.parse_args()
    try:
        print(json.dumps(build(args.editor.resolve(strict=True),args.templates.absolute(),args.platform,args.output.absolute()), indent=2))
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        print(f"3D package failed: {exc}",file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
