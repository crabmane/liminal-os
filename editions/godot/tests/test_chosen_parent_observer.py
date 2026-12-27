"""Actual source contract fixtures. No macOS APIs, keys, or native capture."""
import hashlib
import io
import contextlib
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest import mock
import zipfile

import observe_chosen_parent_macos as obs
import verify_chosen_observer_artifact as art

VALID = {"window": 7, "frame": [10,20,800,600], "launch": 3000000000, "phase": "initial","focus": "other",
         "fieldExact": False,"directoryExact": False,"nativeAX":True,"capture":True,"held":False,"owner":True}

class FixtureCheck:
    def check(self): return "/private/temp/Files/"

class ProfileCheck:
    def check(self): pass

class SimBridge:
    """Only source control-flow; not Vision/AX or system input."""
    def __init__(self):
        self.events=[]; self.value=dict(VALID); self.tab_count=0; self.open_count=0
        self.after=None; self.fail=False
    def alive(self): return True
    def observe(self): return dict(self.value)
    def send(self, action, identity, phase, focus, exact):
        self.events.append(action)
        if self.fail: return False
        if self.after: self.after(action,self)
        if action=="f6": self.value.update(phase="directory",focus="other")
        elif action=="tab":
            self.tab_count += 1
            if self.tab_count == 6: self.value["focus"]="dead-signal"
            if self.tab_count == 15: self.value["focus"]="choose"
        elif action=="route-return": self.value.update(phase="review",focus="other")
        elif action=="chooser-return": self.open_count+=1;self.value.update(phase="chooser",focus="list")
        elif action=="cancel": self.value.update(phase="review",focus="choose")
        elif action=="goto": self.value.update(phase="goto",focus="field")
        elif action=="type-parent": self.value["fieldExact"]=True
        elif action=="parent-return": self.value.update(phase="chooser",focus="list",directoryExact=True)
        return True

