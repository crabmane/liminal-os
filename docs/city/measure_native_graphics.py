"""Explicit native-only Atrium frame-draw cadence comparison. No networking or desktop capture."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import secrets
import shutil
import struct
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[2] / "editions" / "godot-3d"
PROBE = Path(__file__).with_suffix(".gd")
ENGINE = "4.8.stable.official.6b1d9928d"
SIZE = (960, 600)
SAMPLES = 240
SOFTWARE = ("llvmpipe", "softpipe", "swiftshader", "lavapipe", "swrast", "software", "gdi generic", "basic render driver", "warp", "osmesa", "dummy")
REFUSALS = {"headless", "isolated-scope", "renderer-unavailable", "software-renderer", "low-power", "window-scope", "scene-unavailable", "route-unavailable", "original-state", "original-interrupted", "high512-unavailable", "high512-interrupted", "unexpected-profile-write"}
RAW_KEYS = set("schema platform display_server method driver adapter vendor api_version width height refresh_hz vsync max_fps captures original high512".split())


class Refused(Exception):
    pass


def require(condition, category="invalid-native-result"):
    if not condition:
        raise Refused(category)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result)
        result[key] = value
    return result


def reject_constant(_):
    raise Refused("invalid-native-result")


def summarize(values):
    """Nearest-rank percentiles and total observed cadence; do not drop outliers."""
    require(type(values) is list and len(values) == SAMPLES)
    require(all(type(v) is int and 0 < v <= 10_000_000 for v in values))
    elapsed = sum(values)
    require(elapsed <= 35_000_000)
    ordered = sorted(values)
    return {"samples": SAMPLES, "elapsed_us": elapsed,
            "observed_draws_per_second": round(SAMPLES * 1_000_000 / elapsed, 3),
            **{f"p{p}_ms": ordered[math.ceil(p * SAMPLES / 100) - 1] / 1000 for p in (50, 95, 99)},
            "min_ms": ordered[0] / 1000, "max_ms": ordered[-1] / 1000}


def hardware_label(value, *, optional=False):
    require((optional and value is None) or (type(value) is str and 0 < len(value) <= 160 and value == value.strip() and all(32 <= ord(c) <= 126 for c in value)))
    return value


def validate_raw(text, renderer, captures):
    require(type(text) is str and len(text) <= 32_768)
    try:
        row = json.loads(text, object_pairs_hook=unique_object, parse_constant=reject_constant)
    except (ValueError, TypeError, RecursionError, OverflowError):
        raise Refused("invalid-native-result") from None
    require(type(row) is dict and set(row) == RAW_KEYS and row["schema"] == "liminal-native-graphics-raw/1")
    require(row["platform"] in ("Linux", "Windows", "macOS"))
    require(renderer in ("gl_compatibility", "forward_plus") and row["method"] == renderer)
    for name in ("display_server", "driver", "adapter", "vendor", "api_version"):
        hardware_label(row[name], optional=name in ("vendor", "api_version"))
    description = f'{row["display_server"]} {row["driver"]} {row["adapter"]} {row["vendor"]}'.lower()
    require("headless" not in description and not any(word in description for word in SOFTWARE), "software-renderer")
    require(type(row["width"]) is int and type(row["height"]) is int and (row["width"], row["height"]) == SIZE)
    refresh = row["refresh_hz"]
    require(refresh is None or (type(refresh) in (int, float) and 0 < refresh <= 2000 and math.isfinite(refresh)))
    require(type(row["vsync"]) is int and row["vsync"] in (0, 1, 2, 3))
    require(type(row["max_fps"]) is int and 0 <= row["max_fps"] <= 1000)
    require(type(row["captures"]) is bool and row["captures"] is captures)
    for name in ("original", "high512"):
        phase = row[name]
        require(type(phase) is dict and set(phase) == {"intervals_us", "last_frame_counters"})
        stats = summarize(phase["intervals_us"])
        counters = phase["last_frame_counters"]
        require(type(counters) is dict and set(counters) <= {"objects", "primitives", "draw_calls"})
        require(all(type(n) is int and 0 < n <= (1 << 53) - 1 for n in counters.values()))
        phase["cadence"] = stats
    row["schema"] = "liminal-native-graphics-proof/1"
    row["measurement"] = "wall-clock intervals between completed RenderingServer.frame_post_draw callbacks, including CPU, scheduling and VSync; not GPU execution time"
    row["scene"] = "Central Atrium, existing directory arrival, original versus actual high detail 512"
    row["warmup_draws_per_phase"] = 60
    row["engine"] = ENGINE
    return row


def make_profile(base, platform):
    env = dict(os.environ)
    # Isolate known platform data locations; scene checks actual reported
    # user:// against this expected directory and nonce before loading.
    for key, name in (("HOME", "home"), ("USERPROFILE", "home"),
                      ("XDG_DATA_HOME", "data"), ("XDG_CONFIG_HOME", "config"),
                      ("XDG_CACHE_HOME", "cache"), ("APPDATA", "appdata"), ("LOCALAPPDATA", "local")):
        target = base / name
        target.mkdir(exist_ok=True)
        env[key] = str(target)
    roots = {"linux": base / "data", "darwin": base / "home" / "Library" / "Application Support", "win32": base / "appdata"}
    require(platform in roots, "unsupported-platform")
    profile = roots[platform] / "liminal-os-3d-preview"
    profile.mkdir(parents=True)
    nonce = secrets.token_hex(16)
    (profile / "native-graphics-proof.marker").write_text(nonce, encoding="ascii")
    env.update(LIMINAL_GRAPHICS_QA_PROFILE=profile.as_posix(), LIMINAL_GRAPHICS_QA_NONCE=nonce)
    return profile, env


def source_identity():
    # Local checkout metadata only; no paths or git status content emitted.
    try:
        head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=PROJECT, capture_output=True, text=True, check=True, timeout=5).stdout.strip()
        dirty = subprocess.run(["git", "--no-optional-locks", "status", "--porcelain", "--untracked-files=no"], cwd=PROJECT, capture_output=True, text=True, check=True, timeout=5).stdout
        if re.fullmatch(r"[0-9a-f]{40}", head):
            return {"git_head": head, "tracked_changes": bool(dirty)}
    except (OSError, subprocess.SubprocessError, UnicodeError):
        pass
    return {"git_head": None, "tracked_changes": None}


def checked_png(path):
    require(path.is_file() and not path.is_symlink() and 33 <= path.stat().st_size <= 8_000_000, "viewport-image-invalid")
    with path.open("rb") as stream:
        data = stream.read(8_000_001)
    require(33 <= len(data) <= 8_000_000 and data[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" and struct.unpack(">II", data[16:24]) == SIZE and data[-12:] == b"\x00\x00\x00\x00IEND\xaeB`\x82", "viewport-image-invalid")
    return data


def run(editor, renderer, captures=False, *, headless_refusal_test=False):
    editor = shutil.which(str(editor))
    require(editor is not None, "godot-not-found")
    try:
        version = subprocess.run([editor, "--version"], capture_output=True, text=True, timeout=10, check=True).stdout.strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        raise Refused("godot-version-unavailable") from None
    require(version == ENGINE, "godot-version-mismatch")
    require(os.environ.get("LIBGL_ALWAYS_SOFTWARE", "").lower() not in ("1", "true", "yes"), "software-renderer")
    with tempfile.TemporaryDirectory(prefix="liminal-native-graphics-") as temp:
        profile, env = make_profile(Path(temp).resolve(), sys.platform)
        env["LIMINAL_GRAPHICS_QA_RENDERER"] = renderer
        args = [editor, "--path", str(PROJECT), "--script", str(PROBE), "--windowed", "--resolution", "960x600", "--rendering-method", renderer, "--audio-driver", "Dummy"]
        if headless_refusal_test:
            args.append("--headless")
        args.extend(["--", "native-graphics-proof"] + (["capture-viewport"] if captures else []))
        try:
            # Keep raw native logs off the public report and bound in-memory reads.
            stdout_path, stderr_path = Path(temp) / "stdout", Path(temp) / "stderr"
            with stdout_path.open("xb") as stdout, stderr_path.open("xb") as stderr:
                result = subprocess.run(args, env=env, stdout=stdout, stderr=stderr, timeout=90)
            require(stdout_path.stat().st_size <= 262_144 and stderr_path.stat().st_size <= 262_144, "native-output-too-large")
            stdout = stdout_path.read_bytes().decode("utf-8", errors="strict")
            stderr = stderr_path.read_bytes().decode("utf-8", errors="strict")
        except subprocess.TimeoutExpired:
            raise Refused("native-timeout") from None
        except (OSError, UnicodeError):
            raise Refused("native-launch-unavailable") from None
        lines = stdout.splitlines()
        refusals = [line.removeprefix("NATIVE_GRAPHICS_REFUSED ") for line in lines if line.startswith("NATIVE_GRAPHICS_REFUSED ")]
        rows = [line.removeprefix("NATIVE_GRAPHICS_RAW ") for line in lines if line.startswith("NATIVE_GRAPHICS_RAW ")]
        require("ERROR:" not in stderr and "ERROR:" not in stdout, "native-engine-error")
        if result.returncode or refusals:
            require(not rows and len(refusals) == 1 and refusals[0] in REFUSALS, "native-run-refused")
            raise Refused(refusals[0])
        require(result.returncode == 0 and len(rows) == 1 and not refusals)
        row = validate_raw(rows[0], renderer, captures)
        require(row["platform"] == {"linux": "Linux", "win32": "Windows", "darwin": "macOS"}[sys.platform], "platform-mismatch")
        images = {name: checked_png(profile / name) for name in ("original.png", "high512.png")} if captures else {}
        if not captures:
            require(not (profile / "original.png").exists() and not (profile / "high512.png").exists(), "unexpected-capture")
        row["source"] = source_identity()
        return row, images


def output_report(directory, row, images):
    # New explicitly chosen output directory only. Report written last; no
    # overwriting existing paths, no upload and no partial success report.
    require(not directory.exists() and not directory.is_symlink() and directory.parent.is_dir(), "output-must-be-new-directory")
    directory.mkdir()
    for name, data in images.items():
        with (directory / name).open("xb") as stream:
            stream.write(data)
    with (directory / "report.json").open("x", encoding="utf-8") as stream:
        json.dump(row, stream, indent=2, sort_keys=True, allow_nan=False)
        stream.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("godot", help="Godot 4.8 stable editor executable")
    parser.add_argument("--renderer", choices=("gl_compatibility", "forward_plus"), default="gl_compatibility")
    parser.add_argument("--output-dir", type=Path, help="new directory for report and optional viewport-only images")
    parser.add_argument("--screenshots", action="store_true", help="explicitly save app-only viewport PNG after each timed phase; requires --output-dir")
    args = parser.parse_args()
    try:
        require(not args.screenshots or args.output_dir is not None, "screenshots-require-output-directory")
        if args.output_dir is not None:
            require(not args.output_dir.exists() and not args.output_dir.is_symlink() and args.output_dir.parent.is_dir(), "output-must-be-new-directory")
        print("Keep the native Atrium window visible, focused and unchanged until it closes. No user data or desktop capture.", file=sys.stderr, flush=True)
        row, images = run(args.godot, args.renderer, args.screenshots)
        if args.output_dir is not None:
            output_report(args.output_dir, row, images)
        print(json.dumps(row, sort_keys=True, allow_nan=False))
    except Refused as error:
        print(f"No native graphics evidence: {error}", file=sys.stderr)
        return 2
    except (OSError, ValueError):
        print("No completed native graphics report: local IO failed. An incomplete new output directory may remain.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
