"""Actual Retail data-share preview, guarded save, restarts and stale refusal."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

project=Path(__file__).resolve().parent
command=[sys.argv[1],"--headless","--path",str(project),"--script","res://smoke_retail_share.gd"]
with tempfile.TemporaryDirectory(prefix="liminal-retail-share-") as temp:
    base=Path(temp)
    def profile(name):
        root=base/name
        return dict(os.environ,XDG_DATA_HOME=str(root/"data"),XDG_CONFIG_HOME=str(root/"config"),XDG_CACHE_HOME=str(root/"cache")),root/"data"/"liminal-os-3d-preview"/"city-layout-v1.json"
    def run(env,*args):
        result=subprocess.run(command+["--",*args],env=env,text=True,capture_output=True,timeout=100)
        print(result.stdout,result.stderr)
        assert result.returncode==0 and "GODOT_3D_RETAIL_SHARE_OK" in result.stdout and "SCRIPT ERROR" not in result.stderr and "ERROR:" not in result.stderr
    env,document_save=profile("document")
    run(env,"document")
    assert not document_save.exists()
    env,save=profile("current")
    run(env)
    first=b'{"decor":"quiet-plaza","retail":"display-counters","seed":731,"version":3}'
    assert save.read_bytes()==first
    run(env,"reopen")
    assert save.read_bytes()==b'{"decor":"minimal","seed":321,"version":2}'
    run(env,"stale")
    assert save.read_bytes()==first
    env,legacy=profile("legacy-v1")
    legacy.parent.mkdir(parents=True)
    legacy.write_bytes(b'{"seed":231,"version":1}')
    run(env,"legacy-v1")
    assert legacy.read_bytes()==b'{"decor":"original","seed":777,"version":2}'
    env,invalid=profile("invalid-existing")
    invalid.parent.mkdir(parents=True)
    original=b'{"seed":42,"version":2,"decor":"../path"}'
    invalid.write_bytes(original)
    run(env,"invalid-existing")
    assert invalid.read_bytes()==original
print("GODOT_3D_RETAIL_SHARE_RESTART_AND_REFUSAL_OK")
