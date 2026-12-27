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
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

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

# These upstream notice bytes are pinned to the same commit as the editor.
# They are outside the macOS .app so the normalized app seal is not changed.
NOTICE_PINS = {
    "GODOT-LICENSE.txt": "b0435e3b3e4e55238f05f4b306f30524a1b2e20147810d436eaa554fa6855c80",
    "GODOT-COPYRIGHT.txt": "6acd88cfabbcdca0e435cb90b2f90145e06bdd84231b63a420a9ee3585f1a07a",
}

def notices():
    paths = {"LIMINAL-LICENSE.txt": PROJECT.parents[1] / "LICENSE"}
    paths.update({name: PROJECT / "notices" / name for name in NOTICE_PINS})
    result = {}
    for filename, path in sorted(paths.items()):
        if not stat.S_ISREG(path.lstat().st_mode):
            raise ValueError("Notice source must be a regular file")
        data = path.read_bytes()
        if not data or (filename in NOTICE_PINS and hashlib.sha256(data).hexdigest() != NOTICE_PINS[filename]):
            raise ValueError("Missing or altered license notice: " + filename)
        result[filename] = data
    return result

def normalize(target, source, destination):
    if target not in PLATFORMS:
        raise ValueError("Unsupported platform")
    launcher = PLATFORMS[target][1]
    expected = notices()
    with tempfile.TemporaryDirectory(prefix=".godot3d-notices-", dir=destination.parent) as temp:
        base = Path(temp) / "base.zip"
        if target == "macos-universal":
            package_mac(source / launcher, base)
        else:
            package_flat(source, launcher, base)
        # Append deterministic root-level notices; never alter or re-compress
        # an existing app member (including the normalized ad hoc seal).
        with ZipFile(base, "a") as archive:
            if set(expected) & set(archive.namelist()):
                raise ValueError("Export has a conflicting notice filename")
            for filename, data in expected.items():
                info = ZipInfo(filename, (1980, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.external_attr = (stat.S_IFREG | 0o644) << 16
                info.compress_type = ZIP_DEFLATED
                archive.writestr(info, data)
        with base.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        os.replace(base, destination)
        return digest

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
        expected = notices()
        for filename, data in expected.items():
            if filename not in archive.namelist():
                raise ValueError("Missing packaged notice: " + filename)
            info = archive.getinfo(filename)
            if (info.file_size != len(data) or stat.S_IMODE(info.external_attr >> 16) != 0o644
                    or archive.read(info) != data):
                raise ValueError("Missing or altered packaged notice: " + filename)
        content = [i for i in infos if i.filename not in expected]
        if target == "macos-universal":
            roots = {i.filename.split("/")[0] for i in content}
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
            if launcher not in archive.namelist() or any("/" in i.filename for i in content):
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

# Fixed original asset pack, not a recursive or user-selected import path.
# The .raw suffix prevents Godot's nondeterministic imported scene IDs; the
# runtime decodes the exact original GLB bytes using GLTFDocument only.
CITY_ASSET_PINS = {
    "CITY_HotelFacade.glb.raw": "3d2a897337c6cdc10f2f7caf76912c1f1e021ba2c7ba2bd3fb319d02a00b0b94",
    "CITY_OfficeTower.glb.raw": "ede06513c6fdf4da912f58bfc0b511379c719f8e7d6d474cb1a5fa4c05becc62",
    "CITY_StreetModule.glb.raw": "c28d10bf4439084e4ae1fca7ca9d5427ca608a5e8680d8c47e1a35ee04b11ff2",
    "CITY_SubwayEntrance.glb.raw": "f0ce44bb40cc5d8aa54a2b09be0f6819105f47f9641f4d509d1fed107704e09a",
    "manifest.json": "071fa5d660e403779d1584a29b6de8a26fe46d037fbb02d5c92d43504bab97e8",
}
CITY_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "city" / "generated"

BROADCAST_ASSET_PINS = {
    "BROADCAST_CRT.glb.raw": "0ded405a51a3d7f847d29583511fe6fd722a9d4601dc8be7e3fd4d9af8aa239c",
    "manifest.json": "4da62189db182c6a60fcc9b3ce75a9351caa55bafbd329485bb7e9515e774d38",
}
BROADCAST_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "broadcast" / "generated"

CURTAIN_ASSET_PINS = {
    "CURTAIN_DRAPE.glb.raw": "80c332eb43016960f93ab4436ca40c33b640fb5f23b359b2433ec7319e887d37",
    "manifest.json": "5f96d1dc5e9e34af985494ddd466a9e9aedf3ab8dc8bf4c16275d81dfb7d15ed",
}
CURTAIN_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "curtain" / "generated"

SEATING_ASSET_PINS = {
    "CURTAIN_BANQUETTE.glb.raw": "82cf2febf13a7c72482d92e106eb9c5bb1f00a7bb472bf75a5959a3762415dcf",
    "manifest.json": "b5feba58aa047360f2d9778b376ab8bc09ae64eaf9808071493cbae49dafcaec",
}
SEATING_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "seating" / "generated"
FASCIA_ASSET_PINS = {
    "RETAIL_FASCIA.glb.raw": "01f20671bc8eadc87ca7e17d55a24457ac5287baba56ce5e360adc6a3d66f225",
    "manifest.json": "2041fd9b17f23851bef13517c106631be8d036f8fd0d0ad1c87ec20cc8cf6a2a",
}
FASCIA_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "retail_fascia" / "generated"

CALCULATOR_ASSET_PINS = {
    "ATRIUM_CALCULATOR.glb.raw": "e1aa384cd77d6a89e0dbd762c58f9c80bff04c49f547b4db697981a14527b870",
    "manifest.json": "0476451644ef39963569055ffdfdc36a1c073831e656b5cf288fd2f8eae2a1f2",
}
CALCULATOR_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "calculator" / "generated"

CATALOGUE_ASSET_PINS = {
    "MEMORY_CATALOGUE.glb.raw": "eb344594a98e89ea879d053fe9da209b2e4c2d7e40ab51ec8396592deaf9bbce",
    "manifest.json": "cca282a14069bd4867f95321f04ebbd37872a36ea7fd86870f9eeb7726981912",
}
CATALOGUE_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "archive_catalogue" / "generated"

def copy_catalogue_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, CATALOGUE_ASSET_PINS, "Catalogue")

LOUNGE_RADIO_ASSET_PINS = {
    "LOUNGE_RADIO.glb.raw": "27864e624ba0007fb900a500c17029bda104a73b69e994cad9ec8ea17e0cd0af",
    "manifest.json": "fd34343cd54a44514d50bfc257a07d0e79eefbf97e447788f691bb121757f1cf",
}
LOUNGE_RADIO_ASSET_ORIGINALS = PROJECT.parents[1] / "assets" / "radio" / "generated"

def copy_lounge_radio_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, LOUNGE_RADIO_ASSET_PINS, "Lounge radio")

