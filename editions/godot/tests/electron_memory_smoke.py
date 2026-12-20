"""Rehearse a real offline Electron export and Godot source UI in fresh profiles."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project = Path(__file__).resolve().parents[1]
repo = project.parents[1]
godot = str(Path(sys.argv[1]).resolve())

with tempfile.TemporaryDirectory(prefix="liminal-memory-") as tmp:
    root = Path(tmp)
    cli = ["node", str(repo / "src/harness/cli.js")]
    env = dict(os.environ, XDG_DATA_HOME=str(root / "data"),
               XDG_CONFIG_HOME=str(root / "config"), XDG_CACHE_HOME=str(root / "cache"))
    def run_cli(*args):
        return subprocess.check_output([*cli, *args, "--dir", str(root / "electron")],
                                       cwd=repo, env=env, text=True, timeout=30)
    run_cli("memory", "add", "--layer", "colony", "--title", "Shared field note",
            "--body", "Old body should not enter Godot.")
    selected = root / "memory.json"
    run_cli("memory", "export", "--out", str(selected))
    ident = json.loads(selected.read_bytes())["memories"][0]["id"]
    run_cli("memory", "edit", ident, "--body", "The current copy stays local.")
    run_cli("project", "add", "--name", "Private project")
    run_cli("memory", "add", "--layer", "project", "--owner", "Private project",
            "--title", "Private project note", "--body", "Out of scope.")
    run_cli("memory", "add", "--layer", "colony", "--title", "Unselected note",
            "--body", "Do not copy this entry.")
    first = root / "final-memory.json"
    run_cli("memory", "export", "--out", str(first))
    original = first.read_bytes()
    data = json.loads(original)
    assert len(data["memories"]) == 3 and any(row["versions"] for row in data["memories"])
    (root / "large.json").write_bytes(b" " * 8193)
    (root / "non-utf8.json").write_bytes(b"{\"f\": \"\xff\"}")
    (root / "many.json").write_text(json.dumps({**data, "memories": [{"scope": "project"}] * 65}))
    (root / "snapshot.json").write_bytes(original)
    (root / "unknown.json").write_text('{"format": "liminal-memory/2", "memories": []}')
    (root / "malformed.json").write_text("{")
    (root / "scoped.json").write_text(json.dumps({**data, "memories": [
        row for row in data["memories"] if row["scope"] != "colony"]}))
    (root / ".hidden.json").write_bytes(original)
    (root / "wrong-extension.txt").write_bytes(original)
    replacement = json.loads(original)
    replacement["memories"][0]["body"] = "This must not overwrite the original."
    (root / "replacement.json").write_text(json.dumps(replacement))
    for stage in ("import", "reopen", "export"):
        subprocess.run([godot, "--headless", "--path", str(project), "--script",
                        "res://tests/electron_memory_stage.gd", "--", stage, str(first)],
                       env=env, check=True, timeout=30)
    assert first.read_bytes() == original
    print("Electron CLI export → Godot Archive: selection, scope, restart and safeguards passed.")
    exported, = root.rglob("colony-memory.json")
    doc = json.loads(exported.read_bytes())
    assert doc["format"] == "liminal-memory/1" and len(doc["memories"]) == 1
    entry, = doc["memories"]
    assert set(entry) == {"id", "scope", "title", "body"}
    assert entry["title"] == "Shared field note" and entry["body"] == "The current copy stays local."
    assert entry["scope"] == "colony"
    assert "imported 1" in run_cli("memory", "import", "--file", str(exported)).lower()
    assert "skipped 1" in run_cli("memory", "import", "--file", str(exported)).lower()
    roundtrip = root / "roundtrip.json"
    run_cli("memory", "export", "--out", str(roundtrip))
    imported, = [row for row in json.loads(roundtrip.read_bytes())["memories"] if row["id"] == entry["id"]]
    assert all(imported[key] == entry[key] for key in ("title", "body", "scope"))
    print("Godot Archive → Electron CLI: exact selected fixture, untouched Godot profile, and file replay skipped.")
