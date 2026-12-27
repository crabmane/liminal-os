"""Real desktop scene and engine cap on an isolated profile, not Pi FPS."""
import os, subprocess, sys, tempfile
from pathlib import Path
project = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="liminal-pi-") as folder:
    dirs = {k: str(Path(folder)/k) for k in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")}
    for d in dirs.values(): Path(d).mkdir()
    env = dict(os.environ, **dirs)
    for flags in ([], ["--pi-lightweight"], ["--pi-lightweight", "lower-cap"], []):
        p = subprocess.run([sys.argv[1], "--headless", "--path", str(project), "--script", "res://tests/pi_lightweight_smoke.gd", "--", *flags],
                           env=env, text=True, capture_output=True, timeout=30)
        assert p.returncode == 0 and "PI_LIGHTWEIGHT_OK" in p.stdout and "SCRIPT ERROR" not in p.stderr, p.stdout+p.stderr
        print(p.stdout.strip())
    # Actual application entry (not custom SceneTree) must recognize the flag;
    # previously the unknown-option safety path treated it as worker intent.
    args = [sys.argv[1], "--headless", "--path", str(project), "--quit-after", "3", "--"]
    for flags, wanted in ((["--pi-lightweight"], 0), (["--pi-lightweight", "--woker-once"], 2)):
        p = subprocess.run(args + flags, env=env, text=True, capture_output=True, timeout=30)
        assert p.returncode == wanted and "SCRIPT ERROR" not in p.stderr, p.stdout + p.stderr
        if wanted == 2: assert "Choose exactly one of --worker-once" in p.stdout, p.stdout
    print("PI_LIGHTWEIGHT_ENTRY_AND_WORKER_REFUSAL_OK")
