"""Shared real SQLite fixture and Godot 3D manual historical review."""
from pathlib import Path
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parent
GODOT2D = PROJECT.parent/"godot"

def main():
    godot=shutil.which(sys.argv[1] if len(sys.argv)==2 else "godot")
    assert godot
    assert (PROJECT/"time_tracker_review.gd").read_bytes()==(GODOT2D/"src/time_tracker_review.gd").read_bytes(),"Time Tracker parsers diverged"
    spec=importlib.util.spec_from_file_location("shared_time_tracker_history",GODOT2D/"tests/time_tracker_history_smoke.py")
    shared=importlib.util.module_from_spec(spec);spec.loader.exec_module(shared)
    with tempfile.TemporaryDirectory(prefix="liminal-time-tracker-history-3d-") as d:
        tmp=Path(d)
        data,config,cache=(tmp/name for name in ("data","config","cache"))
        for directory in (data,config,cache): directory.mkdir()
        env=dict(os.environ,XDG_DATA_HOME=str(data),XDG_CONFIG_HOME=str(config),XDG_CACHE_HOME=str(cache))
        raw=subprocess.run(["node",str(GODOT2D/"tests/time_tracker_history_fixture.cjs"),str(tmp/"electron")],env=env,capture_output=True,text=True,check=True)
        valid,invalid=shared.make_corpus(json.loads(raw.stdout))
        corpus=tmp/"corpus.json";corpus.write_text(json.dumps(valid+[{"text":x,"valid":False} for x in invalid]))
        profile=data/"liminal-os-3d-preview";profile.mkdir()
        (profile/"city-layout-v1.json").write_bytes(b'{"decor":"original","seed":731,"version":2}')
        (profile/"archive-preview-v1.txt").write_bytes(b"Existing history rehearsal note.")
        before={p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in profile.iterdir()}
        for stage in ("review","reopen"):
            run=subprocess.run([godot,"--headless","--path",str(PROJECT),"--script","res://smoke_time_tracker_history.gd","--",stage,str(corpus)],env=env,capture_output=True,text=True,timeout=60)
            logs=run.stdout+run.stderr
            assert run.returncode==0 and f"GODOT_3D_TIME_TRACKER_HISTORY_OK:{stage}:{len(valid)+len(invalid)}" in logs and "SCRIPT ERROR" not in logs,logs
            evidence = "AGENT_CUBICLE_SURFACES shared_triangles=[772, 88, 220] mounted_triangles=6480 raw_vertex_normal_bytes=77760"
            assert evidence in logs,logs
            print(evidence)
            rows,=[json.loads(line.split(":",1)[1]) for line in logs.splitlines() if line.startswith("TIME_TRACKER_ORACLE:")]
            for r,v in zip(rows,valid):
                assert r["digest"]==hashlib.sha256(v["text"].encode()).hexdigest() and r["bytes"]==len(v["text"].encode()),r
            assert {p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in profile.iterdir() if p.is_file()}==before
            print(f"GODOT_3D_TIME_TRACKER_HISTORY_OK:{stage}:{len(rows)}")
        print("Identical Godot 2D/3D historical parser bytes.")

if __name__=="__main__":main()