def copy_calculator_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, CALCULATOR_ASSET_PINS, "Calculator")

def copy_city_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, CITY_ASSET_PINS, "City")

def copy_broadcast_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, BROADCAST_ASSET_PINS, "Broadcast")

def copy_curtain_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, CURTAIN_ASSET_PINS, "Curtain")

def copy_seating_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, SEATING_ASSET_PINS, "Seating")

def copy_fascia_assets(source, originals, destination):
    copy_fixed_assets(source, originals, destination, FASCIA_ASSET_PINS, "Fascia")

SURFACE_MAP_PINS = {
    "atrium_terrazzo_512_albedo.png.raw": "e337cc38519f798a26780797b6c6aa6e8bace5076194e3dfc588851bd89b6f80",
    "atrium_terrazzo_512_roughness.png.raw": "7aee2d4473a721e39d5a1a7ab4e1d694bbb179d627d48b5e920ac99430633b8a",
    "atrium_terrazzo_512_normal.png.raw": "071dd3958d18c11a924edb7cba166cd73f7cfac13f69af28d07345d1349b9ae7",
    "manifest.json": "b57c3b43f3b0f0c1fe7fcf6340a544aeab8b2c19da21878803cbe7b9f5bf6226",
}
SURFACE_MAP_LENGTHS = {
    "atrium_terrazzo_512_albedo.png.raw": 344890,
    "atrium_terrazzo_512_roughness.png.raw": 172473,
    "atrium_terrazzo_512_normal.png.raw": 313178,
    "manifest.json": 695,
}