class SourceContract(unittest.TestCase):
    def controller(self, bridge, profile=None, fixture=None):
        return obs.Controller(bridge, fixture or FixtureCheck(), profile or ProfileCheck(), time.monotonic()+60)

    def test_host_exact_and_sanitized_child(self):
        self.assertTrue(obs.authorized_host(obs.HOST,"Darwin","x86_64"))
        for key in obs.HOST:
            self.assertFalse(obs.authorized_host({**obs.HOST,key:"wrong"},"Darwin","x86_64"),key)
        self.assertFalse(obs.authorized_host(obs.HOST,"Linux","x86_64"))
        self.assertFalse(obs.authorized_host(obs.HOST,"Darwin","arm64"))
        with mock.patch.dict(os.environ,{"GITHUB_TOKEN":"PRIVATE_TOKEN","GH_TOKEN":"PRIVATE_TOKEN"}):
            child=obs.private_env(Path("/tmp/own"))
        self.assertNotIn("GITHUB_TOKEN",child);self.assertNotIn("GH_TOKEN",child)
        self.assertNotIn("PRIVATE_TOKEN",str(child))
        obs.verify_prefix()

    def test_complete_sequence_stops_before_arrow_or_final_return(self):
        b=SimBridge()
        with self.assertRaisesRegex(obs.Blocked,"selection-proof-unavailable"):self.controller(b).run()
        self.assertEqual(b.events,["f6"]+["tab"]*6+["route-return"]+["tab"]*9+
            ["chooser-return","cancel","chooser-return","goto","type-parent","parent-return"])
        self.assertEqual(b.events.count("parent-return"),1)
        self.assertNotIn("arrow",b.events)
        self.assertEqual(set(b.events),obs.ACTIONS)

    def test_owner_focus_permissions_and_shape_refuse_before_input(self):
        for key,value in (("window",0),("launch",False),("frame",[10,20,800,0]),("phase","unknown"),
                          ("focus","forged"),("capture",False),("nativeAX",False),
                          ("held",True),("owner",False),("fieldExact",1)):
            b=SimBridge();b.value[key]=value
            with self.assertRaises(obs.Blocked,msg=key):self.controller(b).run()
            self.assertEqual(b.events,[],key)
        for key,value in (("window",8),("launch",3000000001),("frame",[11,20,800,600]),("owner",False),("held",True)):
            b=SimBridge()
            b.after=lambda action,bridge: bridge.value.update({key:value}) if action=="f6" else None
            with self.assertRaises(obs.Blocked,msg=key):self.controller(b).run()
            self.assertEqual(b.events,["f6"])

    def test_wrong_route_or_focus_refuses_return_and_no_replay(self):
        b=SimBridge()
        old=b.send
        def changed(*a):
            result=old(*a)
            if b.tab_count==6:b.value["focus"]="other"
            return result
        b.send=changed
        with self.assertRaisesRegex(obs.Blocked,"focus"):self.controller(b).run()
        self.assertEqual(b.events,["f6"]+["tab"]*6)
        b=SimBridge();b.fail=True
        with self.assertRaisesRegex(obs.Blocked,"input"):self.controller(b).run()
        self.assertEqual(b.events,["f6"])

    def test_exact_parent_field_and_independent_directory_required(self):
        for stage,key in (("type-parent","fieldExact"),("parent-return","directoryExact")):
            b=SimBridge();old=b.send
            def changed(*a):
                result=old(*a)
                if a[0]==stage:b.value[key]=False
                return result
            b.send=changed
            with self.assertRaisesRegex(obs.Blocked,"field" if stage=="type-parent" else "parent"):
                self.controller(b).run()
            self.assertEqual(b.events[-1],stage)
            self.assertEqual(b.events.count("parent-return"),0 if stage=="type-parent" else 1)

    def test_same_pid_live_prepost_refusals_never_deliver_parent_return(self):
        # Model the native helper rejecting immediately after controller
        # observation. This is a Python contract test, not real AX evidence.
        expected={"root":"window-a","focus":"field-a","ancestry":("field-a","inner","outer","window-a"),
                  "sheet-count":2,"role":"AXTextField","frame":(10,20,800,600),"field":"/private/temp/Files/"}
        mutations={"root":"window-b","focus":"open-button","ancestry":("open-button","outer","window-a"),
                   "sheet-count":1,"role":"AXButton","frame":(11,20,800,600),"field":"/wrong/Files/"}
        for stale,changed in mutations.items():
            b=SimBridge();before=b.send;attempts=[]
            def native_guard(action,identity,phase,focus,exact):
                attempts.append(action)
                if action=="parent-return":
                    # Explicit stale live witness in the mock; no delivered
                    # event unless all observed identities/field still agree.
                    live={**expected,stale:changed}
                    self.assertNotEqual(live,expected)
                    if live!=expected:return False
                return before(action,identity,phase,focus,exact)
            b.send=native_guard
            with self.assertRaisesRegex(obs.Blocked,"input",msg=stale):self.controller(b).run()
            self.assertEqual(attempts[-1],"parent-return")
            self.assertNotIn("parent-return",b.events)
            self.assertEqual(b.events[-1],"type-parent")
            self.assertEqual(attempts.count("parent-return"),1)
        for action in ("route-return","chooser-return","cancel","goto","type-parent"):
            b=SimBridge();before=b.send;attempts=[]
            def native_guard(asked,identity,phase,focus,exact):
                attempts.append(asked)
                return False if asked==action else before(asked,identity,phase,focus,exact)
            b.send=native_guard
            with self.assertRaisesRegex(obs.Blocked,"input",msg=action):self.controller(b).run()
            self.assertEqual(attempts[-1],action)
            self.assertNotIn(action,b.events)
            self.assertEqual(attempts.count(action),1)

    def test_real_fixture_and_profile_identity_refusal(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve();f=obs.Fixture(root)
            self.assertEqual(len((f.parent/obs.LONG).read_bytes()),8193)
            f.check()
            (f.parent/obs.LONG).write_bytes(b"x"*8193)
            with self.assertRaisesRegex(obs.Blocked,"fixture"):f.check()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve();f=obs.Fixture(root)
            p=f.parent/obs.LONG;p.unlink();p.symlink_to(f.parent/"gone.txt")
            with self.assertRaisesRegex(obs.Blocked,"fixture"):f.check()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve();f=obs.Fixture(root)
            os.link(f.parent/obs.LONG,root/"external")
            with self.assertRaisesRegex(obs.Blocked,"fixture"):f.check()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve();p=root/"colony-v1.json.writer";p.mkdir();lease=p/"owner";lease.write_bytes(b"a"*48)
            profile=obs.Profile(root);profile.check();lease.unlink();lease.write_bytes(b"a"*48)
            with self.assertRaisesRegex(obs.Blocked,"profile"):profile.check()
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve();p=root/"colony-v1.json.writer";p.mkdir();(p/"owner").write_bytes(b"a"*48)
            profile=obs.Profile(root);profile.check();(root/"colony-v1.json").write_bytes(b"{}")
            with self.assertRaisesRegex(obs.Blocked,"profile"):profile.check()

    def test_wrong_package_and_native_bridge_fixed_refusal_never_launch(self):
        with tempfile.TemporaryDirectory() as d, tempfile.TemporaryDirectory() as outside:
            root=Path(d).resolve(); app=Path(outside).resolve()/"app";app.write_text("not app")
            helper=root/"helper";helper.write_text("not helper")
            output=io.StringIO()
            with mock.patch.dict(os.environ,{**obs.HOST,"RUNNER_TEMP":str(root)},clear=True), \
                 mock.patch.object(obs.platform,"system",return_value="Darwin"), \
                 mock.patch.object(obs.platform,"machine",return_value="x86_64"), \
                 mock.patch.object(obs.sys,"argv",["script",str(app),str(helper)]), \
                 mock.patch.object(obs.subprocess,"Popen") as launch,contextlib.redirect_stdout(output):
                self.assertEqual(obs.main(),2);launch.assert_not_called()
            self.assertEqual(output.getvalue(),"LIMINAL_CHOSEN_DIAGNOSTIC blocked:package stage=setup\n")
        child=mock.Mock(pid=42,args=["/own/app"])
        bridge=obs.NativeBridge(Path("/own/helper"),child,FixtureCheck(),{"HOME":"/own/home"})
        for data,category in ((b'{"blocked":"native-ax"}',"native-ax"),(b'{"blocked":"RAW_PRIVATE_TEXT"}',"unexpected"),
                              (b'not json',"capture"),(b'x'*4097,"capture")):
            with mock.patch.object(obs.subprocess,"run",return_value=mock.Mock(returncode=0,stdout=data)):
                with self.assertRaisesRegex(obs.Blocked,category):bridge.observe()

    def test_deadline_and_cleanup_only_actual_child(self):
        b=SimBridge()
        c=obs.Controller(b,FixtureCheck(),ProfileCheck(),time.monotonic()-1)
        with self.assertRaisesRegex(obs.Blocked,"deadline"):c.run()
        self.assertEqual(b.events,[])
        child=mock.Mock();child.poll.return_value=None
        obs.cleanup(child);child.terminate.assert_called_once();child.kill.assert_not_called()
        child.poll.return_value=0;child.reset_mock();obs.cleanup(child);child.terminate.assert_not_called()

    def test_receipt_has_only_fixed_category_and_stage(self):
        output=io.StringIO()
        with mock.patch.dict(os.environ,{},clear=True),contextlib.redirect_stdout(output):
            self.assertEqual(obs.main(),2)
        self.assertEqual(output.getvalue(),"LIMINAL_CHOSEN_DIAGNOSTIC blocked:host stage=setup\n")

    def test_native_source_and_workflow_do_not_include_final_or_display_fallback(self):
        path=Path(__file__).resolve().parent
        swift=(path/"observe_chosen_parent_window_macos.swift").read_text()
        workflow=(path.parents[2]/".github/workflows/godot.yml").read_text()
        self.assertIn("SCContentFilter(desktopIndependentWindow:win)",swift)
        self.assertIn("CGPreflightScreenCaptureAccess()",swift)
        self.assertIn("AXIsProcessTrusted()",swift)
        self.assertIn("CGPreflightPostEventAccess()",swift)
        self.assertIn("postToPid(pid)",swift)
        proof=swift.split("private func reproveForPost",1)[1].split("private func post(",1)[0]
        post=swift.split("private func post(",1)[1].split("private func emit(",1)[0]
        self.assertIn("CFEqual(root,observed.axRoot)",proof)
        self.assertIn("CFEqual(focus,observed.axFocus)",proof)
        self.assertIn("zip(chain,observed.axChain)",proof)
        self.assertIn("roles == observed.axRoles",proof)
        self.assertIn("sameCGWindow(pid,observed)",proof)
        self.assertIn("sheets == 2",proof)
        self.assertIn('text(focusNow,"AXValue") == parent',proof)
        self.assertIn("try reproveForPost(pid,executable,observed,action,parent)\n    down.postToPid(pid)",post)
        self.assertNotIn("await ",post)
        self.assertNotIn("await ","\n".join(line for line in proof.splitlines() if not line.lstrip().startswith("//")))

        for forbidden in ("CGWindowListCreateImage","CGDisplayCreateImage","CGRequestScreenCaptureAccess",
                          "AXIsProcessTrustedWithOptions","CGRequestPostEventAccess","SCContentFilter(display:","screencapture",
                          'case "arrow"', 'case "open"', 'case "final-return"'):
            self.assertNotIn(forbidden,swift)
        self.assertIn("workflow_dispatch:",workflow)
        self.assertIn("contents: read",workflow);self.assertIn("actions: read",workflow)
        self.assertNotIn("pull_request:",workflow);self.assertNotIn("push:",workflow)
        self.assertNotIn("--location-trusted",workflow);self.assertNotIn("upload-artifact",workflow)
        self.assertEqual(workflow.count("curl --disable --config -"),2)

class ArtifactContract(unittest.TestCase):
    def meta(self):
        return {"id":art.ARTIFACT_ID,"name":"liminal-os-godot-unreviewed","expired":False,
                "size_in_bytes":art.RAW_SIZE,"digest":"sha256:"+art.RAW_SHA,"workflow_run":{"id":art.RUN_ID}}
    def test_exact_metadata_pins(self):
        self.assertTrue(art.metadata_ok(self.meta()))
        for key in self.meta():
            self.assertFalse(art.metadata_ok({**self.meta(), key:None}),key)
        self.assertFalse(art.metadata_ok({**self.meta(),"workflow_run":{"id":0}}))
    def make(self,root,items):
        raw=root/"raw.zip"
        with zipfile.ZipFile(raw,"w") as z:
            for name,value in items:z.writestr(name,value)
        return raw,raw.stat().st_size,hashlib.sha256(raw.read_bytes()).hexdigest()
    def test_exact_archive_pin_and_members_before_extraction(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);raw,size,sha=self.make(root,[(p,b"x") for p in art.EXPECTED])
            with self.assertRaisesRegex(ValueError,"archive-sha"):art.unpack(raw,root/"no",size,"0"*64)
            self.assertFalse((root/"no").exists())
            art.unpack(raw,root/"good",size,sha);self.assertEqual(set(p.name for p in (root/"good").iterdir()),art.EXPECTED)
        for illegal in ("../escape","unexpected"):
            with tempfile.TemporaryDirectory() as d:
                root=Path(d);raw,size,sha=self.make(root,[(p,b"x") for p in art.EXPECTED]+[(illegal,b"x")])
                with self.assertRaisesRegex(ValueError,"archive-entries"):art.unpack(raw,root/"bad",size,sha)
                self.assertFalse((root/"bad").exists())
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);raw=root/"raw.zip";member=zipfile.ZipInfo("SHA256SUMS.txt");member.external_attr=(0o120777)<<16
            with zipfile.ZipFile(raw,"w") as z:
                z.writestr(member,b"/etc/passwd")
                for name in art.EXPECTED-{"SHA256SUMS.txt"}:z.writestr(name,b"x")
            with self.assertRaisesRegex(ValueError,"archive-members"):
                art.unpack(raw,root/"bad",raw.stat().st_size,hashlib.sha256(raw.read_bytes()).hexdigest())

if __name__=="__main__": unittest.main()
