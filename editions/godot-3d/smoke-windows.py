"""Build and start the standalone preview using official pinned Windows inputs."""
import hashlib
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
from urllib.request import urlretrieve
import zipfile

RELEASE = "4.8-stable"
URL = f"https://github.com/godotengine/godot-builds/releases/download/{RELEASE}/"
EDITOR = f"Godot_v{RELEASE}_win64.exe"
TEMPLATE = "windows_release_x86_64.exe"

def install(asset, digest, member, destination):
    download = destination.parent / asset
    urlretrieve(URL + asset, download)
    with download.open("rb") as data:
        assert hashlib.file_digest(data, "sha512").hexdigest() == digest, asset
    with zipfile.ZipFile(download) as pack, pack.open(member) as source, destination.open("wb") as out:
        shutil.copyfileobj(source, out)
    download.unlink()

def run(command, env, cwd):
    result = subprocess.run(command, env=env, cwd=cwd, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, timeout=70, check=False)
    print(result.stdout.decode("utf-8", errors="replace"), end="")
    assert result.returncode == 0 and b"ERROR:" not in result.stdout, command

def main():
    assert os.name == "nt", "Run on native Windows."
    project = Path(__file__).resolve().parent
    # Every program started here has ended by then, but Windows may hold a new .exe a moment longer, and
    # that once failed a run in which every check had passed.
    with tempfile.TemporaryDirectory(prefix="liminal-3d-", ignore_cleanup_errors=True) as folder:
        temp = Path(folder)
        appdata = temp / "appdata"
        templates = appdata / "Godot" / "export_templates" / "4.8.stable"
        templates.mkdir(parents=True)
        socket.setdefaulttimeout(120)
        editor = temp / (EDITOR + ".zip")
        urlretrieve(URL + editor.name, editor)
        with editor.open("rb") as data:
            assert hashlib.file_digest(data, "sha512").hexdigest() == (
                "77434f7784af1cdec189904028a8ba1fe491c101d95eed480f9fe09d960eb33c06b"
                "d1115b03f5ad70a644315973b869296eb1cc9b8be45940b0acce4a0dd9b7a"
            )
        with zipfile.ZipFile(editor) as archive:
            for binary in (EDITOR, EDITOR.replace(".exe", "_console.exe")):
                archive.extract(binary, temp)
        editor.unlink()
        install(f"Godot_v{RELEASE}_export_templates.tpz",
                "1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307",
                "templates/" + TEMPLATE, templates / TEMPLATE)
        env = dict(os.environ, APPDATA=str(appdata), LOCALAPPDATA=str(temp / "local"))
        engine = str(temp / EDITOR.replace(".exe", "_console.exe"))
        output = temp / "Archive01.exe"
        run([engine, "--headless", "--path", str(project), "--editor", "--import"], env, temp)
        run([engine, "--headless", "--path", str(project), "--export-release", "Windows x64 Preview", str(output)], env, temp)
        assert output.read_bytes()[:2] == b"MZ"
        for _ in range(2):
            run([str(output), "--headless", "--quit-after", "12"], env, temp)
        subprocess.run([sys.executable, str(project / "smoke-package-boundary.py"), str(output)], check=True, timeout=180)
        assert not list(appdata.rglob("archive-preview-v1.txt")), "Startup wrote a notebook"
        print("Windows x64 3D preview exported and launched twice headlessly; no notebook written.")
        if "--graphical" in sys.argv[1:]:
            # Real keys and screen pixels in a profile of its own; it refuses to run off a disposable desktop.
            subprocess.run([sys.executable, str(project / "smoke-graphical-windows.py"), str(output)],
                           check=True, timeout=300)

if __name__ == "__main__":
    main()
