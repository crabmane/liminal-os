"""Check that a disposable 3D package ignores adjacent engine override files.

Uses the existing 2D benign synthetic marker/extension fixtures. Never writes
beside the supplied launcher: the copy, external fixtures and user data live
only in a newly created temporary directory. No external library is supplied.
"""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
sys.path.insert(0, str(PROJECT.parent / "godot" / "tests"))
from packaged_start_smoke import ignores_planted


def copy_package(source, destination):
    if not source.is_file() or source.is_symlink():
        raise ValueError("Use a regular 3D test launcher.")
    app = source.parent.parent.parent
    if source.parent.name == "MacOS" and source.parent.parent.name == "Contents" and app.suffix == ".app":
        target_app = destination / app.name
        # The expected official 3D test app has no symlinks. Refuse a
        # linked resource/launcher subtree rather than plant into a link.
        if app.is_symlink() or any(item.is_symlink() for item in app.rglob("*")):
            raise ValueError("The 3D test app must not contain links.")
        shutil.copytree(app, target_app)
        return target_app / source.relative_to(app)
    target = destination / source.name
    shutil.copy2(source, target)
    sidecar = source.with_suffix(".pck")
    if sidecar.is_file() and not sidecar.is_symlink():
        shutil.copy2(sidecar, destination / sidecar.name)
    return target


def check(launcher, resource_pack=None):
    launcher = Path(launcher).absolute()
    with tempfile.TemporaryDirectory(prefix="liminal-3d-boundary-", ignore_cleanup_errors=True) as folder:
        temp = Path(folder)
        home, output = temp / "home", temp / "package"
        home.mkdir()
        output.mkdir()
        binary = copy_package(launcher, output)
        marks = temp / "markers"
        env = dict(os.environ, HOME=str(home), XDG_DATA_HOME=str(home), XDG_CONFIG_HOME=str(home),
                   XDG_CACHE_HOME=str(home), APPDATA=str(home), LOCALAPPDATA=str(home), CFFIXED_USER_HOME=str(home),
                   LIMINAL_PLANTED=str(marks))
        args = [str(binary), "--headless"]
        if resource_pack is not None:
            source = Path(resource_pack).absolute()
            if not source.is_file() or source.is_symlink():
                raise ValueError("Use a regular exported PCK.")
            # The CLI's explicit resource pack always wins; never reuse a
            # coincidentally named adjacent sidecar from the launcher copy.
            pack = output / "explicit-reviewed-resource.pck"
            if pack.exists():
                raise ValueError("Unexpected colliding test resource pack.")
            shutil.copy2(source, pack)
            args += ["--main-pack", str(pack)]
        args += ["--quit-after", "12"]

        outputs = []

        def finish(_args=(), errors=False):
            proc = subprocess.run(args, cwd=binary.parent, env=env, capture_output=True, timeout=70)
            said = (proc.stdout + proc.stderr).decode("utf-8", errors="replace")
            # Windows GUI-subsystem exports may report startup in their own
            # log rather than on a captured console. A fresh profile holds it.
            logs = "".join(path.read_text(encoding="utf-8", errors="replace") for path in home.rglob("*.log"))
            outputs.append(said + logs)
            assert proc.returncode == 0, said
            assert "Godot Engine" in said + logs, "No engine launch evidence."
            if not errors:
                assert "ERROR:" not in said + logs, said + logs
            return said

        finish()
        found = ignores_planted(finish, home, binary, marks)
        assert len(found) == 5, found
        assert not any("ERROR:" in output for output in outputs), "\n".join(outputs)
        assert not list(home.rglob("archive-preview-v1.txt")), "Startup wrote a notebook."
        print("3D_PACKAGE_BOUNDARY_OK: clean/adjacent fixture startup; ignored", ", ".join(found))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("launcher", type=Path)
    parser.add_argument("--resource-pack", type=Path, help="Local editor-runtime PCK rehearsal, not a native template launch.")
    args = parser.parse_args()
    check(args.launcher, args.resource_pack)
