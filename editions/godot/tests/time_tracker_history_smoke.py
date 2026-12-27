"""Real Electron owner history report, strict Godot2D parser and source UI."""
from pathlib import Path
import os
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]

def make_corpus(reports):
    assert len(reports)==4
    valid=[]
    for body in reports:
        r=json.loads(body)
        assert not any(x in body for x in ("private-fixture","Private fixture","startedAt","projectId","active","id\"","revision"))
        valid.append({"text":body,"valid":True,**r["counts"],"recordedWallMs":r["recordedWallMs"]})
    assert [(r["total"],r["stopped"],r["interrupted"],r["recordedWallMs"]) for r in valid]==[(0,0,0,0),(2,1,1,12345),(3,1,2,12345),(100,100,0,8640000000)]
    # First four cases are actual authoritative Electron SQLite reports; additional
    # arithmetic edge vectors are shared with the production Electron formatter.
    vectors=json.loads((PROJECT.parent.parent/"test/fixtures/time-tracker-duration.json").read_text())
    assert [v["text"] for v in vectors[:4]]==reports
    for r,v in zip(valid,vectors): r["summary"]=v["summary"]
    for v in vectors[4:]:
        r=json.loads(v["text"])
        valid.append({"text":v["text"],"valid":True,**r["counts"],"recordedWallMs":r["recordedWallMs"],"summary":v["summary"]})
    body=reports[1]
    invalid=[
        body.replace('"total":2','"total":3'),
        body.replace('"total":2','"total":02'),
        body.replace('"total":2','"total":2.0'),
        body.replace('"total":2','"total":2e0'),
        body.replace('"total":2','"total":2,"total":2'),
        body.replace('"total":2','"total":2,"name":"PRIVATE"'),
        body.replace('"recordedWallMs":12345','"recordedWallMs":86400001'),
        reports[3].replace('8640000000','8640000001'),
        body.replace('"stopped":1,"interrupted":1','"stopped":0,"interrupted":2'),
        body.replace('"recordedWallMs":12345','"recordedWallMs":-1'),
        body.replace('"recordedWallMs":12345','"recordedWallMs":99999999999999999999'),
        body.replace('"edition":"electron"','"edition":"godot"'),
        body.replace('"scope":"selected-world-history"','"scope":"other-world"'),
        body.replace('"interrupted":1','"interrupted":1,'),
        body+'\n',' '+body,body+' ',body+'\u202e',body+'\x00',body+' '*256,
        reports[3].replace('"total":100','"total":101').replace('"stopped":100','"stopped":101'),
        '{"format":"liminal-workforce-counts/1"}',
    ]
    return valid, invalid

def main():
    godot=shutil.which(sys.argv[1] if len(sys.argv)==2 else "godot")
    assert godot
    with tempfile.TemporaryDirectory(prefix="liminal-time-tracker-history-") as d:
        tmp=Path(d)
        home=tmp/"godot"
        home.mkdir()
        env=dict(os.environ, XDG_DATA_HOME=str(home),XDG_CONFIG_HOME=str(home),XDG_CACHE_HOME=str(home))
        raw=subprocess.run(["node",str(PROJECT/"tests/time_tracker_history_fixture.cjs"),str(tmp/"electron")],capture_output=True,text=True,check=True,env=env)
        valid,invalid=make_corpus(json.loads(raw.stdout))
        corpus=tmp/"corpus.json";corpus.write_text(json.dumps(valid+[{"text":x,"valid":False} for x in invalid]))
        base=[godot,"--headless","--path",str(PROJECT)]
        init=subprocess.run(base+["--script","res://tests/mall_hub_desktop_stage.gd","--","--mall-hub-desktop-stage","prepare"],env=env,capture_output=True,text=True,timeout=45)
        assert init.returncode==0 and "MALL_HUB_DESKTOP_OK:prepare" in init.stdout and "SCRIPT ERROR" not in init.stdout+init.stderr,init.stdout+init.stderr
        profile,=home.rglob("colony-v1.json")
        before,stamp=profile.read_bytes(),profile.stat().st_mtime_ns
        for stage in ("review","reopen"):
            run=subprocess.run(base+["--script","res://tests/time_tracker_history_smoke.gd","--",stage,str(corpus)],env=env,capture_output=True,text=True,timeout=45)
            log=run.stdout+run.stderr
            assert run.returncode==0 and f"TIME_TRACKER_HISTORY_OK:{stage}:{len(valid)+len(invalid)}" in log and "SCRIPT ERROR" not in log,log
            results,=[json.loads(line.split(":",1)[1]) for line in log.splitlines() if line.startswith("TIME_TRACKER_ORACLE:")]
            for r,v in zip(results,valid):
                assert r["digest"]==hashlib.sha256(v["text"].encode()).hexdigest() and r["bytes"]==len(v["text"].encode()),r
            assert profile.read_bytes()==before and profile.stat().st_mtime_ns==stamp
            assert not profile.with_name(profile.name+".writer").exists()
            print(f"TIME_TRACKER_HISTORY_OK:{stage}:{len(results)}")

if __name__=="__main__":main()