def copy_surface_maps(source, destination):
    # Canonical generated raw bytes live only here, with the reproducible
    # offline generator in assets/surface_maps. No duplicate image copies.
    copy_fixed_assets(source, None, destination, SURFACE_MAP_PINS, "Surface maps", SURFACE_MAP_LENGTHS)

def copy_fixed_assets(source, originals, destination, pins, label, lengths=None):
    if originals is None and (pins != SURFACE_MAP_PINS or lengths != SURFACE_MAP_LENGTHS or label != "Surface maps"):
        raise ValueError("Raw-only asset mode is reserved for the fixed generated surface maps")
    for directory in (source, originals) if originals is not None else (source,):
        if not stat.S_ISDIR(directory.lstat().st_mode):
            raise ValueError(label+" asset directory must be ordinary")
    if {item.name for item in source.iterdir()} != set(pins):
        raise ValueError("Unexpected, missing or unreviewed "+label.lower()+" asset input")
    validated = {}
    for filename, expected in pins.items():
        file = source / filename
        if (not stat.S_ISREG(file.lstat().st_mode) or file.stat().st_size > 1_000_000
                or (lengths is not None and file.stat().st_size != lengths[filename])):
            raise ValueError(label+" asset input must be bounded regular: " + filename)
        if lengths is None:
            data = file.read_bytes()
        else:
            # Linux pack driver: no-follow/nonblock exact bounded raw
            # source read; this does not weaken prior Blender checks.
            fd = os.open(file, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
            with os.fdopen(fd, "rb") as stream:
                info = os.fstat(stream.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_size != lengths[filename]:
                    raise ValueError(label+" asset input must be bounded regular: " + filename)
                data = stream.read(lengths[filename] + 1)
            if len(data) != lengths[filename]:
                raise ValueError(label+" asset size mismatch: " + filename)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(label+" asset input digest mismatch: " + filename)
        if originals is not None:
            original = originals / filename.removesuffix(".raw")
            if (not stat.S_ISREG(original.lstat().st_mode)
                    or original.stat().st_size != len(data) or original.read_bytes() != data):
                raise ValueError(label+" asset differs from original Blender output: " + filename)
        validated[filename] = data
    destination.mkdir()
    for filename, data in validated.items():
        (destination / filename).write_bytes(data)

RADIO_NAME = "skylight-at-887.wav.raw"
RADIO_SIZE = 729976
RADIO_SHA256 = "e5cdc707367660a6b60f025322008d73dec1b1ae07551e0e79907eed72a68217"


def copy_radio_asset(source, reference, destination):
    """Copy only the fixed 3D radio bytes that match the reviewed 2D recording."""
    def read(edition, exact_data):
        data_dir = edition / "data"
        folder = data_dir / "radio"
        try:
            for directory in (edition, data_dir, folder):
                if not stat.S_ISDIR(directory.lstat().st_mode):
                    raise ValueError("Radio input directory must be ordinary")
            if exact_data and {item.name for item in data_dir.iterdir()} != {"radio"}:
                raise ValueError("Unexpected 3D data input")
            if {item.name for item in folder.iterdir()} != {RADIO_NAME}:
                raise ValueError("Unexpected, missing or unreviewed radio input")
            file = folder / RADIO_NAME
            if not stat.S_ISREG(file.lstat().st_mode):
                raise ValueError("Radio input must be bounded regular")
            # Linux release builder: reject a replaced symlink or special file.
            fd = os.open(file, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
            with os.fdopen(fd, "rb") as stream:
                info = os.fstat(stream.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_size != RADIO_SIZE:
                    raise ValueError("Radio input must be bounded regular")
                content = stream.read(RADIO_SIZE + 1)
            if len(content) != RADIO_SIZE or hashlib.sha256(content).hexdigest() != RADIO_SHA256:
                raise ValueError("Radio input digest mismatch")
            return content
        except OSError as error:
            raise ValueError("Missing or unreadable radio input") from error

    content = read(source, True)
    if read(reference, False) != content:
        raise ValueError("Radio input differs from reviewed 2D recording")
    folder = destination / "data" / "radio"
    folder.mkdir(parents=True)
    with (folder / RADIO_NAME).open("xb") as stream:
        stream.write(content)


def copy_sealed_export(destination):
    # The same small reviewed editor-only export plugin used by the 2D
    # edition. Copy only its exact three source files, never imported UID
    # files, cache, sibling addons or unrelated executable resources.
    source = PROJECT / "addons" / "sealed_export"
    reference = PROJECT.parent / "godot" / "addons" / "sealed_export"
    for folder in (source.parent, source, reference.parent, reference):
        if not stat.S_ISDIR(folder.lstat().st_mode):
            raise ValueError("Sealed export input must be a regular directory")
    validated = {}
    for filename in ("plugin.cfg", "plugin.gd", "seal.gd"):
        actual, original = source / filename, reference / filename
        if not stat.S_ISREG(actual.lstat().st_mode) or not stat.S_ISREG(original.lstat().st_mode):
            raise ValueError("Sealed export input must be a regular file")
        data = actual.read_bytes()
        if not data or data != original.read_bytes():
            raise ValueError("3D sealed export must match the reviewed 2D source: " + filename)
        validated[filename] = data
    folder = destination / "addons" / "sealed_export"
    folder.mkdir(parents=True)
    for filename, data in validated.items():
        (folder / filename).write_bytes(data)


def copy_project(destination):
    destination.mkdir()
    # Source scripts are flat; the separate fixed city kit is handled below.
    # Do not carry machine imports, build tools, smoke
    # scripts, or any non-regular inputs into the exported project.
    for item in PROJECT.iterdir():
        if item.name.startswith("smoke") or (item.name != "city-layout.json" and item.suffix not in {".gd", ".tscn", ".godot", ".cfg", ".uid"}):
            continue
        if not stat.S_ISREG(item.lstat().st_mode):
            raise ValueError("Project input must be regular: " + item.name)
        shutil.copyfile(item, destination / item.name)
    copy_sealed_export(destination)
    copy_city_assets(PROJECT / "city_assets", CITY_ASSET_ORIGINALS, destination / "city_assets")
    copy_broadcast_assets(PROJECT / "broadcast_assets", BROADCAST_ASSET_ORIGINALS, destination / "broadcast_assets")
    copy_curtain_assets(PROJECT / "curtain_assets", CURTAIN_ASSET_ORIGINALS, destination / "curtain_assets")
    copy_seating_assets(PROJECT / "seating_assets", SEATING_ASSET_ORIGINALS, destination / "seating_assets")
    copy_fascia_assets(PROJECT / "retail_fascia_assets", FASCIA_ASSET_ORIGINALS, destination / "retail_fascia_assets")
    copy_calculator_assets(PROJECT / "calculator_assets", CALCULATOR_ASSET_ORIGINALS, destination / "calculator_assets")
    copy_catalogue_assets(PROJECT / "archive_catalogue_assets", CATALOGUE_ASSET_ORIGINALS, destination / "archive_catalogue_assets")
    copy_radio_asset(PROJECT, PROJECT.parent / "godot", destination)
    copy_lounge_radio_assets(PROJECT / "radio_assets", LOUNGE_RADIO_ASSET_ORIGINALS, destination / "radio_assets")
    copy_surface_maps(PROJECT / "surface_maps", destination / "surface_maps")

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
                # Validate actual runtime GLB decoding in each clean source copy.
                # Test script stays outside the shipping project.
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_city_assets.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_broadcast_assets.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_curtain_assets.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_seating_assets.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_retail_fascia.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_calculator_asset.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_archive_catalogue_asset.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_dream_radio.gd")], env)
                run([str(editor), "--headless", "--path", str(project), "--script",
                     str(PROJECT/"smoke_lounge_radio.gd")], env)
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
