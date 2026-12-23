"""Check what the Godot desktop tells the Discord app, against a stand-in on this computer.

The stand-in (discord_stand_in.mjs, needs Node) opens Discord's own socket name in a disposable folder,
or its named pipe on Windows, and writes down every message. Each scenario is a new desktop on a new
profile. The whole conversation has to be exactly what is worked out here: two fixed texts, the ID and
the process number, and nothing else. It is not Discord, and no Discord account, app or network is used.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

PROJECT = Path(__file__).resolve().parents[1]
WINDOWS = os.name == "nt"
ID = "123456789012345678"
OPEN = {"type": 0, "details": "Has the app open"}
SHOWN = "Discord took the status and can show it now."
WAITING = "Discord was not found on this computer. The app looks again every half minute."
OFF = "Off. Nothing is sent to Discord."
NO_ID = "This build has no Discord application ID yet, so nothing can be shown and the switches stay off."


def said(world):
    return {**OPEN, "state": "World: " + world}


def again(code=""):
    return f"Discord did not take the status{code}. Turn the first switch off and on to try again."


def desktop(godot, scenario, folder, extra=None, home=None):
    home = home or folder / "home"
    home.mkdir(exist_ok=True)
    env = {**os.environ, "HOME": str(home), "XDG_DATA_HOME": str(home / "data"), "XDG_CONFIG_HOME": str(home / "config"),
           "APPDATA": str(home), "LOCALAPPDATA": str(home), "XDG_RUNTIME_DIR": str(folder / "run"), "LIMINAL_DISCORD_APPLICATION_ID": ID, **(extra or {})}
    result = subprocess.run([godot, "--headless", "--path", str(PROJECT), "--script", "res://tests/discord_status_stage.gd", "--", "--hr-smoke", scenario],
                            env=env, capture_output=True, text=True, encoding="utf-8", timeout=60)
    logs = result.stdout + result.stderr
    assert result.returncode == 0 and "SCRIPT ERROR" not in logs, logs
    line = next((line for line in logs.splitlines() if line.startswith("DISCORD_STAGE:")), None)
    assert line, logs
    return json.loads(line.split(":", 1)[1]), logs, home


def run(godot, scenario, mode=None, extra=None, access=0o700):
    with tempfile.TemporaryDirectory(prefix="dc-", ignore_cleanup_errors=True) as name:
        folder = Path(name)
        (folder / "run").mkdir(mode=0o700)
        seen, other = [], None
        if mode:
            place = r"\\?\pipe\discord-ipc-0" if WINDOWS else str(folder / "run" / "discord-ipc-0")
            log = open(folder / "seen.jsonl", "w+", encoding="utf-8")
            other = subprocess.Popen(["node", str(PROJECT / "tests/discord_stand_in.mjs"), place, mode], stdout=log)
            for _ in range(150):
                if (folder / "seen.jsonl").stat().st_size: break
                time.sleep(0.1)
        try:
            (folder / "run").chmod(access)
            page, logs, home = desktop(godot, scenario, folder, extra)
            time.sleep(0.3)
        finally:
            (folder / "run").chmod(0o700)
            if other:
                other.terminate(); other.wait(10); log.seek(0)
                seen = [json.loads(line) for line in log.read().splitlines()][1:]
                log.close()
        saved = [json.loads(path.read_text()) for path in home.rglob("*-discord.json")]
        assert not list(home.rglob("*.tmp")), scenario
        # The app looks whether a Windows pipe is there before it opens it, which the stand-in sees as a visit.
        while WINDOWS and seen and seen[0] == {"gone": True}: seen.pop(0)
        return page, seen, saved, logs


def activities(seen):
    """Check the greeting and the shape of every message, and return only the texts in order."""
    asked, nonces, pids = [], set(), set()
    for message in seen:
        if "gone" in message: continue
        op, body = message["op"], message["body"]
        if op == 0: assert body == {"v": 1, "client_id": ID}, body
        elif op == 4: assert body == {"are": "you there"}, body
        elif op == 3: assert WINDOWS and body == {}, body
        else:
            assert op == 1 and set(body) == {"cmd", "args", "nonce"} and body["cmd"] == "SET_ACTIVITY", body
            assert set(body["args"]) in ({"pid", "activity"}, {"pid"}), body
            assert body["nonce"] not in nonces and len(body["nonce"]) == 32, body
            nonces.add(body["nonce"]); pids.add(body["args"]["pid"])
            asked.append(body["args"].get("activity"))
    assert len(pids) <= 1 and all(isinstance(pid, (int, float)) and pid > 0 for pid in pids), pids
    return asked


def travels(godot):
    page, seen, saved, _ = run(godot, "travels", "normal")
    assert activities(seen) == [OPEN, said("LIMINAL OS"), said("SOMNIA"), said("ABYSSAL"), OPEN, None], seen
    assert page == [["off", OFF], ["connecting", "Asking Discord…"], ["shown", SHOWN], ["off", OFF]], page
    assert saved == [{"on": False, "world": False}], saved
    assert [m["op"] for m in seen[:3] if "op" in m] == [0, 4, 1] and seen[-1] == {"gone": True}, seen


def taken_back(godot):
    page, seen, saved, _ = run(godot, "taken back at the end", "normal")
    assert activities(seen) == [OPEN, None] and page[-1] == ["shown", SHOWN] and saved == [{"on": True, "world": False}], (page, seen, saved)


def goes_away(godot):
    page, seen, _, _ = run(godot, "goes away", "goes away")
    assert activities(seen) == [OPEN, OPEN, None] and [step[0] for step in page] == ["off", "connecting", "shown", "waiting", "shown"], (page, seen)


def refused(godot):
    for scenario, code, asked in (("other name", "", [OPEN, None]), ("refuses", " (code 4002)", [OPEN]), ("closes", " (code 4000)", [])):
        page, seen, _, _ = run(godot, scenario, scenario)
        assert activities(seen) == asked and page[-1] == ["refused", again(code)], (scenario, page, seen)


def never_there(godot):
    for scenario in ("silent", "garbage", "large"):
        page, seen, _, _ = run(godot, scenario, scenario)
        assert activities(seen) == [] and page[-2:] == [["waiting", WAITING], ["off", OFF]], (scenario, page, seen)
        assert sum(m.get("op") == 0 for m in seen) >= 2, (scenario, "was not looked for again", seen)
    page, _, _, logs = run(godot, "nobody")
    assert page[-2:] == [["waiting", WAITING], ["off", OFF]] and "ERROR" not in logs, (page, logs)
    if WINDOWS: return
    # A folder that others may write to is not looked in.
    page, seen, _, _ = run(godot, "shared folder", "normal", access=0o777)
    assert seen == [] and page[-2:] == [["waiting", WAITING], ["off", OFF]], (page, seen)


def quiet_end(godot):
    page, seen, _, _ = run(godot, "keeps quiet", "keeps quiet")
    assert activities(seen) == [OPEN, None] and page[-2:] == [["off", OFF], "quiet"], (page, seen)


def shut(godot):
    for number in ("", "12345", "１２３４５６７８９０１２３４５６７８"):
        page, seen, saved, _ = run(godot, "no id", "normal", {"LIMINAL_DISCORD_APPLICATION_ID": number})
        assert page == [["off", NO_ID]] and seen == [] and saved == [], (number, page, seen, saved)


def main():
    godot = sys.argv[1]
    parts = [travels, taken_back, goes_away, refused, never_there, quiet_end, shut]
    # There is one pipe with Discord's name on a Windows computer, and one folder for each part elsewhere.
    with ThreadPoolExecutor(1 if WINDOWS else 4) as pool:
        for part in [pool.submit(part, godot) for part in parts]: part.result()
    print("GODOT_DISCORD_STATUS_OK")


if __name__ == "__main__":
    main()
