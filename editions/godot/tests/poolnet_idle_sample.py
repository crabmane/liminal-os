"""Record CPU and RSS of three isolated ordinary Godot source-scene states.

Linux only, headless at --max-fps 60. Report actual process measurements; do
not treat hardware-dependent values as portable limits, or RSS as private
heap size. The stage gates timer/audio lifetime, not GPU rendering or sound.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


PROJECT = Path(__file__).resolve().parents[1]
STAGES = ("idle-mall", "idle-writing", "idle-away")
PROFILE = "colony-v1.json"


def sample(pid):
    proc = Path("/proc") / str(pid)
    # The command name is parenthesized and can itself contain spaces.
    fields = (proc / "stat").read_text().rsplit(")", 1)[1].split()
    ticks = int(fields[11]) + int(fields[12])
    rss = int(fields[21]) * os.sysconf("SC_PAGE_SIZE")
    assert rss > 0 and ticks >= 0
    return ticks, rss


def measure(godot, stage, home):
    env = os.environ.copy()
    env.update({key: str(home) for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")})
    cmd = [godot, "--headless", "--max-fps", "60", "--path", str(PROJECT), "--script",
           "res://tests/poolnet_desktop_stage.gd", "--", "--poolnet-desktop-stage", stage]
    with tempfile.TemporaryFile() as log, subprocess.Popen(cmd, env=env, stdout=log, stderr=log) as process:
        def output():
            # Read with pread so the child's inherited file offset never moves.
            return os.pread(log.fileno(), 256 * 1024, 0).decode(errors="replace")

        try:
            deadline = time.monotonic() + 15
            while "POOLNET_IDLE_READY:" + stage not in output():
                assert process.poll() is None and time.monotonic() < deadline, output()
                time.sleep(0.04)
            profile = next(home.rglob(PROFILE), None)
            if stage == "idle-away":
                assert profile is not None
                before = profile.read_bytes(), profile.stat().st_mtime_ns
            else:
                assert profile is None
            started = time.monotonic()
            first, rss = sample(process.pid)
            high = rss
            for _ in range(20):
                time.sleep(0.2)
                last, rss = sample(process.pid)
                high = max(high, rss)
            elapsed = time.monotonic() - started
            cpu_seconds = (last - first) / os.sysconf("SC_CLK_TCK")
            assert 3.9 <= elapsed < 7 and cpu_seconds >= 0
            assert process.wait(timeout=12) == 0, output()
            received = output()
            assert "POOLNET_DESKTOP_OK:" + stage in received and "SCRIPT ERROR" not in received, received
            if profile is None:
                assert not list(home.rglob(PROFILE))
            else:
                assert (profile.read_bytes(), profile.stat().st_mtime_ns) == before
            assert not list(home.rglob(PROFILE + ".writer"))
            return {"wall_seconds": round(elapsed, 3), "cpu_seconds": round(cpu_seconds, 3),
                    "one_core_percent": round(100 * cpu_seconds / elapsed, 1),
                    "sampled_peak_rss_mib": round(high / 1048576, 1)}
        finally:
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)


def main():
    if sys.platform != "linux":
        raise SystemExit("POOLNET idle sampling requires Linux /proc.")
    godot = shutil.which(sys.argv[1] if len(sys.argv) == 2 else "godot")
    if not godot:
        raise SystemExit("Godot executable not found.")
    results = {}
    with tempfile.TemporaryDirectory(prefix="liminal-poolnet-idle-") as root:
        for stage in STAGES:
            home = Path(root) / stage
            home.mkdir()
            results[stage] = measure(godot, stage, home)
    print("GODOT_POOLNET_IDLE_SAMPLE " + json.dumps(results, sort_keys=True))


if __name__ == "__main__":
    main()
