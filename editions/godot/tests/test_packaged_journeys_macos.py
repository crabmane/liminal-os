import base64
import contextlib
import io
import json
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import packaged_journeys_macos as mac
import packaged_keys_macos as keys
import packaged_keys_windows as windows
import packaged_work_expect as work
import packaged_work_windows as journeys
import test_packaged_work_windows as made_up

from packaged_work_macos_observe import evidence, observed_state, observation_summary, maximized_geometry, work_desk, HINT, DIRECTORY, BOARD, FORM, NEXUS_CHECK, OLD_NEXUS_CHECK, NEXUS_PICKER, NEXUS_HEADING, owner_lease, same_initial_nexus
WHERE = Path("Library/Application Support").joinpath(*made_up.FOLDER)
NEVER = float("inf")
LETTERS = {place: chr(code + 32) for code, place in mac.PLACES.items() if 0x41 <= code <= 0x5A}


def work_rows(*labels):
    return [{"text": label, "confidence": .98, "x": .66, "y": .78-i*.06}
            for i,label in enumerate(labels)]


class WorkObservationTests(unittest.TestCase):
    directory = work_rows(DIRECTORY,HINT+"Traveler")
    nexus = work_rows(NEXUS_PICKER,NEXUS_HEADING,"Comfort and display",NEXUS_CHECK)
    command = work_rows(DIRECTORY,HINT+"Shared Command Mode","Shared Command Mode")
    board = work_rows(HINT+"Queue a new task",BOARD,"Queue a new task")
    title = work_rows(HINT+"Task title",FORM,"Queue task")
    queue = work_rows(HINT+"Queue task",FORM,"dusk","Queue task")

    def test_distinct_nexus_roles_require_one_complete_exact_right_pane_full_proof(self):
        rows=self.nexus
        crop={"left":.498,"right":.902,"bottom":.148,"top":.902}
        obs=lambda f,p: {"crop":crop,"full":f,"pane":p}
        tile={"text":"01 NEXUS","confidence":.9,"x":.39,"y":.445}
        self.assertTrue(observed_state(obs([*rows,tile],rows),"nexus"))
        # A second same-label witness is never treated as a map exception,
        # even outside the pane, or at low confidence.
        for i in range(len(rows)):
            for other in ({**rows[i],"x":.39,"y":.445},{**rows[i],"confidence":.1}):
                self.assertFalse(observed_state(obs([*rows,other],rows),"nexus"))
            outside=[{**r,"x":.45} if n==i else r for n,r in enumerate(rows)]
            self.assertFalse(observed_state(obs(outside,rows),"nexus"))
            self.assertFalse(observed_state(obs(rows[:i]+rows[i+1:],rows),"nexus"))
        reversed_pair=[{**rows[0],"y":rows[1]["y"]},{**rows[1],"y":rows[0]["y"]},*rows[2:]]
        self.assertFalse(observed_state(obs(reversed_pair,[]),"nexus"))
        shifted=[{**rows[0],"x":rows[0]["x"]+.04},*rows[1:]]
        self.assertFalse(observed_state(obs(rows,shifted),"nexus"))
        self.assertTrue(observed_state(obs([*self.directory,rows[0],tile],self.directory),"directory"))
        for group in (obs([*self.directory,rows[1]],self.directory),obs(self.directory,[*self.directory,rows[1]])):
            self.assertFalse(observed_state(group,"directory"))

    def test_nexus_scripted_check_requires_exact_new_visible_label(self):
        rows=self.nexus
        observed=lambda full,pane: {"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":full,"pane":pane}
        for wrong in (OLD_NEXUS_CHECK,"Offline sample check","Offline scripted sample","Offline scripted sample chec"):
            partial=[{**r,"text":wrong} if r["text"]==NEXUS_CHECK else r for r in rows]
            self.assertFalse(evidence(partial,"nexus"))
            self.assertFalse(observed_state(observed(partial,rows),"nexus"))
            d=self.desk([partial,self.directory])
            with self.assertRaisesRegex(AssertionError,"no navigation or action was repeated"):
                d.send({"name":"open the World Directory","key":"F6","times":1})
            self.assertEqual(d.sent,["open the World Directory"])
        self.assertTrue(observed_state(observed(rows,rows),"nexus"))
        self.assertFalse(observed_state(observed(rows,rows+work_rows(OLD_NEXUS_CHECK)),"nexus"))
        for label in (NEXUS_CHECK,OLD_NEXUS_CHECK,NEXUS_HEADING):
            self.assertFalse(observed_state(observed(self.directory,self.directory+work_rows(label)),"directory"))

    def test_scripted_board_title_requires_exact_visible_witness(self):
        rows=self.board
        for wrong in ("Command Mode · local recipes (not AI)", "Command Mode - local recipes (not Al)",
                      "Command Mode", "Command Mode local", "Command Mode local scripted recipe"):
            partial=[{**r,"text":wrong} if r["text"]==BOARD else r for r in rows]
            self.assertFalse(evidence(partial,"new-task"))
        self.assertTrue(evidence(rows,"new-task"))
        self.assertFalse(evidence(rows+work_rows("Command Mode · local recipes (not AI)"),"new-task"))

    def test_exact_visible_states_and_foreign_or_ambiguous_evidence(self):
        for state,rows in (("directory",self.directory),("nexus",self.nexus),("command",self.command),
                           ("new-task",self.board),("title",self.title),("queue",self.queue)):
            self.assertTrue(evidence(rows,state),state)
            self.assertFalse(evidence(rows[:-1],state),state)
            self.assertFalse(evidence([*rows,*work_rows("Crew Quarters · Local Identities")],state),state)
            self.assertFalse(evidence([*rows,*work_rows("Go to Folder")],state),state)
        for fake in (self.queue+[self.queue[0]], self.queue+[self.queue[-1]],
                     [{**r,"confidence":.64} for r in self.queue],
                     [{**r,"x":.1} if i==2 else r for i,r in enumerate(self.queue)],
                     [{**r,"y":.99} if i==2 else r for i,r in enumerate(self.queue)],
                     [{**r,"text":"DUSK"} if i==2 else r for i,r in enumerate(self.queue)],
                     [{**r,"text":HINT+"Other control"} if i==0 else r for i,r in enumerate(self.queue)],
                     [{**r,"confidence":float("nan")} if i==0 else r for i,r in enumerate(self.queue)]):
            self.assertFalse(evidence(fake,"queue"))
        self.assertFalse(evidence(self.nexus+self.directory,"nexus"))
        self.assertFalse(evidence(self.directory,"queue"))

    def desk(self,rows,*,starts=1,changed=False,front=4321,initial=False):
        sleep=mock.patch("packaged_work_macos_observe.time.sleep")
        sleep.start();self.addCleanup(sleep.stop)
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        lease=Path(tmp.name)/"colony-v1.json.writer"/"owner";lease.parent.mkdir();lease.write_bytes(b"a"*48)
        class Base:
            def __init__(this):
                this.at=f"run {starts}, step {1 if initial else 2}, open the World Directory"
                this.data=Path(tmp.name)
                this.keys=this.interrupted=0
                this.starts=starts
                this.kept=None
                this.window=4321
                this.sent=[]
                this.notices=[]
                this.process=types.SimpleNamespace(pid=4321,poll=lambda:None)
                this.desktop=types.SimpleNamespace(
                    screenshot=lambda pid,path: (path.write_bytes(b"exact capture") and pid==4321),
                    work_vision=lambda _path,_pid: read_passes(),
                    work_picture=lambda path: path.read_bytes(),
                    held=lambda:[],
                    front=lambda:(front,"app"))
            def alive(this): pass
            def need(this,ok,message):
                if not ok: raise AssertionError(message)
            def saved(this): return b"changed" if changed else this.kept
            def beside(this,when): this.notices.append(when)
            def told_again(this,what): this.notices.append(what)
            def send(this,step): this.sent.append(step["name"]);this.keys+=step["times"]
        it=iter(rows)
        def read_passes():
            value=next(it)
            return value if isinstance(value,dict) else {"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":value,"pane":value}
        return work_desk(Base)()

    def test_work_native_observer_uses_dedicated_read_only_script_and_rejects_invalid_output(self):
        valid={"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.directory,"pane":self.directory}
        with mock.patch.object(mac.subprocess,"run",return_value=types.SimpleNamespace(returncode=0,stdout=json.dumps(valid).encode())) as ran:
            self.assertEqual(mac.Mac().work_vision(Path("/tmp/current-screenshot.png"),4321),valid)
            argv=ran.call_args.args[0]
            self.assertEqual(argv[0],"/usr/bin/swift")
            self.assertEqual(Path(argv[1]).name,"observe_work_macos.swift")
            self.assertEqual(argv[2:],["/tmp/current-screenshot.png","4321"])
            self.assertEqual(ran.call_args.kwargs["timeout"],30)
            self.assertFalse(ran.call_args.kwargs["check"])
        for code,out in ((2,b"{}"),(0,b"["),(0,b"[]")):
            with mock.patch.object(mac.subprocess,"run",return_value=types.SimpleNamespace(returncode=code,stdout=out)):
                self.assertIsNone(mac.Mac().work_vision(Path("/tmp/current-screenshot.png"),4321))
        with mock.patch.object(mac.subprocess,"run",side_effect=subprocess.TimeoutExpired("swift",30)):
            self.assertIsNone(mac.Mac().work_vision(Path("/tmp/current-screenshot.png"),4321))

    def test_independent_localized_proof_never_stitches_or_overrides_conflicting_full_frame(self):
        for state,rows in (("directory",self.directory),("command",self.command),
                           ("new-task",self.board),("title",self.title),("queue",self.queue)):
            self.assertTrue(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows,"pane":rows[:-1]},state))
            self.assertTrue(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows[:-1],"pane":rows},state))
            self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows[:-1],"pane":rows[-1:]},state))
            self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows[:-1]+work_rows(HINT+"Other control"),"pane":rows},state))
            for conflict in ("Crew Quarters · Local Identities","Go to Folder","Cancel","Open"):
                self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":work_rows(conflict),"pane":rows},state))
                self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows,"pane":work_rows(conflict)},state))
            self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows+[rows[0]],"pane":rows},state))
            shifted=[{**r,"x":r["x"]+.03} for r in rows]
            self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows,"pane":shifted},state))
            self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows,"pane":[{"text":"","confidence":float("nan"),"x":.6,"y":.6}]},state))
            self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":None,"pane":rows},state))
        self.assertTrue(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.nexus,"pane":[]}, "nexus"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.nexus[:-1],"pane":self.nexus}, "nexus"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.nexus,"pane":self.directory}, "nexus"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.command,"pane":self.directory}, "directory"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.board,"pane":self.queue}, "queue"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":[], "pane":[{**r,"x":.47} for r in self.directory]}, "directory"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":[{**r,"text":"DUSK"} if r["text"]=="dusk" else r for r in self.queue],"pane":self.queue},"queue"))
        diagnostic=observation_summary({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.directory+work_rows("PRIVATE unrelated screenshot text"),"pane":self.directory},"directory")
        self.assertIn(DIRECTORY+":1/1", diagnostic)
        self.assertNotIn("PRIVATE", diagnostic)

    def test_two_actual_layouts_and_fixed_veto_diagnostics(self):
        # Approximate centers from reduced CI screenshots, not actual Vision
        # records. Keep the same exact labels, confidence and order gates.
        centered=[{"text":DIRECTORY,"confidence":.9,"x":.661,"y":.738},
                  {"text":HINT+"Traveler","confidence":.9,"x":.646,"y":.667}]
        filling=[{"text":DIRECTORY,"confidence":.9,"x":.787,"y":.789},
                 {"text":HINT+"Shared Command Mode","confidence":.9,"x":.800,"y":.694},
                 {"text":"Shared Command Mode","confidence":.9,"x":.815,"y":.165}]
        self.assertTrue(observed_state({"crop":{"left":.554,"right":.776,"bottom":.237,"top":.829},"full":[],"pane":centered},"directory"))
        self.assertTrue(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":filling,"pane":filling},"command"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":[],"pane":[centered[0],{**centered[1],"text":"Keyboard focus: Trave"}]},"directory"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":filling,"pane":[{**filling[-1],"y":.13}]},"command"))
        self.assertFalse(observed_state({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":filling,"pane":[{**filling[-1],"x":.99}]},"command"))
        self.assertIn("result=witness-position",observation_summary({"crop":{"left":.60,"right":.99,"bottom":.10,"top":.914},"full":filling,"pane":[{**filling[-1],"y":.13}]},"command"))
        self.assertFalse(observed_state({"crop":{"left":.554,"right":.776,"bottom":.237,"top":.829},"full":centered,"pane":[{**centered[0],"x":.80}]},"directory"))
        self.assertIn("result=focus-contradiction",observation_summary({"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":filling,"pane":[{**filling[1],"text":"Keyboard focus: Other"}]},"command"))
        for crop in (None,{},{"left":.5,"right":.51,"bottom":.2,"top":.8},
                     {"left":.1,"right":.95,"bottom":.2,"top":.8},
                     {"left":float("nan"),"right":.9,"bottom":.2,"top":.8},
                     {"left":.5,"right":.9,"bottom":.8,"top":.2}):
            self.assertFalse(observed_state({"crop":crop,"full":filling,"pane":filling},"command"))
        self.assertFalse(observed_state({"full":filling,"pane":filling},"command"))

    def test_work_native_maximized_geometry_and_veto_diagnostics(self):
        wide={"crop":{"left":.60,"right":.99,"bottom":.10,"top":.914},
              "full":self.directory,"pane":self.directory}
        self.assertTrue(maximized_geometry(wide))
        for crop in (None,{},{"left":.55,"right":.78,"bottom":.23,"top":.83},
                     {"left":.60,"right":.99,"bottom":.4,"top":.9},
                     {"left":.60,"right":float("nan"),"bottom":.1,"top":.9}):
            self.assertFalse(maximized_geometry({**wide,"crop":crop}))
        centered={**wide,"crop":{"left":.554,"right":.776,"bottom":.237,"top":.829}}
        d=self.desk([centered])
        with self.assertRaisesRegex(AssertionError,"maximized owner geometry"):
            d.send({"name":"open Command Mode","key":"Return","times":1})
        self.assertEqual(d.sent,[])
        d=self.desk([centered])
        with self.assertRaisesRegex(AssertionError,"maximized owner geometry"):
            d.send({"name":"open the World Directory","key":"F6","times":1})
        self.assertEqual(d.sent,["open the World Directory"])
        self.assertFalse(d.recovered_directory)
        for label,slug in (("Open","modal-open"),("Cancel","modal-cancel"),
                           ("Crew Quarters · Local Identities","crew-quarters"),(BOARD,"board")):
            foreign={**wide,"full":self.directory+work_rows(label,"PRIVATE unrelated")}
            self.assertFalse(observed_state(foreign,"directory"))
            summary=observation_summary(foreign,"directory")
            self.assertIn("veto="+slug,summary)
            self.assertIn("result=foreign-panel",summary)
            self.assertNotIn("PRIVATE",summary)

    def test_only_work_requests_real_maximized_app_launch(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(mac.subprocess,"Popen") as launch:
            log=Path(tmp)/"app.log"
            mac.Mac().launch("app",{},log)
            self.assertEqual(launch.call_args.args[0],["app","--audio-driver","Dummy"])
            mac.Mac(maximized=True).launch("app",{},log)
            self.assertEqual(launch.call_args.args[0],["app","--audio-driver","Dummy","--maximized"])
        selected=[]
        def carry(_app,word,desktop,_table):
            selected.append((word,desktop.maximized))
        with mock.patch.object(mac.journeys,"carry",carry), mock.patch.object(mac,"refusal",return_value=None), \
                mock.patch.object(mac,"model",lambda _kind:contextlib.nullcontext()), mock.patch.object(sys,"argv",["","app","work","busy","chosen","ride"]):
            mac.main()
        self.assertEqual(selected,[("work",True),("busy",True),("chosen",False),("ride",False)])

    def test_localized_work_proof_allows_only_single_original_action_and_native_scope(self):
        f6={"name":"open the World Directory","key":"F6","times":1}
        d=self.desk([{"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.directory[:-1],"pane":self.directory}]);d.send(f6)
        self.assertEqual(d.sent,[f6["name"]]);self.assertFalse(d.recovered_directory)
        d=self.desk([{"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.nexus[:-1],"pane":self.nexus}])
        with self.assertRaisesRegex(AssertionError,"no navigation or action was repeated"):d.send(f6)
        self.assertEqual(d.sent,[f6["name"]])
        d=self.desk([{"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.nexus,"pane":self.directory}])
        with self.assertRaisesRegex(AssertionError,"no navigation or action was repeated"):d.send(f6)
        self.assertEqual(d.sent,[f6["name"]])
        for step,rows in (({"name":"queue the task","key":"Return","times":1},self.queue),
                          ({"name":"type the title","key":"type","times":4},self.title)):
            mixed={"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows[:-1],"pane":rows}
            d=self.desk([mixed]);d.send(step);self.assertEqual(d.sent,[step["name"]])
            for kwargs in ({"changed":True},{"front":1111}):
                d=self.desk([mixed],**kwargs)
                with self.assertRaises(AssertionError):d.send(step)
                self.assertEqual(d.sent,[])
            d=self.desk([{"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":rows[:-1],"pane":rows[-1:]}])
            with self.assertRaises(AssertionError):d.send(step)
            self.assertEqual(d.sent,[])

    def test_one_safe_f6_after_exact_unmodified_nexus_only(self):
        step={"name":"open the World Directory","key":"F6","times":1}
        for run in (1,2):
            normal=self.desk([self.nexus,self.directory],starts=run,initial=True);normal.send(step)
            self.assertEqual(normal.sent,[step["name"]])
            recovered=self.desk([self.nexus,self.nexus,self.directory],starts=run,initial=True);recovered.send(step)
            self.assertEqual(recovered.sent,[step["name"]]*2)
            self.assertTrue(recovered.recovered_directory)
            self.assertEqual(len(recovered.notices),2)
            with self.assertRaisesRegex(AssertionError,"already used this launch"):recovered.send(step)
            self.assertEqual(recovered.sent,[step["name"]]*2)
        for rows in ([self.nexus[:-1]],[self.nexus,self.nexus[:-1]],
                     [self.nexus,work_rows("Crew Quarters · Local Identities")],
                     [self.nexus,{"crop":{"left":.498,"right":.902,"bottom":.148,"top":.902},"full":self.nexus,"pane":self.directory}]):
            d=self.desk(rows,initial=True)
            with self.assertRaises(AssertionError): d.send(step)
            self.assertLessEqual(len(d.sent),1)
        for kwargs in ({"changed":True},{"front":999}):
            d=self.desk([self.nexus],initial=True,**kwargs)
            with self.assertRaises(AssertionError):d.send(step)
            self.assertEqual(d.sent,[])
        for run in (1,2,3):
            d=self.desk([self.nexus],starts=run)
            with self.assertRaisesRegex(AssertionError,"no navigation or action was repeated"):d.send(step)
            self.assertEqual(d.sent,[step["name"]])
        failed=self.desk([self.nexus,self.nexus,self.nexus],initial=True)
        with self.assertRaisesRegex(AssertionError,"additional non-saving F6"): failed.send(step)
        self.assertEqual(failed.sent,[step["name"]]*2)

    def test_initial_recovery_requires_distinct_process_profile_and_lease(self):
        step={"name":"open the World Directory","key":"F6","times":1}
        for field in ("process","pid","keys","interrupted","profile","kept","held","lease","lease-aba"):
            d=self.desk([self.nexus,self.nexus,self.directory],initial=True)
            old=d.desktop.work_vision
            def mutate(path,pid):
                result=old(path,pid)
                if d.sent:
                    if field=="process":d.process=types.SimpleNamespace(pid=4321,poll=lambda:None)
                    elif field=="pid":d.process.pid=999
                    elif field=="keys":d.keys+=1
                    elif field=="interrupted":d.interrupted+=1
                    elif field=="profile":d.saved=lambda:b"changed"
                    elif field=="kept":d.kept=b"changed"
                    elif field=="held":d.desktop.held=lambda:["Shift"]
                    else:
                        lease=next(d.data.rglob("owner"))
                        if field=="lease":lease.write_bytes(b"b"*48)
                        else:lease.unlink();lease.write_bytes(b"a"*48)
                return result
            d.desktop.work_vision=mutate
            with self.assertRaises(AssertionError,msg=field):d.send(step)
            self.assertEqual(d.sent,[step["name"]],field)
        for extra in ({"times":True},{"times":2},{"saves":"queue"},{"reports":1},{"key":"Return"}):
            d=self.desk([],initial=True)
            with self.assertRaises(AssertionError):d.send({**step,**extra})
            self.assertEqual(d.sent,[])
        d=self.desk([self.nexus,self.nexus,self.directory]*2,initial=True)
        d.send(step)
        d.starts=2;d.at="run 2, step 1, open the World Directory"
        with self.assertRaisesRegex(AssertionError,"already used this launch"):d.send(step)
        d.process=types.SimpleNamespace(pid=4322,poll=lambda:None);d.window=4322
        d.desktop.front=lambda:(4322,"app")
        d.desktop.screenshot=lambda pid,path:(path.write_bytes(b"exact") and pid==4322)
        d.send(step)
        self.assertEqual(d.sent,[step["name"]]*4)

    def test_owner_lease_exact_bounded_token_and_nexus_position(self):
        d=self.desk([])
        lease=next(d.data.rglob("owner"))
        original=owner_lease(d);self.assertIsNotNone(original)
        self.assertEqual(owner_lease(d),original)
        for value in (b"a"*47,b"a"*49,b"z"*48):
            lease.write_bytes(value);self.assertIsNone(owner_lease(d))
        lease.write_bytes(b"a"*48);self.assertNotEqual(owner_lease(d),original)
        other=lease.with_name("other");other.write_bytes(b"a"*48);lease.unlink();lease.symlink_to(other)
        self.assertIsNone(owner_lease(d))
        crop={"left":.498,"right":.902,"bottom":.148,"top":.902}
        before={"crop":crop,"full":self.nexus,"pane":self.nexus}
        self.assertTrue(same_initial_nexus(before,before))
        shifted=[{**item,"x":item["x"]+.04} for item in self.nexus]
        self.assertFalse(same_initial_nexus(before,{**before,"full":shifted,"pane":shifted}))
        self.assertFalse(same_initial_nexus(before,{**before,"crop":{**crop,"right":.91}}))

    def test_f6_settles_before_one_capture_and_keeps_exact_veto_frame(self):
        step={"name":"open the World Directory","key":"F6","times":1}
        # A single Nexus comfort hit cannot prove the complete unchanged
        # Nexus; a later directory frame must never be observed/replayed.
        d=self.desk([work_rows("Comfort and display"),self.directory])
        order=[]
        orig=d.desktop.screenshot
        d.desktop.screenshot=lambda pid,path: (order.append("capture"),orig(pid,path))[1]
        original_observe=d.desktop.work_vision
        d.desktop.work_vision=lambda path,pid: (order.append("ocr"),original_observe(path,pid))[1]
        original_picture=d.desktop.work_picture
        d.desktop.work_picture=lambda path:(order.append("same-frame-reduction"),original_picture(path))[1]
        with mock.patch("packaged_work_macos_observe.time.sleep",side_effect=lambda seconds:order.append(("settle",seconds))):
            with self.assertRaisesRegex(AssertionError,"no navigation or action was repeated"):d.send(step)
        self.assertEqual(d.sent,[step["name"]])
        self.assertEqual(order,[("settle",1.5),"capture","ocr","same-frame-reduction"])
        self.assertEqual(d._ocr_picture,b"exact capture")
        with contextlib.redirect_stdout(io.StringIO()) as out:
            d.picture()
        self.assertIn("exact-ocr-frame",out.getvalue())
        self.assertIn(base64.b64encode(b"exact capture").decode(),out.getvalue())
        self.assertEqual(order,[("settle",1.5),"capture","ocr","same-frame-reduction"])

    def test_f6_settle_refuses_foreground_held_or_profile_change_before_capture(self):
        step={"name":"open the World Directory","key":"F6","times":1}
        for mutation in ("foreground","held","profile"):
            d=self.desk([self.directory])
            def change(_seconds):
                if mutation=="foreground": d.desktop.front=lambda:(999,"other")
                elif mutation=="held": d.desktop.held=lambda:["Shift"]
                else: d.saved=lambda:b"changed"
            d.desktop.screenshot=mock.Mock(side_effect=AssertionError("must not capture"))
            with mock.patch("packaged_work_macos_observe.time.sleep",side_effect=change):
                with self.assertRaises(AssertionError):d.send(step)
            self.assertEqual(d.sent,[step["name"]])
            d.desktop.screenshot.assert_not_called()

    def test_legacy_f6_recovery_guard_failure_does_not_reuse_prior_ocr_frame(self):
        step={"name":"open the World Directory","key":"F6","times":1}
        d=self.desk([self.nexus,self.nexus,self.directory],initial=True)
        original_capture=d.desktop.screenshot
        d.desktop.screenshot=mock.Mock(side_effect=original_capture)
        waits=[]
        def change(seconds):
            waits.append(seconds)
            if len(waits)==3:
                d.desktop.front=lambda:(999,"other")
        with mock.patch("packaged_work_macos_observe.time.sleep",side_effect=change):
            with self.assertRaisesRegex(AssertionError,"foreground or launched PID changed"):
                d.send(step)
        self.assertTrue(d.recovered_directory)
        self.assertEqual(d.sent,[step["name"]]*2)
        self.assertEqual(waits,[1.5,1.5,1.5])
        self.assertEqual(d.desktop.screenshot.call_count,2)
        self.assertFalse(d._ocr_failure)
        self.assertIsNone(d._ocr_picture)

    def test_no_return_or_typed_title_on_unverified_focus(self):
        guarded=(("open Command Mode","Return",self.command),("open Command Mode again","Return",self.command),
                 ("open the task form","Return",self.board),("type the title","type",self.title),
                 ("queue the task","Return",self.queue))
        for name,key,rows in guarded:
            step={"name":name,"key":key,"times":1}
            d=self.desk([rows]);d.send(step);self.assertEqual(d.sent,[name])
            for wrong in (self.nexus,rows[:-1],work_rows("Crew Quarters · Local Identities")):
                d=self.desk([wrong])
                with self.assertRaisesRegex(AssertionError,"No action was sent"): d.send(step)
                self.assertEqual(d.sent,[])
        d=self.desk([self.queue],changed=True)
        with self.assertRaisesRegex(AssertionError,"profile changed"):d.send({"name":"queue the task","key":"Return","times":1})
        self.assertEqual(d.sent,[])


class BusyObservationTests(unittest.TestCase):
    def rows(self, state):
        from packaged_busy_macos_observe import STATES
        from packaged_work_macos_observe import REQUIRED
        labels = STATES[state] if state in STATES else REQUIRED[state]
        return [{"text":label,"confidence":.9,"x":.72,"y":.85-i*.075} for i,label in enumerate(labels)]

    def observation(self,state):
        rows=self.rows(state)
        return {"crop":{"left":.55,"right":.95,"bottom":.08,"top":.98},"full":rows,"pane":rows}

    def test_exact_busy_checkpoints_require_complete_current_route_and_focus(self):
        from packaged_busy_macos_observe import busy_proof, STATES
        for state in ("directory", "nexus", *STATES):
            actual=self.observation(state)
            self.assertTrue(busy_proof(actual,state),state)
            a=actual["full"]
            self.assertFalse(busy_proof({**actual,"full":a[:-1],"pane":a[-1:]},state),state)
            self.assertFalse(busy_proof({**actual,"pane":[*a,{**a[0],"text":"Open"}]},state),state)
            # Every exact Nexus picker, heading and control is unique.
            self.assertFalse(busy_proof({**actual,"pane":[*a,a[-1] if state=="nexus" else a[0]]},state),state)
            weak=[{**row,"confidence":.5} for row in a]
            self.assertFalse(busy_proof({**actual,"full":weak,"pane":weak},state),state)
        hire=self.observation("hire")
        for wrong in ("Reports to June", "Reports to Moss", "Reports to", "Keyboard focus: Other control", "Wren"):
            self.assertFalse(busy_proof({**hire,"pane":[*hire["pane"],{"text":wrong,"confidence":.9,"x":.72,"y":.22}]},"hire"))
        for state,selected in (("hire","Reports to Kit"),("lead","Reports to June"),("lead-chosen","Reports to Kit")):
            actual=self.observation(state)
            changed=[{**r,"text":"Reports to Moss"} if r["text"]==selected else r for r in actual["pane"]]
            self.assertFalse(busy_proof({**actual,"pane":changed},state),state)
            self.assertFalse(busy_proof({**actual,"full":[*actual["full"],{"text":"Reports to Moss","confidence":.6,"x":.72,"y":.22}]},state),state)
        self.assertFalse(busy_proof({**hire,"crop":{"left":.65,"right":.75,"bottom":.4,"top":.7}},"hire"))

    def test_busy_driver_never_replays_or_hires_after_unverified_route(self):
        from packaged_busy_macos_observe import busy_desk, STEPS
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        lease=Path(tmp.name)/"colony-v1.json.writer"/"owner";lease.parent.mkdir();lease.write_bytes(b"a"*48)
        class Original:
            def __init__(this):
                this.starts=1;this.window=123;this.kept=None;this.sent=[];this.keys=this.interrupted=0;this.data=Path(tmp.name)
                this.process=types.SimpleNamespace(pid=123,poll=lambda:None)
                this.desktop=types.SimpleNamespace(front=lambda:(123,"app"),held=lambda:[],
                    screenshot=lambda _pid,path:bool(path.write_bytes(b"same-frame")),
                    work_vision=lambda _path,_pid:next(this.observations),
                    work_picture=lambda path:path.read_bytes())
            def alive(this): pass
            def saved(this): return this.kept
            def need(this,ok,message):
                if not ok:raise AssertionError(message)
            def send(this,step):this.sent.append(step["name"]);this.keys+=step.get("times",1)
        with mock.patch("packaged_busy_macos_observe.time.sleep"):
            for number,(name,state) in enumerate(STEPS,1):
                if state is None:continue
                rows=self.observation(state)
                desk=busy_desk(Original)()
                desk.at=f"run 1, step {number}, {name}"
                exact_step={"name":name,"key":"F6","times":1} if number==1 else {"name":name}
                desk.observations=iter([rows,self.observation("directory")] if number==1 else [rows])
                desk.send(exact_step)
                self.assertEqual(desk.sent,[name])
                desk=busy_desk(Original)()
                desk.at=f"run 1, step {number}, {name}"
                rows={**rows,"full":[],"pane":[]}
                desk.observations=iter([rows])
                with self.assertRaisesRegex(AssertionError,"No action was sent"):
                    desk.send(exact_step)
                self.assertEqual(desk.sent,[])
                self.assertEqual(desk._busy_picture,b"same-frame")
            name=STEPS[12][0];rows=self.observation("hire")
            desk=busy_desk(Original)();desk.at=f"run 1, step 13, {name}"
            desk.saved=lambda:b"changed"
            with self.assertRaisesRegex(AssertionError,"profile changed"):
                desk.send({"name":name})
            self.assertEqual(desk.sent,[])


class Process:
    pid = 4321

    def __init__(self):
        self.code = None

    def poll(self):
        return self.code

    def wait(self, timeout=None):
        if self.code is None:
            raise subprocess.TimeoutExpired("LiminalOS", timeout)
        return self.code

    def kill(self):
        self.code = -9


class Events:
    """System Events and one made-up app that keeps what is typed when Return is pressed. `fault` names what goes wrong."""

    def __init__(self, fault=""):
        self.fault, self.front, self.pressed, self.typed, self.starts = fault, Process.pid, [], "", 0
        self.process = self.home = None
        self.quits = {"deaf to one quit": 1, "deaf to every quit": 99, "asks at the quit": 1, "keeps the keyboard": 1}.get(fault, 0)  # How many times Command+Q is lost.
        self.stays = {"asks at the quit": 3, "keeps the keyboard": 10 ** 9}.get(fault, 0)  # How often the app does not come to the front once a quit was lost.
        self.asks = self.asks_of = 0
        self.waited = []  # How long each question for the app's windows was given.

    def launch(self, _command, env, stdout, **_):
        self.starts += 1
        self.home, self.process, self.typed = Path(env["HOME"]), Process(), ""
        assert env["CFFIXED_USER_HOME"] == env["HOME"], env["HOME"]
        lease = self.home / WHERE / (work.PROFILE + ".writer")
        lease.mkdir(parents=True, exist_ok=True)
        (lease / "owner").write_text("4321", encoding="utf-8")
        stdout.write({"error": b"ERROR: made up\n", "error long ago": b"ERROR: made up\n" + b"started\n" * 500}.get(self.fault, b"started\n"))
        return self.process

    def __call__(self, *lines, patience=30):
        text = "\n".join(lines)
        if "set frontmost" in text and self.front == 1 and self.stays:
            self.stays -= 1
            return 0, "", ""
        if "set frontmost" in text:
            self.front = 1 if self.fault == "covered" else Process.pid
            return 0, "", ""
        if "get name of every window" in text:
            self.waited.append(patience)
            if self.fault == "mute" or self.fault == "deaf" and len(self.waited) < 3:
                return 124, "", f"osascript gave no answer in {patience} seconds."
            if 'process "Finder"' in text:
                self.waited.pop()
                return 0, "", ""
            if self.fault == "barred" or self.starts == {"shy": 2, "shy at first": 1}.get(self.fault) or self.fault == "shy in passing" and self.starts == 2 and self.asked(3):
                return 1, "", "execution error: osascript is not allowed assistive access. (-1728)"
            return 0, "LIMINAL OS Godot", ""
        if "set frontProcess" in text:
            return 0, f"{self.front} app", ""
        for line in lines:
            guard = re.search(r"is not (\d+) then error \"(.+)\"", line)
            if guard and self.front != int(guard[1]):
                return 1, "", "execution error: " + guard[2] + " (-2700)"
            if line.startswith("key code "):
                if self.fault == "refused":
                    return 1, "", "osascript is not allowed to send keystrokes."
                self.key(line)
        return 0, str(self.front), ""

    def asked(self, times):
        """Whether the app now running has been asked for its windows no more than so many times."""
        self.asks = self.asks + 1 if self.asks_of == self.starts else 1
        self.asks_of = self.starts
        return self.asks <= times

    def key(self, line):
        self.pressed.append(line)
        place = int(line.split()[2])
        if line == keys.QUIT and self.quits:
            self.quits, self.front = self.quits - 1, 1 if self.stays else self.front
        elif line == keys.QUIT:
            lease = self.home / WHERE / (work.PROFILE + ".writer")
            (lease / "owner").unlink()
            lease.rmdir()
            self.process.code = 0
        elif place in LETTERS:
            self.typed += LETTERS[place]
            if self.fault in ("moves", "covered") and self.typed == "a":
                self.front, self.fault = 1, "" if self.fault == "moves" else self.fault
        elif place == 48 and self.fault == "leaves":
            self.front = 1
        elif place == 97 and self.fault == "asks":
            self.front, self.fault = 1, ""
        elif place == 36 and self.fault == "swallows":
            self.front, self.fault = 1, ""
        elif place == 36:
            profile = self.home / WHERE / work.PROFILE
            if not profile.exists():
                value = {"name": self.typed, "count": 0}
            else:
                value = json.loads(profile.read_bytes())
                value["count"] += 1
            profile.write_bytes(json.dumps(value).encode())
            if self.fault == "strays":
                (self.home / "Documents").mkdir()
                (self.home / "Documents" / work.PROFILE).write_bytes(b"{}")


class Naming(mac.Desk):
    """A desk some step of which would ask for the app's windows by name."""
    named = True


def carried(fault="", drawn=((None, 1100, 740),), said=None, kind=mac.Desk):
    events, said = Events(fault), said or io.StringIO()
    mac.Mac.agreed = False
    table = {"tiny": (made_up.RULE, 2, lambda _desk, end: {"count": end["count"]}, kind, ("first", "restart", ""))}
    with contextlib.redirect_stdout(said), mock.patch.object(keys, "osascript", events), mock.patch.object(keys, "held_now", lambda: []), \
            mock.patch.object(keys, "screen", lambda _path: False), mock.patch.object(keys, "drawn", lambda _pid: list(drawn)), mock.patch.object(mac.subprocess, "Popen", events.launch):
        line = journeys.carry("LiminalOS", "tiny", mac.Mac(), table)
    return line, events, said.getvalue()


class PastedBoard(unittest.TestCase):
    def test_paste_observes_board_on_both_sides_without_replaying(self):
        for after in (mac.pasted.pasted.BODY, ""):
            trace = []
            desk = object.__new__(mac.Desk)
            desk.word, desk.window, desk.rule, desk.gap = "pasted", 5, None, 0
            desk.keys, desk.starts, desk.sent = 0, 1, []
            desk.alive = lambda: None
            desk.back_in_front = lambda *_: None
            desk.presses = lambda *_: [mac.rooms.PASTE]
            desk.desktop = types.SimpleNamespace(
                held=lambda: [], press=lambda _window, commands, _gap: (trace.extend(commands) or 5, 1, ""),
            )
            def need(ok, message):
                if not ok:
                    raise AssertionError(message)
            desk.need = need
            board = iter([mac.pasted.pasted.BODY, after])
            def read():
                trace.append("board")
                return next(board)
            with mock.patch.object(mac.clipboard.MacDesk, "text", side_effect=read):
                if after:
                    desk.send({"name": "paste", "key": "ctrl+v", "times": 1})
                else:
                    with self.assertRaisesRegex(AssertionError, r"after Command\+V"):
                        desk.send({"name": "paste", "key": "ctrl+v", "times": 1})
            self.assertEqual(trace, ["board", mac.PASTE, "board"])


class Keys(unittest.TestCase):
    def test_every_key_of_every_journey_has_its_place_on_a_mac(self):
        for word, (rule, _saves, _told, kind, _parts) in mac.JOURNEYS.items():
            for step in rule.FIXTURE["first"] + rule.FIXTURE["restart"]:
                for events in kind.presses(rule, step):
                    self.assertRegex(mac.command(events), r"^key code \d+( using \{(shift|command) down\})?$", (word, step["name"]))

    def test_named_keys_are_those_the_lights_rehearsal_presses(self):
        for name in keys.KEYS:
            self.assertEqual(mac.command(windows.presses(name)), keys.press(name), name)
        self.assertEqual(mac.command(windows.presses("shift+Tab")), keys.press("shift+Tab"))

    def test_letters_and_digits_are_in_their_places(self):
        # In the order of Apple's own list of virtual key codes; a full stop stands for a key no journey uses.
        for place, name in enumerate("asdfhgzxcv.bqweryt123465.97.80.ou.ip.lj.k....nm"):
            if name != ".":
                code = ord(name.upper())
                self.assertEqual(mac.command([(code, False), (code, True)]), f"key code {place}")
        for code, place in ((0xBC, 43), (0xBD, 27), (0xBE, 47), (0xBF, 44), (0xDC, 42)):  # Comma, minus, full stop, slash and backslash, on that same list.
            self.assertEqual(mac.command([(code, False), (code, True)]), f"key code {place}")
        self.assertEqual(len(set(mac.PLACES.values())), len(mac.PLACES))

    def test_end_asks_for_the_end_of_the_line_and_the_leaving_key_holds_control(self):
        self.assertEqual(mac.command(windows.presses("End")), "key code 124 using {command down}")
        self.assertEqual(mac.command(mac.traveler.LEAVE), "key code 46 using {control down}")
        self.assertEqual(mac.command(mac.rooms.PASTE), "key code 9 using {command down}")

    def test_a_key_without_a_place_is_refused(self):
        for events in ([(0x70, False), (0x70, True)], [(0x12, False), (0x41, False), (0x41, True), (0x12, True)], [(0x10, False), (0x23, False), (0x23, True), (0x10, True)]):
            with self.assertRaises(ValueError):
                mac.command(events)

    def test_the_app_is_looked_for_before_every_press_and_after_the_last(self):
        lines = mac.script(7, ["key code 48", "key code 36"], 0.1)
        self.assertEqual([line.split(" (")[0] if "(" in line else line for line in lines],
                         ['tell application "System Events"', "if", "key code 48", "delay 0.1", "if", "key code 36", "delay 0.1",
                          "return unix id of first process whose frontmost is true", "end tell"])
        self.assertTrue(lines[1].endswith('is not 7 then error "LIMINAL_NOT_FRONT 0"') and lines[4].endswith('is not 7 then error "LIMINAL_NOT_FRONT 1"'))
        with self.assertRaises(ValueError):
            mac.script("1 then", ["key code 48"], 0.1)


class Table(unittest.TestCase):
    def test_every_windows_journey_is_here_with_its_own_rule(self):
        self.assertEqual(list(mac.JOURNEYS), ["chosen", "several", "folder", "wide", "full", "sought", "brought", "rooms", "work", "somnia", "afterhours", "crew", "staff", "poolnet", "ride",
                                               "traveler", "handoff", "busy", "silent", "evidence", "story", "lab", "factions", "case", "guides",
                                               "nights", "flows", "life", "wings", "teams", "costs", "pasted"])
        for module in (journeys, mac.clock, mac.traveler, mac.handoff, mac.busy, mac.silent, mac.evidence, mac.chosen, mac.several, mac.folder, mac.wide, mac.full, mac.sought, mac.brought, mac.rooms, mac.story, mac.lab, mac.factions, mac.case, mac.guides, mac.nights, mac.flows, mac.life, mac.wings, mac.teams, mac.costs, mac.pasted):
            for word, (rule, saves, told, *_own) in module.JOURNEYS.items():
                self.assertEqual(mac.JOURNEYS[word][:3], (rule, saves, told), word)

    def test_the_hosted_check_runs_every_unit_test_file(self):
        """Four files of journeys were once run only by hand."""
        workflows = Path(__file__).resolve().parents[3] / ".github" / "workflows"
        named = "\n".join(path.read_text(encoding="utf-8") for path in workflows.glob("*.yml"))
        self.assertEqual([path.name for path in sorted(Path(__file__).resolve().parent.glob("test_*.py")) if f" {path.name}\n" not in named], [])

    def test_a_desk_keeps_its_own_way_with_a_step_and_has_a_macs_keys_and_folders(self):
        for word, (_rule, _saves, _told, kind, _parts) in mac.JOURNEYS.items():
            order = kind.__mro__
            self.assertLess(order.index(mac.Desk), order.index(journeys.Desk), word)
            self.assertEqual((kind.system, kind.folders, kind.beside), ("MACOS", mac.Desk.folders, mac.Desk.beside), word)
        self.assertIs(mac.JOURNEYS["work"][3].__mro__[1], mac.Desk)
        self.assertIsNot(mac.JOURNEYS["work"][3], mac.Desk)
        self.assertTrue(issubclass(mac.JOURNEYS["evidence"][3], mac.evidence.Archive))

    def test_only_the_journeys_with_a_model_get_a_stand_in(self):
        with_one = [word for word, row in mac.JOURNEYS.items() if issubclass(row[3], mac.traveler.Quarters)]
        self.assertEqual(with_one, ["traveler", "handoff", "busy", "silent"])
        for word in ("work", *with_one):
            kind, stand_in = mac.JOURNEYS[word][3], mock.Mock()
            with mock.patch.object(mac, "StandIn", return_value=stand_in), mac.model(kind):
                calls = [call[0] for call in stand_in.method_calls]
                self.assertEqual(calls, {"work": [], "silent": ["alone"]}.get(word, ["start"]), word)
                self.assertTrue(word == "work" or kind.model is stand_in)
            self.assertEqual(stand_in.stop.called, word != "work")

    def test_it_only_starts_on_a_disposable_mac_whose_clock_is_utc(self):
        app = [__file__]
        self.assertIsNone(mac.refusal("darwin", "1", app, 0, mac.JOURNEYS))
        self.assertIsNone(mac.refusal("darwin", "1", [*app, "ride", "work"], 0, mac.JOURNEYS))
        for system, switch, arguments, offset in (("linux", "1", app, 0), ("darwin", None, app, 0), ("darwin", "1", [], 0), ("darwin", "1", ["missing"], 0),
                                                  ("darwin", "1", [*app, "copy"], 0), ("darwin", "1", [*app, "work", "work"], 0), ("darwin", "1", app, -21600)):
            self.assertTrue(mac.refusal(system, switch, arguments, offset, mac.JOURNEYS), (system, switch, arguments, offset))


class Patience(unittest.TestCase):
    def test_a_starting_app_can_be_asked_for_several_times(self):
        """Two questions of half a minute once used up the minute an app had."""
        self.assertEqual(mac.Desk.opening, 90)
        self.assertGreaterEqual(mac.Desk.opening // mac.ANSWER, 9)
        for word, row in mac.JOURNEYS.items():
            self.assertEqual(row[3].opening, mac.Desk.opening, word)

    def test_a_question_is_given_up_on_after_the_time_it_was_given(self):
        given = []

        def run(_command, timeout, **_):
            given.append(timeout)
            raise keys.subprocess.TimeoutExpired("osascript", timeout)
        with mock.patch.object(keys.subprocess, "run", run):
            self.assertEqual(keys.windows_of(7, 10), (None, "osascript gave no answer in 10 seconds."))
            self.assertEqual(keys.windows_of(7), (None, "osascript gave no answer in 30 seconds."))
        self.assertEqual(given, [10, 30])


class Carried(unittest.TestCase):
    def setUp(self):
        quick = {"gap": 0, "quiet": 0, "patience": 0.3, "settle": 0, "opening": 0.5, "closing": 0.1, "refusing": 0.1, "turn": 0, "absent": 0.3}
        for name, value in quick.items():
            for kind in [desk for desk in (journeys.Desk, mac.Desk) if name in vars(desk)]:
                patch = mock.patch.object(kind, name, value)
                patch.start()
                self.addCleanup(patch.stop)

    def test_a_starting_app_is_asked_for_again_when_the_desktop_does_not_answer(self):
        clean, deaf = carried(), carried("deaf")
        self.assertEqual((deaf[0]["keys"], deaf[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[1].waited, deaf[1].waited), ([mac.ANSWER] * 3, [mac.ANSWER] * 5))

    def test_an_app_whose_window_is_never_told_of_stops_the_run_with_the_reason(self):
        with self.assertRaisesRegex(AssertionError, r"showed no window .* Lease: True\. The desktop said: 'osascript gave no answer in 10 seconds\.'"):
            carried("mute")

    def test_a_window_macos_will_not_name_is_found_by_what_draws_it(self):
        clean, shy = carried(), carried("shy")
        self.assertEqual((shy[0]["keys"], shy[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[2].count("PACKAGED_JOURNEYS_WINDOWS "), clean[2].count("WINDOW_REFUSED")), (1, 0))
        self.assertEqual(shy[2].count("PACKAGED_JOURNEYS_WINDOW_REFUSED "), 1)
        self.assertIn('"of_another_app": [0, "", ""]', shy[2])
        self.assertEqual(carried("shy", drawn=((None, 30, 22), ("LIMINAL OS Godot", 1100, 740)))[0]["keys"], clean[0]["keys"])

    def test_first_refusal_requires_exact_titled_drawn_window_and_native_front_process(self):
        clean=carried()
        cold=carried("barred", drawn=(("LIMINAL OS Godot",1060,708),))
        self.assertEqual((cold[0]["keys"],cold[1].pressed),(clean[0]["keys"],clean[1].pressed))
        self.assertIn('"cold_named_front": true',cold[2])
        self.assertFalse(mac.Mac.agreed)  # Never calibrate nameless fallback from refusal alone.
        self.addCleanup(setattr,mac.Mac,"agreed",False)
        for drawn,front,good in [
            ([("LIMINAL OS Godot",1060,708)],Process.pid,True),
            ([("LIMINAL OS Godot",1060,708)],1,False),
            ([("LIMINAL OS Godot",1060,708)],None,False),
            ([(None,1060,708)],Process.pid,False),
            ([("Other LIMINAL OS Godot",1060,708)],Process.pid,False),
            ([("LIMINAL OS Godot",1060,22)],Process.pid,False),
        ]:
            mac.Mac.agreed=False
            with self.subTest((drawn,front)),mock.patch.object(keys,"windows_of",return_value=(None,"is not allowed assistive access")),mock.patch.object(keys,"drawn",return_value=drawn) as observation,mock.patch.object(keys,"front",return_value=(front,"app")),mock.patch.object(keys,"osascript",return_value=(0,"","")),contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(mac.Mac().window(Process()),Process.pid if good else None)
                observation.assert_called_once_with(Process.pid)
                self.assertFalse(mac.Mac.agreed)
        dead=Process()
        dead.code=0
        with mock.patch.object(keys,"windows_of",return_value=(None,"is not allowed assistive access")),mock.patch.object(keys,"drawn",return_value=[("LIMINAL OS Godot",1060,708)]),mock.patch.object(keys,"front",return_value=(Process.pid,"app")):
            self.assertIsNone(mac.Mac().window(dead))

    def test_an_app_macos_will_not_name_a_window_of_is_started_once_more_where_a_name_is_needed(self):
        clean = carried()
        for fault, kind, run in (("shy at first", mac.Desk, 1), ("shy at first", Naming, 1), ("shy", Naming, 2)):
            with self.subTest(fault, kind=kind.__name__):
                line, events, said = carried(fault, kind=kind)
                self.assertEqual((line["starts"], line["keys"], line["saves"], line["count"]), (3, clean[0]["keys"], 2, 1))
                self.assertEqual((events.starts, events.pressed.count(keys.QUIT)), (4, 4))  # Each of the four was quit.
                self.assertEqual([press for press in events.pressed if press != keys.QUIT], [press for press in clean[1].pressed if press != keys.QUIT])
                self.assertEqual([line.split(": ")[0] for line in said.splitlines() if "STARTED_AGAIN" in line], [f"PACKAGED_JOURNEY_STARTED_AGAIN tiny, run {run}, starting"])

    def test_an_app_is_not_started_again_for_less(self):
        # Refused in passing; refused where no step needs a name and one was named before; not refused at all.
        for fault, kind in (("shy in passing", Naming), ("shy", mac.Desk), ("", Naming)):
            with self.subTest(fault, kind=kind.__name__):
                _line, events, said = carried(fault, kind=kind)
                self.assertEqual((events.starts, said.count("STARTED_AGAIN")), (3, 0))

    def test_an_app_refused_twice_or_not_on_the_screen_stops_the_run(self):
        for fault, drawn, launches in (("barred", ((None, 1100, 740),), 2), ("barred", (), 1), ("barred", (("Problem Reporter", 1100, 740),), 1), ("mute", ((None, 1100, 740),), 1)):
            events, said = [], io.StringIO()
            launch = Events.launch
            with self.subTest((fault, drawn)), mock.patch.object(Events, "launch", lambda self, *a, **k: (events.append(1), launch(self, *a, **k))[1]), \
                    contextlib.redirect_stdout(said), self.assertRaisesRegex(AssertionError, "tiny, run 1, starting: The packaged app showed no window"):
                carried(fault, drawn, said=said)
            self.assertEqual((len(events), said.getvalue().count("STARTED_AGAIN")), (launches, launches - 1), (fault, drawn))

    def test_an_app_without_its_lease_or_already_over_is_not_started_again(self):
        for leased, code in ((False, None), (True, 0), (True, -11)):
            desk = object.__new__(mac.Desk)
            desk.desktop, desk.leased = types.SimpleNamespace(why="osascript is not allowed assistive access"), lambda leased=leased: leased
            launches = []

            def launched(desk):
                launches.append(1)
                desk.window, desk.process = None, types.SimpleNamespace(poll=lambda: code, pid=7)
            with self.subTest((leased, code)), mock.patch.object(journeys.Desk, "launched", launched), mock.patch.object(keys, "drawn", return_value=[("LIMINAL OS Godot", 1100, 740)]):
                desk.launched()
            self.assertEqual(launches, [1])

    def test_only_the_journeys_with_a_chooser_need_the_windows_named(self):
        self.assertEqual({word for word, row in mac.JOURNEYS.items() if row[3].named},
                         {word for word, row in mac.JOURNEYS.items() if issubclass(row[3], mac.Chooser)})
        self.assertIn("chosen", [word for word, row in mac.JOURNEYS.items() if row[3].named])

    def test_what_draws_the_windows_is_not_believed_for_less(self):
        # Refused from the first start; no window drawn; only a small one; a large one under another title.
        for fault, drawn in (("barred", ((None, 1100, 740),)), ("shy", ()), ("shy", ((None, 1100, 22),)), ("shy", ((None, 22, 740),)), ("shy", (("Problem Reporter", 1100, 740),))):
            with self.subTest((fault, drawn)), self.assertRaisesRegex(AssertionError, "showed no window .* not allowed assistive access"):
                carried(fault, drawn)

    def test_once_believed_it_must_still_show_the_apps_own_window(self):
        self.addCleanup(setattr, mac.Mac, "agreed", False)
        for named, drawn, good in (((1, "", "is not allowed assistive access"), [("LIMINAL OS Godot", 1100, 740)], True),
                                   ((1, "", "is not allowed assistive access"), [("Problem Reporter", 1100, 740)], False),
                                   ((0, "LIMINAL OS Godot", ""), [], True), ((0, "Problem Reporter", ""), [("LIMINAL OS Godot", 1100, 740)], False)):
            mac.Mac.agreed = True
            with mock.patch.object(keys, "osascript", lambda *_lines, patience, named=named: named), \
                    mock.patch.object(keys, "drawn", return_value=drawn), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(mac.Mac().window(Process()), Process.pid if good else None, (named, drawn))

    def test_an_app_that_only_went_unanswered_is_not_taken_from_what_draws_it(self):
        mac.Mac.agreed = True
        self.addCleanup(setattr, mac.Mac, "agreed", False)
        with mock.patch.object(keys, "osascript", lambda *_lines, patience: (124, "", "osascript gave no answer in 10 seconds.")), mock.patch.object(keys, "drawn") as drawn:
            self.assertIsNone(mac.Mac().window(Process()))
        drawn.assert_not_called()

    def test_a_clean_journey_is_carried_to_its_last_line(self):
        line, events, said = carried()
        self.assertEqual((line["saves"], line["starts"], line["count"]), (2, 3, 1))
        self.assertEqual(line["keys"], sum(press != keys.QUIT for press in events.pressed))
        self.assertIn("GODOT_PACKAGED_TINY_MACOS_OK ", said)

    def test_a_window_in_front_for_a_moment_costs_no_key_and_sends_none_twice(self):
        clean, moved = carried(), carried("moves")
        self.assertEqual((moved[0]["keys"], moved[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[2].count("PACKAGED_JOURNEY_RESUMED"), moved[2].count("PACKAGED_JOURNEY_RESUMED tiny, ")), (0, 1))

    def test_a_question_of_the_systems_own_is_told_and_the_app_brought_back(self):
        clean, asked = carried(), carried("asks")
        self.assertEqual((asked[0]["keys"], asked[1].pressed), (clean[0]["keys"], clean[1].pressed))
        self.assertEqual((clean[2].count("PACKAGED_JOURNEY_INTERRUPTED"), asked[2].count("PACKAGED_JOURNEY_INTERRUPTED tiny, ")), (0, 1))

    def test_a_quit_that_was_lost_is_pressed_once_more_and_told(self):
        clean, lost = carried(), carried("deaf to one quit")
        self.assertEqual([events.pressed.count(keys.QUIT) for events in (clean[1], lost[1])], [3, 4])
        self.assertEqual((lost[0]["keys"], lost[0]["saves"]), (clean[0]["keys"], clean[0]["saves"]))
        self.assertNotIn("PRESSED_AGAIN", clean[2])
        self.assertEqual(re.findall("PACKAGED_JOURNEY_PRESSED_AGAIN .*", lost[2]), ["PACKAGED_JOURNEY_PRESSED_AGAIN tiny, run 1, closing: Command+Q"])

    def test_an_app_that_will_not_quit_stops_the_run_after_the_second_press(self):
        quits, ask = [], mac.Mac.ask_to_close
        with mock.patch.object(mac.Mac, "ask_to_close", lambda desktop, window: (quits.append(window), ask(desktop, window))[1]), \
                self.assertRaisesRegex(AssertionError, "did not exit cleanly after its window was asked to close: None"):
            carried("deaf to every quit")
        self.assertEqual(quits, [Process.pid] * 2)

    def test_a_second_quit_goes_out_once_the_app_is_back_in_front_and_is_told_only_then(self):
        _line, events, said = carried("asks at the quit")
        self.assertEqual((events.pressed.count(keys.QUIT), events.stays, said.count("PRESSED_AGAIN")), (4, 0, 1))
        said = io.StringIO()
        with contextlib.redirect_stdout(said), self.assertRaisesRegex(AssertionError, "a second one could not be sent"):
            carried("keeps the keyboard", said=said)
        self.assertNotIn("PRESSED_AGAIN", said.getvalue())

    def quitting(self, first=NEVER, second=NEVER, code=0):
        """What the Mac's desk makes of an app that ends so many seconds after its first or its second Command+Q, and how many it got after the first."""
        now, sent, desk = [0.0], [], object.__new__(mac.Desk)

        def ends():
            return min(first, sent[0] + second if sent else NEVER)

        def wait(timeout):
            if ends() > now[0] + timeout:
                now[0] += timeout
                raise subprocess.TimeoutExpired("LiminalOS", timeout)
            now[0] = max(now[0], ends())
            return code
        desk.word, desk.at, desk.window = "tiny", "run 1, closing", 7
        desk.desktop = mock.Mock(ask_to_close=lambda _window: sent.append(now[0]) or True)
        desk.process = types.SimpleNamespace(wait=wait, poll=lambda: code if ends() <= now[0] else None)
        with contextlib.redirect_stdout(io.StringIO()), mock.patch.object(mac, "time", types.SimpleNamespace(monotonic=lambda: now[0])):
            return desk.ended(30), len(sent)

    def test_an_app_has_no_longer_to_quit_than_on_the_other_desktops(self):
        for after, found in ((0, (0, 0)), (9, (0, 0)), (11, (0, 1)), (29, (0, 1)), (31, (None, 1)), (35, (None, 1)), (95, (None, 1))):
            with self.subTest(after=after):
                self.assertEqual(self.quitting(first=after), found)

    def test_an_app_whose_first_quit_was_lost_has_time_to_obey_the_second(self):
        self.assertEqual((self.quitting(second=15), self.quitting(second=25)), ((0, 1), (None, 1)))

    def test_a_crash_at_either_quit_is_not_hidden(self):
        self.assertEqual((self.quitting(first=1, code=-11), self.quitting(second=1, code=-11)), ((-11, 0), (-11, 1)))

    def test_a_press_that_such_a_question_swallows_is_found_out(self):
        with self.assertRaises(AssertionError):
            carried("swallows")

    def test_a_desktop_that_keeps_taking_the_keyboard_stops_the_run(self):
        with mock.patch.object(mac, "INTERRUPTIONS", 0), self.assertRaisesRegex(AssertionError, "no longer in front: 1"):
            carried("leaves")

    def test_the_stand_in_model_looks_no_name_up(self):
        with mock.patch.object(socket, "getfqdn", side_effect=AssertionError("looked up")), mac.StandIn(address=("127.0.0.1", 0)) as model:
            self.assertEqual(model.server.server_name, "127.0.0.1")
            self.assertEqual(model.server.server_port, model.server.socket.getsockname()[1])

    def test_what_goes_wrong_is_told(self):
        for fault, words in (("covered", "did not take the keyboard"), ("refused", "not allowed to send keystrokes"),
                             ("strays", "outside its data folder"), ("error", "reported errors")):
            with self.subTest(fault), self.assertRaises(AssertionError) as wrong:
                carried(fault)
            self.assertIn(words, str(wrong.exception))

    def run_all(self, wrongs, words=("work", "somnia", "ride")):
        """main() on these journeys, each failing with its next message as long as it has one: (what was carried, how the run ended, what was printed)."""
        ran, left, said, ended = [], {word: list(messages) for word, messages in wrongs.items()}, io.StringIO(), None

        def carry(_app, word, _desktop, _table):
            ran.append(word)
            if left.get(word):
                raise AssertionError(left[word].pop(0))
        with mock.patch.object(mac.journeys, "carry", carry), mock.patch.object(mac, "refusal", return_value=None), \
                mock.patch.object(mac, "model", lambda _kind: contextlib.nullcontext()), mock.patch.object(sys, "argv", ["", "app", *words]), contextlib.redirect_stdout(said):
            try:
                mac.main()
            except SystemExit as stopped:
                ended = str(stopped)
        return ran, ended, said.getvalue()

    def test_a_clean_run_tries_nothing_twice_and_warns_of_nothing(self):
        self.assertEqual(self.run_all({}), (["work", "somnia", "ride"], None, ""))

    def test_a_journey_that_fails_twice_fails_the_run_and_the_others_still_run(self):
        ran, ended, said = self.run_all({"somnia": ["Nothing was saved.", "The chooser did not close."]})
        self.assertEqual((ran, ended), (["work", "somnia", "somnia", "ride"], "These journeys failed: somnia"))
        self.assertEqual(said.splitlines(), ["PACKAGED_JOURNEY_FAILED somnia: Nothing was saved.", "PACKAGED_JOURNEY_SECOND_TRY somnia: 1 of at most 3 in this run",
                                             "PACKAGED_JOURNEY_FAILED somnia: The chooser did not close."])

    def test_a_journey_that_slipped_once_passes_with_a_warning_that_names_it(self):
        ran, ended, said = self.run_all({"somnia": ["Nothing was saved.\nexit code None (None: still running); keyboard"], "ride": [""]})
        self.assertEqual((ran, ended), (["work", "somnia", "somnia", "ride", "ride"], None))
        self.assertEqual((said.count("PACKAGED_JOURNEY_FAILED"), said.count("PACKAGED_JOURNEY_SECOND_TRY")), (2, 2))
        self.assertEqual([line for line in said.splitlines() if line.startswith("::")],
                         ["::warning title=Mac key journeys::Passed only at the second try: somnia, ride. What went wrong the first time is in the log."])

    def test_a_mac_that_fails_everywhere_is_not_taken_for_one_that_slips(self):
        words = ["work", "somnia", "ride", "crew", "staff"]
        ran, ended, said = self.run_all({word: ["Nothing was saved."] for word in words}, words)
        self.assertEqual((ran, ended), (["work", "work", "somnia", "somnia", "ride", "ride", "crew", "staff"], "These journeys failed: crew, staff"))
        self.assertIn("second try: work, somnia, ride.", said)

    def test_an_app_at_fault_fails_the_run_at_the_first_try(self):
        # Each as a journey of the made-up app says it, not as this test would.
        for fault, kept in (("error", False), ("error long ago", False), ("strays", False), ("deaf to every quit", True), ("covered", True), ("refused", True), ("swallows", True), ("barred", True)):
            with self.subTest(fault), contextlib.redirect_stdout(io.StringIO()), self.assertRaises(AssertionError) as wrong:
                carried(fault)
            self.assertEqual(mac.may_be_a_slip(str(wrong.exception)), kept, fault)
            ran, ended, _said = self.run_all({"somnia": [str(wrong.exception)]})
            self.assertEqual((ran.count("somnia"), ended), (2, None) if kept else (1, "These journeys failed: somnia"), fault)

    def test_what_only_the_app_can_do_is_never_taken_for_a_slip(self):
        desk = object.__new__(mac.Desk)
        desk.word, desk.at, desk.sent, desk.shot, desk.picture = "tiny", "run 1, step 1, save", [], lambda _name: None, lambda: None
        desk.desktop, desk.listing = types.SimpleNamespace(front=lambda: (7, "app"), held=lambda: []), lambda: []
        for message, code, log, slip in (("Nothing was saved.", None, "started", True), ("Something else was saved: {}", None, "", True), ("The saved profile changed: {}", None, "", True),
                                         ("The chooser did not close.", None, "", True), ("The app did not exit cleanly after its window was asked to close: None", None, "", True),
                                         ("Nothing was saved.", 0, "", False), ("Nothing was saved.", -11, "", False), ("Nothing was saved.", None, "ERROR: made up", False),
                                         ("Nothing was saved.", None, "ERROR: made up\n" + "started\n" * 500, False),
                                         ("The app ended by itself.", None, "", False), ("Starting the app changed the saved profile.", None, "", False),
                                         ("The closed app left its writer lease.", 0, "", False), ("Closing the app changed the saved profile.", 0, "", False),
                                         ("JSONDecodeError: Expecting value", None, "", False), ("UnicodeDecodeError: bad", None, "", False)):
            desk.process, desk.logged = types.SimpleNamespace(poll=lambda code=code: code), lambda log=log: log
            with self.subTest(message, code=code, log=log), contextlib.redirect_stdout(io.StringIO()), self.assertRaises(AssertionError) as wrong:
                desk.need(False, message)
            self.assertEqual(mac.may_be_a_slip(str(wrong.exception)), slip, (message, code, log))

    def test_every_wording_that_is_looked_for_is_one_the_desks_use(self):
        said = "".join(Path(module.__file__).read_text(encoding="utf-8") for module in (journeys, work)) + Path(mac.__file__).read_text(encoding="utf-8").split("class Mac:")[1]
        for words in mac.APP_FAULTS:
            if words != "DecodeError: ":  # Python's own.
                self.assertIn(words, said)

    def test_the_first_trys_pictures_are_kept_beside_the_seconds(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(journeys, "SHOTS", tmp):
            for name in ("somnia-01-a.png", "somnia-02-failed.png", "ride-01-a.png"):
                (Path(tmp) / name).write_bytes(name.encode())
            self.run_all({"somnia": ["Nothing was saved."]})
            self.assertEqual({path.name: path.read_bytes().decode() for path in Path(tmp).iterdir()},
                             {"first-try-somnia-01-a.png": "somnia-01-a.png", "first-try-somnia-02-failed.png": "somnia-02-failed.png", "ride-01-a.png": "ride-01-a.png"})

    def test_a_long_step_goes_out_in_parts(self):
        desk = object.__new__(mac.Desk)
        sent = []
        desk.rule, desk.window, desk.keys, desk.sent, desk.starts, desk.at = None, 7, 0, [], 1, ""
        desk.process = types.SimpleNamespace(poll=lambda: None)
        desk.desktop = mock.Mock(held=lambda: [], press=lambda _window, commands, _gap: (sent.append(len(commands)), (7, len(commands), ""))[1])
        desk.word = "tiny"
        desk.send({"name": "type", "key": "type", "text": "a" * 95, "times": 95})
        self.assertEqual((sent, desk.keys), ([40, 40, 15], 95))


class Choosing(unittest.TestCase):
    """The four desks that work a chooser, with a made-up app that opens a sheet when asked and closes it at the last key."""

    def desk(self, word, shows="LIMINAL OS Godot | AXSheet", closes=True, swallows=0):
        rest, desk = "LIMINAL OS Godot | ", object.__new__(mac.JOURNEYS[word][3])
        desk.rule = types.SimpleNamespace(remove=lambda *_: None)
        desk.window, desk.keys, desk.sent, desk.starts, desk.at, desk.word, desk.shots = 7, 0, [], 1, "", word, 0
        desk.chooser, desk.chosen, desk.cancelled, desk.files, desk.kept = None, 0, 0, Path("/tmp/files"), None
        desk.showing = desk.closed = desk.again = 0.2
        desk.swallows = swallows
        desk.process = types.SimpleNamespace(poll=lambda: None)
        desk.now, desk.pressed = rest, []

        def press(_window, commands, _gap):
            desk.pressed += commands
            if desk.chooser is None:
                desk.now = shows
            # A resumed Return may confirm the Go To field. Only the
            # following Return closes the chooser, regardless of batching.
            elif (closes and commands[-1] in ("key code 53", "key code 36") and len(commands) == 1
                  and not (commands[-1] == "key code 36" and desk.pressed[-2].startswith("keystroke "))):
                desk.now, desk.swallows = desk.now if desk.swallows > 0 else rest, desk.swallows - 1
            return 7, len(commands), ""
        desk.desktop = mock.Mock(held=lambda: [], press=press, windows=lambda _window: desk.now, with_app=lambda _process: True, front=lambda: (7, "app"))
        desk.desktop.baseline_windows = lambda window: desk.desktop.windows(window)
        desk.need = lambda good, message: self.assertTrue(good, message)
        return desk

    def send(self, desk, *steps):
        with mock.patch.object(mac.chosen.time, "sleep"):
            for step in steps:
                desk.send({"times": 1, "name": step["key"], **step})

    def test_a_path_goes_in_by_go_to_the_folder_and_escape_sends_the_chooser_away(self):
        for word in ("chosen", "several", "folder", "wide", "full", "sought", "brought", "rooms"):
            desk = self.desk(word)
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"}, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "cancel"})
            self.assertEqual(desk.pressed, ["key code 36", mac.GO_TO, 'keystroke "/tmp/files/harbor.py"', "key code 36", "key code 36", "key code 36", "key code 53"], word)
            self.assertEqual((desk.chosen, desk.cancelled, desk.chooser), (1, 1, None), word)

    def test_a_chooser_that_never_opens_or_never_closes_stops_the_run(self):
        with self.assertRaisesRegex(AssertionError, "showed no file chooser"):
            self.send(self.desk("chosen", shows="LIMINAL OS Godot | "), {"key": "Return", "asks": "DEAD SIGNAL"})
        with self.assertRaisesRegex(AssertionError, "did not close"):
            self.send(self.desk("chosen", closes=False), {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "cancel"})

    def test_a_chooser_whose_last_key_was_swallowed_gets_one_more(self):
        opened = ["key code 36"]
        for step, key, before in (({"key": "choose", "file": "harbor.py"}, "key code 36", [*opened, mac.GO_TO, 'keystroke "/tmp/files/harbor.py"', "key code 36"]),
                                  ({"key": "cancel"}, "key code 53", opened)):
            for swallowed, again in ((0, 0), (1, 1), (2, 1)):
                with self.subTest(step["key"], swallowed=swallowed):
                    desk, said = self.desk("chosen", swallows=swallowed), io.StringIO()
                    with contextlib.redirect_stdout(said), (self.assertRaisesRegex(AssertionError, "did not close") if swallowed == 2 else contextlib.nullcontext()):
                        self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, step)
                    self.assertEqual(desk.pressed, before + [key] * (1 + again))
                    self.assertEqual(said.getvalue(), f"PACKAGED_JOURNEY_PRESSED_AGAIN chosen, : {key}\n" * again)
                    self.assertEqual(desk.chosen + desk.cancelled, int(swallowed < 2))

    def test_a_chooser_that_takes_a_moment_to_close_gets_no_second_key(self):
        for step, key in (({"key": "choose", "file": "harbor.py"}, "key code 36"), ({"key": "cancel"}, "key code 53")):
            desk = self.desk("chosen")
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
            press, seen = desk.desktop.press, []

            def slowly(window, commands, gap):
                open_, answer = desk.now, press(window, commands, gap)
                if desk.now != open_:
                    closed, seen[:] = desk.now, [open_] * 3
                    desk.desktop.windows = lambda _window: seen.pop() if seen else closed
                return answer
            desk.desktop.press, sent = slowly, len(desk.pressed)
            self.send(desk, step)
            self.assertEqual(desk.pressed[sent:].count(key), 1 + (key == "key code 36"), key)  # The first Return is the Go to the Folder box's.

    def test_a_chooser_the_mac_tells_nothing_of_gets_no_second_key(self):
        desk = self.desk("chosen")
        self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
        press = desk.desktop.press

        def unknown_after_press(window, commands, gap):
            answer = press(window, commands, gap)
            desk.desktop.windows = lambda _window: None
            return answer

        desk.desktop.press = unknown_after_press
        with self.assertRaisesRegex(AssertionError, "did not close"):
            self.send(desk, {"key": "cancel"})
        self.assertEqual(desk.pressed, ["key code 36", "key code 53"])

    def test_unknown_chooser_before_a_press_fails_closed_without_sending(self):
        desk = self.desk("chosen")
        self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
        desk.desktop.windows = lambda _window: None
        with self.assertRaisesRegex(AssertionError, "the app no longer has an open chooser"):
            self.send(desk, {"key": "cancel"})
        self.assertEqual(desk.pressed, ["key code 36"])

    def test_a_chooser_gets_its_next_keys_only_once_the_app_is_back_in_front(self):
        desk, away = self.desk("chosen"), []
        press = desk.desktop.press

        def taken(window, commands, gap):
            self.assertFalse(away)
            front, pressed, said = press(window, commands, gap)
            if commands[0] == mac.GO_TO:
                away.append(1)
            return 1 if away else front, pressed, said
        desk.desktop.press, desk.desktop.with_app, desk.desktop.bring = taken, lambda _process: not away, lambda *_: away.clear()
        with contextlib.redirect_stdout(io.StringIO()) as said:
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"})
        self.assertEqual((desk.chosen, said.getvalue().count("INTERRUPTED chosen, in the chooser")), (1, 1))

    def test_chooser_guard_after_go_to_resumes_only_unsent_path_and_return(self):
        desk = self.desk("chosen")
        press = desk.desktop.press
        sent, away = [], []
        def interrupted(window, commands, gap):
            self.assertFalse(away)
            sent.append(list(commands))
            if commands[0] == mac.GO_TO:
                desk.pressed += commands[:1]
                away.append(1)
                return None, 1, "261:282: execution error: LIMINAL_NOT_FRONT 1 (-2700)"
            return press(window, commands, gap)
        desk.desktop.press = interrupted
        desk.desktop.with_app = lambda _: not away
        desk.desktop.bring = lambda *_: away.clear()
        with contextlib.redirect_stdout(io.StringIO()):
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "gone.txt"})
        path = 'keystroke "/tmp/files/gone.txt"'
        self.assertEqual(sent[2], [path, "key code 36"])
        self.assertEqual(desk.pressed.count(mac.GO_TO), 1)
        self.assertEqual(desk.pressed.count(path), 1)
        self.assertEqual((desk.chosen, desk.interrupted), (1, 1))

    def test_chooser_unknown_failure_or_closed_dialog_never_replays_keys(self):
        for exact in (False, True):
            desk = self.desk("chosen")
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
            invoked = []
            def fault(_window, commands, _gap):
                invoked.append(commands)
                if exact:
                    desk.now = desk.alone
                return None, 1, "execution error: LIMINAL_NOT_FRONT 1 (-2700)" if exact else "unknown failure"
            desk.desktop.press = fault
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(AssertionError, "chooser did not get|no longer has an open chooser"):
                self.send(desk, {"key": "choose", "file": "gone.txt"})
            self.assertEqual(len(invoked), 1)

    def test_a_chooser_whose_keys_were_cut_short_gets_the_rest_and_none_twice(self):
        whole = ["key code 36", mac.GO_TO, 'keystroke "/tmp/files/harbor.py"', "key code 36", "key code 36"]
        steps = {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"}
        # The app loses the front after so many of the chooser's three first keys, so many times over.
        for after, times, passes in ((0, 1, True), (1, 1, True), (2, 1, True), (0, 2, True), (0, 3, False)):
            with self.subTest(after=after, times=times):
                desk, away, left = self.desk("chosen"), [], [times]
                press = desk.desktop.press

                def cut(window, commands, gap):
                    self.assertFalse(away, "a key was offered while another process was in front")
                    if desk.chooser is None or not left[0]:
                        return press(window, commands, gap)
                    left[0] -= 1
                    away.append(1)
                    if after:
                        desk.pressed += commands[:after]
                    return None, after, f"execution error: LIMINAL_NOT_FRONT {after} (-2700)"
                desk.desktop.press, desk.desktop.with_app, desk.desktop.bring = cut, lambda _process: not away, lambda *_: away.clear()
                said = io.StringIO()
                with contextlib.redirect_stdout(said), contextlib.nullcontext() if passes else self.assertRaisesRegex(AssertionError, "did not stay in front"):
                    self.send(desk, *steps)
                self.assertEqual(said.getvalue().count("PACKAGED_JOURNEY_RESUMED chosen, in the chooser"), min(times, 2))
                self.assertEqual((desk.pressed, desk.keys, desk.chosen), (whole, len(whole), 1) if passes else (whole[:1], 1, 0))

    def test_a_chooser_whose_key_was_refused_or_whose_app_ended_stops_the_run(self):
        steps = {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": "harbor.py"}
        for refused, code, words in ((True, None, "System Events did not press the key: not allowed"), (False, 1, "The app ended by itself")):
            desk = self.desk("chosen")
            self.send(desk, steps[0])
            if refused:
                desk.desktop.press = lambda *_: (None, None, "not allowed")
            desk.process = types.SimpleNamespace(poll=lambda: code)
            with self.subTest(words), self.assertRaisesRegex(AssertionError, words):
                self.send(desk, steps[1])
            self.assertEqual(desk.pressed, ["key code 36"])

    def test_a_path_that_would_end_the_script_is_refused(self):
        desk = self.desk("chosen")
        with self.assertRaisesRegex(AssertionError, "cannot be typed"):
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"}, {"key": "choose", "file": 'a" & "b'})

    def test_windows_are_read_by_name_with_the_sheets_they_have_open(self):
        answers = {"get name of every window of ": (0, "LIMINAL OS Godot", ""), "get role of every sheet of every window of ": (0, "AXSheet", "")}

        def ask(line, **_):
            found = re.fullmatch(r'tell application "System Events" to (get .+ of )\(first process whose unix id is 7\)', line)
            return answers[found[1]]
        with mock.patch.object(keys, "osascript", ask):
            self.assertEqual(mac.Mac().windows(7), "LIMINAL OS Godot | AXSheet")
            for asked in answers:
                desktop = mac.Mac()
                with mock.patch.dict(answers, {asked: (1, "", "not allowed")}):
                    self.assertIsNone(desktop.windows(7), asked)
                self.assertEqual(desktop.why, "not allowed", asked)

    def test_baseline_reobserves_transient_ax_refusal_and_sends_original_ask_once(self):
        denied = "execution error: osascript is not allowed assistive access. (-1728)"
        for refusal_on in ("names", "sheets"):
            desk, desktop, trace = self.desk("brought"), mac.Mac(), []
            press = desk.desktop.press
            desk.desktop.baseline_windows = desktop.baseline_windows
            def names(_window, patience):
                trace.append("names")
                self.assertGreater(patience, 0)
                return (None, denied) if refusal_on == "names" and trace.count("names") == 1 else (keys.TITLE, "")
            def sheets(_line, patience):
                trace.append("sheets")
                self.assertGreater(patience, 0)
                return (1, "", denied) if refusal_on == "sheets" and trace.count("sheets") == 1 else (0, "", "")
            def send(*args):
                trace.append("press")
                return press(*args)
            desk.desktop.press = send
            with mock.patch.object(keys, "front", lambda **_: (7, "app")), \
                    mock.patch.object(keys, "windows_of", names), mock.patch.object(keys, "osascript", sheets), \
                    contextlib.redirect_stdout(io.StringIO()) as said:
                self.send(desk, {"key": "Return", "asks": "file"})
            self.assertEqual(trace.count("names"), 2)
            self.assertEqual(trace[-2:], ["sheets", "press"])
            self.assertEqual(desk.pressed, ["key code 36"])
            self.assertIn("recovered native AX observation", said.getvalue())

    def test_baseline_persistent_or_ambiguous_observation_never_sends(self):
        denied = "execution error: osascript is not allowed assistive access. (-1728)"
        for mode in ("denied", "timeout", "wrong window", "two windows", "existing sheet", "sheet timeout", "foreign", "foreign-after-sheet"):
            with self.subTest(mode=mode):
                desk, desktop, trace = self.desk("brought"), mac.Mac(), []
                desk.desktop.baseline_windows = desktop.baseline_windows
                def names(_window, patience):
                    trace.append("names")
                    return ((None, denied) if mode in ("denied", "foreign") else
                            (None, "osascript gave no answer") if mode == "timeout" else
                            ("different window", "") if mode == "wrong window" else
                            (keys.TITLE + ", " + keys.TITLE, "") if mode == "two windows" else (keys.TITLE, ""))
                def front(**_):
                    return (8 if (mode == "foreign" and trace or mode == "foreign-after-sheet" and "sheets" in trace) else 7, "app")
                def sheets(_line, patience):
                    trace.append("sheets")
                    return (124, "", "osascript gave no answer") if mode == "sheet timeout" else (0, "AXSheet" if mode == "existing sheet" else "", "")
                # Mirror the driver's reason onto the fixture adapter only.
                def baseline(window):
                    value = desktop.baseline_windows(window)
                    desk.desktop.why = desktop.why
                    return value
                desk.desktop.baseline_windows = baseline
                with mock.patch.object(keys, "front", front), mock.patch.object(keys, "windows_of", names), \
                        mock.patch.object(keys, "osascript", sheets), \
                        self.assertRaisesRegex(AssertionError, "did not say what windows the app has"):
                    self.send(desk, {"key": "Return", "asks": "file"})
                self.assertEqual(desk.pressed, [])
                self.assertEqual(trace.count("names"), 12 if mode == "denied" else 1)
                if mode == "denied":
                    self.assertIn("No chooser-opening key was sent", desk.desktop.why)

    def test_baseline_refusal_reads_share_one_deadline(self):
        denied = "execution error: osascript is not allowed assistive access. (-1728)"
        clock, reads = [0.0], []
        desktop = mac.Mac()
        def names(_window, patience):
            reads.append(patience)
            clock[0] += patience
            return None, denied
        def sleep(seconds):
            clock[0] += seconds
        with mock.patch.object(mac.time, "monotonic", lambda: clock[0]), mock.patch.object(mac.time, "sleep", sleep), \
                mock.patch.object(keys, "front", lambda **_: (7, "app")), mock.patch.object(keys, "windows_of", names), \
                mock.patch.object(keys, "osascript", side_effect=AssertionError("no sheet read after denied names")):
            self.assertIsNone(desktop.baseline_windows(7))
        self.assertLessEqual(clock[0], 20.0)
        self.assertLess(len(reads), 12)
        self.assertTrue(all(0 < value <= 5 for value in reads))

    def test_a_question_the_mac_does_not_answer_stops_the_run_with_its_reason(self):
        desk = self.desk("chosen")
        desk.now, desk.desktop.why = None, "not allowed"
        with self.assertRaisesRegex(AssertionError, "did not say what windows the app has: not allowed"):
            self.send(desk, {"key": "Return", "asks": "DEAD SIGNAL"})
        self.assertEqual(desk.pressed, [])


class PastedPreview(unittest.TestCase):
    def test_preview_is_sent_once_before_evidence_is_captured(self):
        desk = object.__new__(mac.Desk)
        desk.word, desk.window, desk.rule, desk.gap = "pasted", 5, None, 0
        desk.keys, desk.starts, desk.sent = 0, 1, []
        desk.alive = lambda: None
        desk.presses = lambda *_: [windows.presses("Return")]
        trace = []
        desk.back_in_front = lambda *_: trace.append("front")
        desk.shot = trace.append
        desk.need = self.assertTrue
        desk.desktop = types.SimpleNamespace(
            held=lambda: [], press=lambda _window, commands, _gap: (trace.extend(commands) or 5, 1, ""),
        )
        with mock.patch.object(mac.time, "sleep", lambda _seconds: trace.append("settled")):
            desk.send({"name": "preview the import", "key": "Return", "times": 1})
        self.assertEqual(trace, ["key code 36", "front", "settled", "after preview activation"])
        self.assertEqual(desk.keys, 1)


class FixturePathSpelling(unittest.TestCase):
    @unittest.skipIf(sys.platform == "win32", "directory symlink fixture requires Unix semantics")
    def test_actual_chosen_desk_resolves_same_generated_fixture_before_typing(self):
        rule, _saves, _told, kind, _parts = mac.JOURNEYS["chosen"]
        with tempfile.TemporaryDirectory() as tmp:
            real = Path(tmp) / "physical"
            real.mkdir()
            alias = Path(tmp) / "alias"
            alias.symlink_to(real, target_is_directory=True)
            with contextlib.redirect_stdout(io.StringIO()) as log:
                # Construct the actual dynamic Mac desk and exact production
                # fixture, no app, native keys, or filesystem lookups outside it.
                desk = kind("unused", alias, "chosen", rule, object())
            self.assertEqual(desk.files, (real / "files").resolve(strict=True))
            self.assertTrue(desk.files.samefile(alias / "files"))
            file = desk.files / "HUGEDATA.txt"
            self.assertTrue(file.samefile(alias / "files" / "HUGEDATA.txt"))
            self.assertEqual(file.read_bytes(), (alias / "files" / "HUGEDATA.txt").read_bytes())
            self.assertIn("PACKAGED_CHOOSER_FIXTURE_SPELLING "
                          + mac.fixture_spelling(str(alias / "files")) + " -> "
                          + mac.fixture_spelling(str(desk.files)), log.getvalue())
            self.assertNotIn(tmp, log.getvalue())

    def test_diagnostic_classifies_only_fixed_alternatives_never_returns_raw_data(self):
        expected = b"/private/var/folders/private-fixture/files/HUGEDATA.txt"
        old = b"synthetic-sentinel"
        for data, kind in [
            (expected, "exact"), (old, "sentinel"), (b"", "empty"),
            (expected[len(b"/private"):], "private-prefix-alias"),
            (expected+b"\n", "exact-plus-line-ending"),
            (b"file://"+expected, "file-url"),
            (b"file://"+expected[len(b"/private"):], "file-url-private-prefix-alias"),
            (b"HUGEDATA.txt", "basename-only"), (b"/unknown/private-value", "different-absolute-path"),
            (b"\xff", "other-non-ascii"), (b"confidential-clipboard-data", "other"), (None, "unavailable")
        ]:
            self.assertEqual(mac.copy_observation(data, expected, old), kind)
        self.assertEqual(mac.focus_observation(None, expected.decode()), "unavailable")
        self.assertEqual(mac.focus_observation("", expected.decode()), "not-text-field")
        self.assertEqual(mac.focus_observation("field:"+expected.decode(), expected.decode()), "field-exact")
        self.assertEqual(mac.focus_observation("field:/unknown/private-value", expected.decode()), "field-different-absolute-path")
        self.assertEqual(mac.focus_observation("field:\u2603", expected.decode()), "field-other-non-ascii")


class PathReadiness(unittest.TestCase):
    def test_long_path_confirmation_requires_focused_field_and_exact_text(self):
        path = "/tmp/files/HUGEDATA.txt"
        for typed, submitted, error in ((path, "", None),
                                        (path[:-1], "", "exact fixture path"),
                                        (None, "", "exact fixture path"),
                                        (path, "field:" + path, "did not accept")):
            with self.subTest(typed=typed, submitted=submitted):
                sent = []
                shown = iter(["", "field:", None if typed is None else "field:" + typed, submitted])
                shapes = iter([":1.0", ":1.1", ":1.1" if submitted.startswith("field:") else ":1.0"])
                desk = object.__new__(mac.Chooser)
                desk.word, desk.window, desk.again = "chosen", 7, 4
                desk.desktop = types.SimpleNamespace(focused_field=lambda _pid: next(shown, None),
                                                     screenshot=lambda _pid,_path: False,
                                                     windows=lambda _pid: "chooser",
                                                     sheet_shape=lambda _pid: next(shapes, None),
                                                     copy_sentinel=lambda _value: True,
                                                     front=lambda **_kw:(7,"app"),
                                                     copy_text=lambda **_kw: b"wrong path")
                desk.hand = lambda keys: sent.extend(keys)
                desk.until = lambda _seconds, observe: observe()
                desk.need = self.assertTrue
                desk.shot = lambda _name: None
                desk.gone = lambda: False
                desk.dialog = lambda: True
                desk.finish = lambda key: sent.append("finish:" + key)
                if error:
                    with self.assertRaisesRegex(AssertionError, error):
                        desk.answer(path, "choose HUGEDATA.txt")
                    self.assertNotIn("finish:key code 36", sent)
                else:
                    desk.answer(path, "choose HUGEDATA.txt")
                    self.assertEqual(sent, [mac.GO_TO, f'keystroke "{path}"', "key code 36", "finish:key code 36"])


class VisualPathReadiness(unittest.TestCase):
    @staticmethod
    def item(text, x=.40, y=.55, luminance=.9, confidence=.95):
        return {"text":text,"x":x,"y":y,"luminance":luminance,"confidence":confidence}

    def test_readiness_summary_only_bounded_fixed_categories(self):
        item=self.item
        private="private unrelated identifier /tmp/confidential-value.txt"
        cases=(
            (None,"unavailable"), ({"text":private},"unavailable"), ([],"empty"),
            ([item(private)],"no-exact"), ([item("Go to Folders")],"no-exact"),
            ([item(" Go TO Folder ")],"exact-centered"),
            ([item("Go to Folder",.25,.55)],"exact-outside-center"),
            ([item("Go to Folder",.75,.55)],"exact-outside-center"),
            ([item("Go to Folder",.55,.75)],"exact-outside-center"),
            ([item("Go to Folder",confidence=.65)],"exact-centered"),
            ([item("Go to Folder",confidence=.64)],"exact-weak-or-invalid"),
            ([item("Go to Folder",confidence=True)],"exact-weak-or-invalid"),
            ([item("Go to Folder",x=float("nan"))],"exact-weak-or-invalid"),
            ([item("Go to Folder",x=float("inf"))],"exact-weak-or-invalid"),
            ([item("Go to Folder",x=10**1000)],"exact-weak-or-invalid"),
            ([{"text":"Go to Folder"}],"exact-weak-or-invalid"),
            ([item("Go to Folder",luminance=-1)],"exact-weak-or-invalid"),
            ([item("Go to Folder"),item("Go to Folder",x=False)],"exact-weak-or-invalid"),
            ([item("Go to Folder"),{"text":private}],"unavailable"),
            ([item(private),False],"unavailable"),
            ([{**item(private),"extra":private}],"unavailable"),
            ([item(private,x=-1)],"unavailable"),
            ([item(private*4096)],"unavailable"),
            ([item(private)]*501,"unavailable"),
            ([item(private)]*500,"no-exact"),
        )
        for rows,expected in cases:
            with self.subTest(expected=expected):
                self.assertEqual(mac.readiness_summary(rows),expected)
                self.assertNotIn(private,mac.readiness_summary(rows))
        # This is stricter diagnostic sanitization only, not the positive
        # gate: the original valid centered witness still establishes it.
        mixed=[item("Go to Folder"),{"text":private}]
        self.assertTrue(mac.go_to_visible(mixed))
        self.assertEqual(mac.readiness_summary(mixed),"unavailable")

    def test_readiness_refusal_flags_strict_fixed_booleans(self):
        private="confidential-window /tmp/private-fixture.txt"
        text=mac.readiness_refusal_flags("field:"+private,"field:"+private,":1.0",":1.0",
                                        private,private+"-other",True,True,False,False)
        self.assertEqual(text,"baseline_capture=true modal_capture=true ax_before=true ax_modal=true "
                         "ax_focus_change=false sheet_before=true sheet_modal=true sheet_increment=false "
                         "window_before=true window_modal=true window_change=true")
        invalid=mac.readiness_refusal_flags(25,"unknown",":1.private",None,[],{},1,"yes",True,True)
        self.assertEqual(invalid,"baseline_capture=false modal_capture=false ax_before=false ax_modal=false "
                         "ax_focus_change=false sheet_before=false sheet_modal=false sheet_increment=false "
                         "window_before=false window_modal=false window_change=false")
        self.assertNotIn(private,text)

    def test_readiness_refusal_logs_same_observations_only_and_never_sends_input(self):
        private="PRIVATE-FIXTURE-SENTINEL-DO-NOT-LOG"
        path="/tmp/"+private+"/HUGEDATA.txt"
        for diagnostic_failure in (None,"classification","print"):
            with self.subTest(diagnostic_failure=diagnostic_failure):
                desk=object.__new__(mac.Chooser)
                desk.word,desk.window,desk.again="chosen",7,4
                sent=[]; shots=[]; visions=[]; fronts=[]; copied=[]; fields=[]; shapes=[]; windows=[]
                rows=iter([[self.item(private)], [self.item("Go to Folder",confidence=.2),self.item(private)]])
                def screenshot(_pid,file): shots.append(file.name);return True
                def vision(file): visions.append(file.name);return next(rows)
                def front(*,patience): fronts.append(patience);return 7,private
                def field(_pid): fields.append(True);return "field:"+private
                def shape(_pid): shapes.append(True);return ":1.0"
                def window(_pid): windows.append(True);return private+str(len(windows))
                desk.desktop=types.SimpleNamespace(focused_field=field,screenshot=screenshot,vision=vision,
                    windows=window,sheet_shape=shape,front=front,copy_sentinel=lambda value:copied.append(value),
                    copy_text=lambda **kw:copied.append(kw))
                desk.hand=lambda keys:sent.extend(keys)
                desk.need=self.assertTrue
                desk.shot=lambda name:self.fail("Unexpected additional screenshot")
                desk.finish=lambda key:self.fail("Unexpected Return")
                output=io.StringIO()
                with contextlib.ExitStack() as stack:
                    stack.enter_context(mock.patch.object(mac.time,"sleep"))
                    stack.enter_context(contextlib.redirect_stdout(output))
                    if diagnostic_failure=="classification":
                        stack.enter_context(mock.patch.object(mac,"readiness_summary",side_effect=ValueError(private)))
                    if diagnostic_failure=="print":
                        stack.enter_context(mock.patch("builtins.print",side_effect=OSError(private)))
                    with self.assertRaisesRegex(AssertionError,"did not take focus or show its exact placeholder"):
                        desk.answer(path,"choose HUGEDATA.txt")
                self.assertEqual(sent,[mac.GO_TO]);self.assertEqual(copied,[])
                self.assertEqual(shots,["chooser.png","go-to.png","go-to.png"])
                self.assertEqual(visions,["go-to.png","go-to.png"])
                self.assertEqual(len(fronts),5)
                self.assertEqual((len(fields),len(shapes),len(windows)),(2,2,2))
                self.assertNotIn(private,output.getvalue());self.assertNotIn(path,output.getvalue())
                if diagnostic_failure is None:
                    self.assertEqual(output.getvalue(),"PACKAGED_CHOOSER_READINESS_REFUSAL first=no-exact recapture=exact-weak-or-invalid "
                        "baseline_capture=true modal_capture=true ax_before=true ax_modal=true ax_focus_change=false "
                        "sheet_before=true sheet_modal=true sheet_increment=false window_before=true window_modal=true window_change=true\n")
                else:
                    self.assertEqual(output.getvalue(),"")

    def test_readiness_refusal_without_modal_capture_never_observes_new_frame(self):
        path="/tmp/private-fixture-sentinel/HUGEDATA.txt"
        desk=object.__new__(mac.Chooser)
        desk.word,desk.window,desk.again="chosen",7,4
        sent=[];shots=[]
        def screenshot(_pid,file):
            shots.append(file.name)
            return file.name=="chooser.png"
        desk.desktop=types.SimpleNamespace(focused_field=lambda _pid:None,screenshot=screenshot,
            vision=lambda file:self.fail("Uncaptured modal must not be read"),windows=lambda _pid:None,
            sheet_shape=lambda _pid:None,front=lambda **kw:self.fail("No new foreground query"),
            copy_sentinel=lambda value:self.fail("No clipboard key"))
        desk.hand=lambda keys:sent.extend(keys)
        desk.need=self.assertTrue
        out=io.StringIO()
        with contextlib.redirect_stdout(out):
            with self.assertRaisesRegex(AssertionError,"did not take focus or show its exact placeholder"):
                desk.answer(path,"choose HUGEDATA.txt")
        self.assertEqual(sent,[mac.GO_TO]);self.assertEqual(shots,["chooser.png","go-to.png"])
        self.assertEqual(out.getvalue(),"PACKAGED_CHOOSER_READINESS_REFUSAL first=unavailable recapture=unavailable "
                         "baseline_capture=true modal_capture=false ax_before=false ax_modal=false ax_focus_change=false "
                         "sheet_before=false sheet_modal=false sheet_increment=false window_before=false window_modal=false window_change=false\n")
        self.assertNotIn(path,out.getvalue())

    def test_visual_modal_requires_positive_text_and_dimming_transition(self):
        item=self.item
        baseline=[item("Cancel",.63,.37,.92),item("Open",.69,.37)]
        modal=[item("Go to Folder",.42,.60),item("Cancel",.63,.37,.75)]
        after=[item("Cancel",.63,.37,.91),item("Open",.69,.37),item("HUGEDATA.txt",.50,.55)]
        self.assertTrue(mac.go_to_visible(modal))
        self.assertFalse(mac.go_to_visible([item("Go to Folder",.02,.95)]))
        self.assertFalse(mac.go_to_visible([item("Go to Folder",confidence=.1)]))
        self.assertFalse(mac.go_to_visible(None))
        self.assertTrue(mac.visual_sheet_gone(baseline,modal,after,"HUGEDATA.txt"))
        for bad in ([*after,item("Go to Folder")], [*after,item("Cancel")],
                    [item("Cancel",.63,.37,.75),*after[1:]],after[:2],None,
                    [item("Cancel",.50,.37,.91),*after[1:]]):
            self.assertFalse(mac.visual_sheet_gone(baseline,modal,bad,"HUGEDATA.txt"))

    def test_visual_modal_filename_is_case_exact_without_changing_control_matching(self):
        item=self.item
        baseline=[item("CANCEL",.63,.37,.92),item("OPEN",.69,.37)]
        modal=[item("Go To Folder",.42,.60),item("cancel",.63,.37,.75)]
        controls=[item("Cancel",.63,.37,.91),item("open",.69,.37)]
        filename="HUGEDATA.txt"
        exact=item(filename,.50,.55)
        self.assertTrue(mac.visual_sheet_gone(baseline,modal,[*controls,exact],filename))
        for name in ("hugedata.txt","HUGEDATA.TXT","HuGeDaTa.TxT","long.txt","HUGEDATA.tx"):
            with self.subTest(name=name):
                wrong=item(name,.50,.55)
                self.assertFalse(mac.visual_sheet_gone(baseline,modal,[*controls,wrong],filename))
                if name.casefold()==filename.casefold():
                    self.assertFalse(mac.visual_sheet_gone(baseline,modal,[*controls,exact,wrong],filename))
                    self.assertFalse(mac.visual_sheet_gone(baseline,modal,[*controls,wrong,exact],filename))

    def test_ax_unavailable_requires_fresh_copy_and_positive_transition(self):
        path="/tmp/files/HUGEDATA.txt"
        item=self.item
        base=[item("Cancel",.63,.37,.92)]
        modal=[item("Go to Folder"),item("Cancel",.63,.37,.75)]
        after=[item("Cancel",.63,.37,.91),item("Open"),item("HUGEDATA.txt")]
        for ready,copied,accepted,error in ((True,path,True,None),(False,path,True,"did not take focus"),
                                             (True,"sentinel",True,"exact fixture path"),
                                             (True,path,False,"no positive sheet transition"),
                                             (True,path,"hugedata.txt","no positive sheet transition"),
                                             (True,path,"HUGEDATA.TXT","no positive sheet transition"),
                                             (True,path,"HuGeDaTa.TxT","no positive sheet transition"),
                                             (True,path,"long.txt","no positive sheet transition"),
                                             (True,path,"conflicting-case","no positive sheet transition")):
            with self.subTest(ready=ready,copied=copied,accepted=accepted):
                sent=[]
                desk=object.__new__(mac.Chooser)
                desk.word,desk.window,desk.again="chosen",7,4
                def vision(file):
                    if accepted=="conflicting-case":
                        final=[*after,item("hugedata.txt")]
                    elif isinstance(accepted,str):
                        final=[*after[:2],item(accepted)]
                    else:
                        final=after if accepted else modal
                    return {"chooser.png":base,"go-to.png":modal if ready else [],"accepted.png":final}[file.name]
                desk.desktop=types.SimpleNamespace(focused_field=lambda _pid:None, screenshot=lambda _pid,_file:True,
                    vision=vision, windows=lambda _pid:"chooser", sheet_shape=lambda _pid:None,
                    copy_sentinel=lambda sentinel:sent.append("sentinel") or True,front=lambda **_kw:(7,"app"),copy_text=lambda **_kw:copied.encode("ascii"))
                desk.hand=lambda keys:sent.extend(keys)
                desk.until=lambda _seconds,observe:observe()
                desk.need=self.assertTrue
                desk.shot=lambda _name:None
                desk.gone=lambda:False
                desk.dialog=lambda:True
                desk.finish=lambda key:sent.append("finish:"+key)
                if error:
                    with self.assertRaisesRegex(AssertionError,error):desk.answer(path,"choose HUGEDATA.txt")
                    self.assertNotIn("finish:key code 36",sent)
                    if not ready:self.assertNotIn(f'keystroke "{path}"',sent)
                    if copied!=path:self.assertNotIn("key code 36",sent)
                    if isinstance(accepted,str):self.assertEqual(sent.count("key code 36"),1)
                else:
                    desk.answer(path,"choose HUGEDATA.txt")
                    self.assertEqual(sent,[mac.GO_TO,f'keystroke "{path}"',"sentinel",mac.SELECT_ALL,mac.COPY,"key code 36","finish:key code 36"])

    def test_one_read_only_recapture_can_establish_late_exact_readiness(self):
        path="/tmp/files/HUGEDATA.txt"
        item=self.item
        baseline=[item("Cancel",.63,.37,.92)]
        modal=[item("Go to Folder",.39,.61),item("Cancel",.63,.37,.75)]
        after=[item("Cancel",.63,.37,.91),item("Open"),item("HUGEDATA.txt")]
        wrong=[item("Go to Folders",.39,.61)]
        weak=[item("Go to Folder",.39,.61,confidence=.64)]
        outside=[item("Go to Folder",.10,.61)]
        for first, second, fail_front, captured, succeeded, error in (
            ([],modal,None,True,True,None),
            (None,modal,None,True,True,None),
            (wrong,weak,None,True,False,"did not take focus"),
            (weak,outside,None,True,False,"did not take focus"),
            ([],None,None,True,False,"did not take focus"),
            ([],modal,1,True,False,"before OCR"),
            ([],modal,2,True,False,"during OCR"),
            ([],modal,3,True,False,"before recapture"),
            ([],modal,4,True,False,"before OCR"),
            ([],modal,5,True,False,"during OCR"),
            ([],modal,6,True,False,"before typing"),
            ([],modal,None,False,False,"did not take focus"),
        ):
            with self.subTest(first=first,second=second,fail_front=fail_front,captured=captured):
                desk=object.__new__(mac.Chooser)
                desk.word,desk.window,desk.again="chosen",7,4
                sent=[]; shots=[]; visions=[]; fronts=[]
                replies=iter([first,second])
                def screenshot(_pid,file):
                    shots.append(file.name)
                    return captured or shots.count("go-to.png")==1 or file.name!="go-to.png"
                def vision(file):
                    visions.append(file.name)
                    if file.name=="chooser.png": return baseline
                    if file.name=="accepted.png": return after
                    return next(replies)
                def front(*,patience):
                    fronts.append(patience)
                    return (8 if len(fronts)==fail_front else 7),"app"
                desk.desktop=types.SimpleNamespace(focused_field=lambda _pid:None,screenshot=screenshot,
                    vision=vision,windows=lambda _pid:"chooser",sheet_shape=lambda _pid:None,
                    copy_sentinel=lambda _value:sent.append("sentinel") or True,front=front,
                    copy_text=lambda **_kw:path.encode("ascii"))
                desk.hand=lambda keys:sent.extend(keys)
                desk.until=lambda _seconds,observe:observe()
                desk.need=self.assertTrue
                desk.shot=lambda _name:None
                desk.gone=lambda:False
                desk.dialog=lambda:True
                desk.finish=lambda key:sent.append("finish:"+key)
                with mock.patch.object(mac.time,"sleep"):
                    if succeeded:
                        desk.answer(path,"choose HUGEDATA.txt")
                        self.assertEqual(sent,[mac.GO_TO,f'keystroke "{path}"',"sentinel",mac.SELECT_ALL,mac.COPY,"key code 36","finish:key code 36"])
                        self.assertEqual(shots.count("go-to.png"),2)
                        self.assertEqual(visions.count("go-to.png"),2,"positive modal rows reused during transition")
                    else:
                        with self.assertRaisesRegex(AssertionError,error):
                            desk.answer(path,"choose HUGEDATA.txt")
                        self.assertEqual(sent,[mac.GO_TO],"no path or Return without positive current evidence")
                    self.assertLessEqual(shots.count("go-to.png"),2)
                    self.assertLessEqual(visions.count("go-to.png"),2)

    def test_visual_delayed_copy_observed_without_replaying_keys(self):
        path="/tmp/files/HUGEDATA.txt"
        item=self.item
        base=[item("Cancel",.63,.37,.92)]
        modal=[item("Go to Folder"),item("Cancel",.63,.37,.75)]
        after=[item("Cancel",.63,.37,.91),item("Open"),item("HUGEDATA.txt")]
        desk=object.__new__(mac.Chooser)
        desk.word,desk.window,desk.again="chosen",7,4
        sent=[]; reads=[]; seeded=[]; observations=[]
        def copy_sentinel(value):
            seeded.append(value.encode("ascii"))
            sent.append("sentinel")
            return True
        def copy_text(*,patience):
            self.assertGreater(patience,0)
            value=(seeded[0],b"",path.encode())[len(reads)]
            reads.append(value)
            observations.append("read")
            return value
        def front(*,patience):
            self.assertGreater(patience,0)
            observations.append("front")
            return 7,"app"
        desk.desktop=types.SimpleNamespace(focused_field=lambda _pid:None,screenshot=lambda _pid,_file:True,
            vision=lambda file:{"chooser.png":base,"go-to.png":modal,"accepted.png":after}[file.name],
            windows=lambda _pid:"chooser",sheet_shape=lambda _pid:None,front=front,
            copy_sentinel=copy_sentinel,copy_text=copy_text)
        desk.hand=lambda keys:sent.extend(keys)
        desk.until=lambda _seconds,observe:observe()
        desk.need=self.assertTrue
        desk.shot=lambda _name:None
        desk.gone=lambda:False
        desk.dialog=lambda:True
        desk.finish=lambda key:sent.append("finish:"+key)
        with mock.patch.object(mac.time,"sleep"):
            desk.answer(path,"choose HUGEDATA.txt")
        self.assertEqual(sent,[mac.GO_TO,f'keystroke "{path}"',"sentinel",mac.SELECT_ALL,mac.COPY,"key code 36","finish:key code 36"])
        self.assertEqual(observations,["front"]*3+["front","read","front"]*3)


class SelectedLongFileProof(unittest.TestCase):
    @staticmethod
    def box(text,x,y,blue=0.,modalBlue=0.,confidence=.95,w=.018,h=.009):
        return dict(text=text,confidence=confidence,left=x-w/2,right=x+w/2,
                    bottom=y-h/2,top=y+h/2,blue=blue,modalBlue=modalBlue)

    def evidence(self):
        # Coordinates modeled on the actual 800x450 job 160619762355
        # diagnostic; original Swift recognition must supply them at runtime.
        b=self.box
        return {"before":[b("Cancel",.635,.36),b("Open",.678,.36)],
                "after":[b("Cancel",.635,.36),b("Open",.678,.36,.90,.05),
                         b("Files",.505,.72),b("HUGEDATA.txt",.482,.614,.84,.02),
                         b("HUGEDATA.txt",.601,.472)]}

    def band_evidence(self):
        # Actual after-frame geometry measured from Intel job160844492979
        # diagnostic (800x450). Connected blue pixels span x368..455,
        # y169..178, occupancy .951136. The OCR/paired modal observations
        # below are synthetic witnesses, not a claim of native Vision data.
        b=self.box
        return {"before":[b("Cancel",.6375,.3611),b("Open",.6781,.3622)],
                "after":[b("Cancel",.6375,.3611),b("Open",.6781,.3622,.996,.05),
                         dict(b("HUGEDATA.txt",.60125,.4711),view=2)],
                "bands":[{"left":.46,"right":.57,"bottom":.602222,"top":.624444,
                          "occupancy":.951136,"blue":.9921875,"modalBlue":.05,"localizedComplete":True,
                          "names":[dict(b("HUGEDATA.txt",.4875,.6122,1.,.02,w=.0275,h=.013),view=0)],
                          "titles":[dict(b("Files",.5056,.7189,w=.018,h=.013),view=2)]}]}

    def test_actual_band_geometry_requires_localized_exact_filename_and_title(self):
        from copy import deepcopy
        good=self.band_evidence()
        without=deepcopy(good);without.pop("bands")
        self.assertEqual(mac.selected_long_file_refusal(without),"selected-row-or-folder-not-unique")
        self.assertTrue(mac.selected_long_file(good))
        self.assertIsNone(mac.selected_long_file_refusal(good))
        def wrong(key, value):
            result=deepcopy(good);result["bands"][0][key]=value;return result
        band=good["bands"][0]
        row=band["names"][0];title=band["titles"][0]
        self.assertTrue(mac.selected_long_file(wrong("titles", [dict(title,view=3)])))
        negatives=[
          wrong("titles",[dict(title,view=3,confidence=.64)]),
          wrong("titles",[title,dict(title,view=3,left=.52,right=.54)]),
          wrong("titles",[dict(title,view=3,text="other")]),
          wrong("blue",.54),wrong("modalBlue",.26),wrong("occupancy",.54),
          wrong("localizedComplete",False),wrong("localizedComplete",1),
          wrong("localizedComplete",None),
          wrong("left",.56),wrong("bottom",.60-1),wrong("right",.80),
          wrong("names",[]),wrong("titles",[]),
          wrong("names",[dict(row,text="other-visible-text")]),
          wrong("names",[dict(row,text="long.txt")]),
          wrong("names",[dict(row,text="hugedata.txt")]),
          wrong("names",[dict(row,confidence=.64)]),
          wrong("names",[row,dict(row,text="other-visible-text",view=1)]),
          wrong("names",[row,dict(row,view=0)]),
          wrong("names",[row,dict(row,view=1,left=.49)]),
          wrong("names",[dict(row,left=.42,right=.45)]),
          wrong("names",[dict(row,blue=.54)]),
          wrong("titles",[dict(title,text="Other")]),
          wrong("titles",[title,dict(title,view=2)]),
          wrong("titles",[dict(title,bottom=.39,top=.40)]),
          wrong("titles",[dict(title,left=.78,right=.80)]),
        ]
        for index in (0,1):
            bad=deepcopy(good);bad["after"].pop(index);negatives.append(bad)
        bad=deepcopy(good);bad["bands"].append(deepcopy(band));negatives.append(bad)
        bad=deepcopy(good);bad["bands"].append(dict(band,left=.35,right=.45));negatives.append(bad)
        bad=deepcopy(good);bad["after"].append(dict(row,blue=0.,view=3));negatives.append(bad)
        bad=deepcopy(good);bad["after"].append(dict(row,blue=None,view=3));negatives.append(bad)
        bad=deepcopy(good);bad["after"].append(dict(row,left=.50,right=.54,view=3));negatives.append(bad)
        bad=deepcopy(good);bad["after"].extend([dict(row,view=3),dict(row,view=3)]);negatives.append(bad)
        bad=deepcopy(good);bad["after"].append(dict(title,left=.75,right=.77,view=3));negatives.append(bad)
        bad=deepcopy(good);bad["after"].extend([dict(title,view=3),dict(title,view=3)]);negatives.append(bad)
        for i,bad in enumerate(negatives):
            with self.subTest(index=i):self.assertFalse(mac.selected_long_file(bad),bad)
        # Legitimate distinct overlapping views of the same measured row
        # still coalesce, and a disjoint nonblue preview remains separate.
        repeat=deepcopy(good)
        repeat["bands"][0]["names"].append(dict(row,view=1))
        repeat["after"].append(dict(title,view=3))
        self.assertTrue(mac.selected_long_file(repeat))

    def test_band_filename_refusals_distinguish_veto_causes_without_raw_text(self):
        from copy import deepcopy
        good=self.band_evidence()
        row=good["bands"][0]["names"][0]
        cases=[
            ("other-visible-text",[dict(row,text="other-visible-text")]),
            ("other-visible-text",[row,dict(row,text="other-visible-text",view=1)]),
            ("invalid-list",None),("invalid-list",[row]*501),
            ("weak-exact",[dict(row,confidence=.64)]),
            ("invalid-or-weak-other",[dict(row,text="other-visible-text",confidence=.64)]),
            ("invalid-or-weak-other",[dict(row,text="PRIVATE-SENTINEL")]),
            ("invalid-or-weak-other",[dict(row,confidence=float("nan"))]),
            ("invalid-or-weak-other",[dict(row,right=row["left"])]),
            ("ineligible-box",[dict(row,left=.487,right=.488)]),
            ("outside-band",[dict(row,left=.42,right=.45)]),
            ("inactive-pixels",[dict(row,blue=.54)]),
            ("inactive-pixels",[dict(row,modalBlue=.26)]),
            ("inactive-pixels",[dict(row,blue=None)]),
            ("ambiguous",[row,dict(row)]),
            ("absent",[]),
        ]
        for suffix,names in cases:
            with self.subTest(suffix=suffix):
                evidence=deepcopy(good);evidence["bands"][0]["names"]=names
                reason=mac.selected_long_file_refusal(evidence)
                self.assertEqual(reason,"band-local-filename-"+suffix)
                self.assertNotIn("PRIVATE-SENTINEL",reason)
                self.assertFalse(mac.selected_long_file(evidence))
        self.assertTrue(mac.selected_long_file(good))

    def glyph_fixture(self):
        import math,struct,zlib
        evidence=self.band_evidence()
        band=evidence["bands"][0];exact=band["names"][0]
        band["names"].append(dict(exact,text="other-visible-text",confidence=.4,view=1))
        fw,fh=800,450
        w=math.floor(exact["right"]*fw)-math.ceil(exact["left"]*fw)
        h=math.floor((1-exact["bottom"])*fh)-math.ceil((1-exact["top"])*fh)
        def chunk(tag,data):
            return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data))
        signature=b"\x89PNG\r\n\x1a\n"
        ihdr=chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))
        idat=chunk(b"IDAT",zlib.compress(bytes((1+w*3)*h)))
        iend=chunk(b"IEND",b"")
        core=signature+ihdr+idat+iend
        annotated=signature+ihdr+chunk(b"iCCP",b"untrusted profile metadata")+idat+iend
        band["diagnostic"]={"frameWidth":fw,"frameHeight":fh,"png":base64.b64encode(annotated).decode("ascii")}
        return evidence,core,chunk,signature,ihdr,idat,iend

    def test_exact_glyph_diagnostic_is_pixel_only_and_never_accepts_selection(self):
        from copy import deepcopy
        good,core,chunk,signature,ihdr,idat,iend=self.glyph_fixture()
        refusal="band-local-filename-invalid-or-weak-other"
        self.assertEqual(mac.selected_long_file_refusal(good),refusal)
        self.assertEqual(base64.b64decode(mac.selected_glyph_diagnostic(good,refusal)),core)
        self.assertFalse(mac.selected_long_file(good))
        self.assertIsNone(mac.selected_glyph_diagnostic(good,"band-local-filename-absent"))
        for change in ("no-exact","credible-other","outside","same-view","duplicate","malformed","unknown", "missing-title","missing-footer","wrong-dimensions","text-metadata","trailing","unknown-chunk","bad-crc","invalid-pixels"):
            with self.subTest(change=change):
                bad=deepcopy(good);band=bad["bands"][0];exact,weak=band["names"]
                if change=="no-exact":band["names"]=[weak]
                elif change=="credible-other":weak["confidence"]=.95
                elif change=="outside":weak["left"]-=.002
                elif change=="same-view":weak["view"]=exact["view"]
                elif change=="duplicate":band["names"].append(dict(exact))
                elif change=="malformed":weak["bottom"]=float("nan")
                elif change=="unknown":weak["text"]="PRIVATE"
                elif change=="missing-title":band["titles"]=[]
                elif change=="missing-footer":bad["before"]=[]
                elif change=="wrong-dimensions":band["diagnostic"]["frameWidth"]=1000
                elif change=="text-metadata":band["diagnostic"]["png"]=base64.b64encode(signature+ihdr+chunk(b"tEXt",b"private")+idat+iend).decode()
                elif change=="trailing":band["diagnostic"]["png"]=base64.b64encode(core+b"private").decode()
                elif change=="unknown-chunk":band["diagnostic"]["png"]=base64.b64encode(signature+ihdr+chunk(b"abcd",b"private")+idat+iend).decode()
                elif change=="bad-crc":band["diagnostic"]["png"]=base64.b64encode(core[:-1]+b"\0").decode()
                elif change=="invalid-pixels":band["diagnostic"]["png"]=base64.b64encode(signature+ihdr+chunk(b"IDAT",b"not compressed")+iend).decode()
                self.assertIsNone(mac.selected_glyph_diagnostic(bad,refusal))
                self.assertFalse(mac.selected_long_file(bad))

    def test_glyph_refusal_stages_are_fixed_and_do_not_change_refusal(self):
        from copy import deepcopy
        good,*_=self.glyph_fixture()
        refusal="band-local-filename-invalid-or-weak-other"
        for stage in ("name-pair","field-shape","exact-weak-pair","finite-fields",
                      "exact-confidence","other-confidence","distinct-view","weak-contained","exact-contained",
                      "scope","crop-metadata","crop-dimensions","pixel-png"):
            with self.subTest(stage=stage):
                bad=deepcopy(good);band=bad["bands"][0];exact,weak=band["names"]
                if stage=="name-pair": band["names"]=[weak]
                elif stage=="field-shape": weak["PRIVATE-SENTINEL"]=True
                elif stage=="exact-weak-pair": weak["text"]="PRIVATE-SENTINEL"
                elif stage=="finite-fields": weak["blue"]=float("nan")
                elif stage=="exact-confidence": exact["confidence"]=.64
                elif stage=="other-confidence": weak["confidence"]=.95;weak["right"]=weak["left"]
                elif stage=="distinct-view": weak["view"]=exact["view"]
                elif stage=="weak-contained": weak["left"]-=.002
                elif stage=="exact-contained":
                    for item in (exact,weak):
                        width=item["right"]-item["left"]
                        item["left"]=band["left"]-.003
                        item["right"]=item["left"]+width
                elif stage=="scope": band["titles"]=[]
                elif stage=="crop-metadata": band.pop("diagnostic")
                elif stage=="crop-dimensions": band["diagnostic"]["frameWidth"]=1
                elif stage=="pixel-png": band["diagnostic"]["png"]="PRIVATE-SENTINEL"
                stages=[]
                self.assertEqual(mac.selected_long_file_refusal(bad),refusal)
                self.assertIsNone(mac.selected_glyph_diagnostic(bad,refusal,stages))
                self.assertEqual(mac.glyph_refusal_stage(stages),stage)
                self.assertNotIn("PRIVATE-SENTINEL",str(stages))
                self.assertFalse(mac.selected_long_file(bad))
        self.assertEqual(mac.glyph_refusal_stage(["name-pair","scope","crop-metadata","field-shape"]),"crop-metadata")
        self.assertEqual(mac.glyph_refusal_stage(["PRIVATE-SENTINEL"]),"scope")

    def test_scoped_glyph_export_does_not_change_refusal_or_recapture(self):
        import os
        for mode in ("disposable","not-disposable","fixture-changed","dialog-gone","foreground-changed","diagnostic-error","log-error"):
            with self.subTest(mode=mode),tempfile.TemporaryDirectory() as temp:
                desk=object.__new__(mac.Chooser)
                desk.word,desk.window="chosen",7
                desk.files=mac.chosen.chosen.put(Path(temp)/"files").resolve()
                path=str(desk.files/"HUGEDATA.txt")
                evidence,core,*_=self.glyph_fixture();bands=evidence.pop("bands")
                captures=[];seen=[];sent=[];checks=[]
                exact=desk.exact_long_fixture
                def fixture(value):
                    checks.append(value)
                    return False if mode=="fixture-changed" and seen else exact(value)
                desk.exact_long_fixture=fixture
                desk.dialog=lambda:not(mode=="dialog-gone" and seen)
                def local(_modal,_fresh):seen.append(True);return bands
                # The foreground check immediately after OCR still passes;
                # only the final diagnostic binding can become unavailable.
                fronts=[]
                def front(**_kw):
                    fronts.append(bool(seen))
                    return (8 if mode=="foreground-changed" and fronts.count(True)>1 else 7),"app"
                desk.desktop=types.SimpleNamespace(front=front,screenshot=lambda _pid,p:captures.append(p.name) or True,
                    selection_vision=lambda *_args:evidence,selection_band_vision=local)
                desk.hand=lambda keys:sent.extend(keys)
                desk.need=self.assertTrue
                diagnostic=mac.selected_glyph_diagnostic
                if mode=="diagnostic-error":
                    def diagnostic(*_args): raise ValueError("PRIVATE-SENTINEL")
                actual_print=print
                def log(*args,**kwargs):
                    if mode=="log-error" and str(args[0]).startswith("PACKAGED_CHOOSER_GLYPH_"):
                        raise OSError("PRIVATE-SENTINEL")
                    actual_print(*args,**kwargs)
                with mock.patch("builtins.print",log),mock.patch.object(mac,"selected_glyph_diagnostic",diagnostic),mock.patch.dict(os.environ,{"LIMINAL_DISPOSABLE_DESKTOP":"1" if mode!="not-disposable" else "0"}),contextlib.redirect_stdout(io.StringIO()) as output:
                    self.assertFalse(desk.selected_long_transition(Path(temp)/"chooser.png",Path(temp)/"go-to.png",Path(temp)/"accepted.png",path))
                self.assertEqual(captures,["selected.png"])
                self.assertEqual(sent,[])
                self.assertIn("band-local-filename-invalid-or-weak-other",output.getvalue())
                emitted=[line.split(" ",2)[2] for line in output.getvalue().splitlines() if line.startswith("PACKAGED_CHOOSER_GLYPH_PNG ")]
                if mode=="disposable":self.assertEqual(base64.b64decode("".join(emitted)),core)
                else:
                    self.assertFalse(emitted)
                    if mode!="log-error":
                        self.assertIn("stage="+("diagnostic-error" if mode=="diagnostic-error" else "binding-refused"),output.getvalue())
                self.assertNotIn("PRIVATE-SENTINEL",output.getvalue())

    def test_selected_row_active_open_exact_folder_and_same_geometry(self):
        from copy import deepcopy
        good=self.evidence()
        self.assertTrue(mac.selected_long_file(good))
        def mutated(index=None, **changes):
            result=deepcopy(good)
            if index is not None:result["after"][index].update(changes)
            return result
        negatives=[
            mutated(3,text="HUGEDATA.tx"), mutated(3,text="long.txt"),
            mutated(3,text="hugedata.txt"), mutated(3,confidence=.64),
            mutated(3,blue=.54), mutated(3,blue=.0), mutated(3,modalBlue=.6),
            mutated(1,blue=.54), mutated(1,modalBlue=.6),
            mutated(1,blue=float("nan")),mutated(1,blue=True),
            mutated(0,blue=.11), mutated(2,text="other"),
            mutated(3,left=.80,right=.82), mutated(3,left=.65,right=.67),
            mutated(3,bottom=.35,top=.36), mutated(1,left=.79,right=.81),
            mutated(3,bottom=.77,top=.78),
        ]
        for index in range(4):
            result=deepcopy(good); result["after"].pop(index);negatives.append(result)
        result=deepcopy(good);result["after"].append(self.box("Go to Folder",.50,.60));negatives.append(result)
        result=deepcopy(good);result["after"].append(self.box("HUGEDATA.txt",.52,.59,.95,0.));negatives.append(result)
        result=deepcopy(good);result["before"][0].update(bottom=.20,top=.21);negatives.append(result)
        result=deepcopy(good);result["before"].pop();negatives.append(result)
        result=deepcopy(good);result["after"][3].pop("modalBlue");negatives.append(result)
        for index, bad in enumerate(negatives+[None,{},{"before":[],"after":[]}]):
            with self.subTest(index=index):self.assertFalse(mac.selected_long_file(bad))

    def test_missing_disabled_baseline_open_requires_two_stable_native_footer_anchors(self):
        from copy import deepcopy
        good=self.evidence()
        good["before"].pop()
        for rows in good.values():
            # Manually measured geometry from actual Intel job160790332942
            # screenshot, not claimed Apple Vision OCR output.
            rows.extend([self.box("New Folder",.400,.361,w=.040),
                         self.box("Show Options",.457,.361,w=.048)])
        self.assertTrue(mac.selected_long_file(good))
        self.assertIsNone(mac.selected_long_file_refusal(good))
        def mutate(which,index, **changes):
            bad=deepcopy(good);bad[which][index].update(changes);return bad
        negatives=[
            mutate("before",1,left=.45,right=.49),
            mutate("after",-1,bottom=.50,top=.51),
            mutate("before",2,text="Show Other"),
            mutate("after",1,blue=.54),
            mutate("after",1,modalBlue=.30),
            mutate("after",3,modalBlue=.30),
            mutate("after",3,blue=.54),
            mutate("after",3,text="gone.txt"),
            mutate("after",2,text="Other"),
            mutate("before",0,left=.23,right=.25),
        ]
        for part in ("before","after"):
            for i in (-1,-2):
                bad=deepcopy(good);bad[part].pop(i);negatives.append(bad)
        bad=deepcopy(good);bad["before"].append(self.box("Open",.75,.65));negatives.append(bad)
        bad=deepcopy(good);bad["before"].append(self.box("New Folder",.50,.365));negatives.append(bad)
        bad=deepcopy(good);bad["after"].append(self.box("Go To Folder",.50,.55));negatives.append(bad)
        for index,bad in enumerate(negatives):
            with self.subTest(index=index):
                self.assertFalse(mac.selected_long_file(bad))
                self.assertIsInstance(mac.selected_long_file_refusal(bad),str)

    def test_crop_views_dedupe_only_distinct_overlapping_observations(self):
        from copy import deepcopy
        good=self.evidence()
        for rows in good.values():
            for row in rows: row["view"]=0
        good["after"].append(dict(good["after"][1],view=4,confidence=.99,left=.671))
        good["after"].append(dict(good["after"][2],view=1,text="files",confidence=.99))
        good["after"].append(dict(good["after"][3],view=2,confidence=.99))
        self.assertTrue(mac.selected_long_file(good))
        for row in (
            dict(good["after"][1],view=0),  # Native duplicate in same view.
            dict(good["after"][1],view=1,left=.73,right=.75),
            dict(good["after"][2],view=0,text="files"),
            dict(good["after"][3],view=0),
            dict(good["after"][3],view=2,left=.50,right=.52),
            dict(good["after"][3],view=9),
            dict(good["after"][3],view=True),
            dict(good["after"][3],view=3,blue=0.),
            dict(good["after"][1],view=3,modalBlue=.9),
        ):
            bad=deepcopy(good);bad["after"].append(row)
            self.assertFalse(mac.selected_long_file(bad), row)

    def test_credible_gray_or_unknown_selected_row_duplicates_never_disappear(self):
        from copy import deepcopy
        good=self.evidence()
        for rows in good.values():
            for row in rows: row["view"]=0
        self.assertTrue(mac.selected_long_file(good))  # actual disjoint nonblue preview
        row=good["after"][3]
        for other in (
            dict(row,blue=0.),
            {k:v for k,v in row.items() if k!="blue"},
            dict(row,view=2,left=row["left"]+.007,right=row["right"]+.007,blue=0.),
            dict(row,view=2,left=row["left"]+.007,right=row["right"]+.007,blue=None),
            dict(row,left=row["left"]+.025,right=row["right"]+.025,blue=0.),
        ):
            bad=deepcopy(good);bad["after"].append(other)
            self.assertEqual(mac.selected_long_file_refusal(bad),"selected-row-ambiguous")

    def test_outside_geometry_credible_baseline_open_must_not_become_absent(self):
        from copy import deepcopy
        good=self.evidence()
        good["before"].pop()
        for rows in good.values():
            rows.extend([self.box("New Folder",.400,.361,w=.040),
                         self.box("Show Options",.457,.361,w=.048)])
        self.assertTrue(mac.selected_long_file(good))
        for row in (
            self.box("Open",.90,.361),
            self.box("Open",.10,.361),
            self.box("Open",.678,.91),
            self.box("Open",.678,.361,w=.16),
        ):
            for include_good_open in (False,True):
                bad=deepcopy(good);bad["before"].append(row)
                if include_good_open: bad["before"].append(self.box("Open",.678,.36))
                self.assertEqual(mac.selected_long_file_refusal(bad),"baseline-open-moved-or-ambiguous")

    def test_fixture_identity_and_exact_bytes(self):
        with tempfile.TemporaryDirectory() as temp:
            desk=object.__new__(mac.Chooser)
            desk.files=mac.chosen.chosen.put(Path(temp)/"files").resolve()
            path=desk.files/"HUGEDATA.txt"
            self.assertTrue(desk.exact_long_fixture(str(path)))
            self.assertFalse(desk.exact_long_fixture(str(desk.files/"letter.md")))
            self.assertFalse(desk.exact_long_fixture(str(desk.files)+"/../files/HUGEDATA.txt"))
            for wrong_name in ("long.txt", "hugedata.txt", "HUGEDATA.tx"):
                wrong=desk.files/wrong_name
                wrong.write_bytes(path.read_bytes())
                self.assertFalse(desk.exact_long_fixture(str(wrong)))
            path.write_bytes(b"b"*8193)
            self.assertFalse(desk.exact_long_fixture(str(path)))
            path.unlink()
            path.symlink_to(desk.files/"letter.md")
            self.assertFalse(desk.exact_long_fixture(str(path)))

    def test_empty_local_name_allows_only_one_read_only_recapture(self):
        from copy import deepcopy
        for mode in ("absent", "twice-absent", "weak", "duplicate", "conflicting", "crop",
                     "broad-conflict", "modal", "title", "fixture", "foreground", "unavailable",
                     "incomplete", "malformed-status", "observer-unavailable",
                     "inactive", "ineligible", "malformed-name-list", "weak-other"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as temp:
                desk=object.__new__(mac.Chooser)
                desk.files=mac.chosen.chosen.put(Path(temp)/"files").resolve()
                path=str(desk.files/"HUGEDATA.txt")
                base=self.band_evidence()
                good=deepcopy(base);bands=good.pop("bands")
                first=deepcopy(bands);row=first[0]["names"][0]
                first[0]["names"]=[]
                if mode=="weak":first[0]["names"]=[dict(row,confidence=.64)]
                if mode=="duplicate":first[0]["names"]=[row,dict(row)]
                if mode=="conflicting":first[0]["names"]=[row,dict(row,text="other-visible-text",view=1)]
                if mode=="crop":first[0]["names"]=[dict(row,left=.42,right=.45)]
                if mode=="inactive":first[0]["names"]=[dict(row,blue=.54)]
                if mode=="ineligible":first[0]["names"]=[dict(row,left=.487,right=.488)]
                if mode=="malformed-name-list":first[0]["names"]=None
                if mode=="weak-other":first[0]["names"]=[dict(row,text="other-visible-text",confidence=.64)]
                if mode=="broad-conflict":good["after"].append(dict(row,blue=0.,view=3))
                if mode=="modal":good["after"].append(self.box("Go to Folder",.5,.6))
                if mode=="title":first[0]["titles"]=[]
                if mode=="unavailable":first[0].pop("localizedComplete")
                if mode=="incomplete":first[0]["localizedComplete"]=False
                if mode=="malformed-status":first[0]["localizedComplete"]=1
                seen=[];captures=[]
                desk.window=7
                def local(modal,fresh):
                    self.assertEqual(modal.name,"go-to.png")
                    seen.append(fresh.name)
                    if mode=="fixture":Path(path).write_bytes(b"wrong")
                    if mode=="observer-unavailable":return None
                    return first if len(seen)==1 or mode=="twice-absent" else bands
                desk.desktop=types.SimpleNamespace(
                    screenshot=lambda _pid,p:captures.append(p.name) or True,
                    selection_vision=lambda *_args:good,selection_band_vision=local,
                    front=lambda **_kw:(8 if mode=="foreground" and seen else 7,"app"))
                desk.need=self.assertTrue;desk.dialog=lambda:True
                # Any input, including Return, is prohibited here.
                desk.hand=lambda *_:self.fail("observation sent keys")
                if mode=="foreground":
                    with self.assertRaises(AssertionError):
                        desk.selected_long_transition(Path(temp)/"chooser.png",Path(temp)/"go-to.png",Path(temp)/"accepted.png",path)
                else:
                    actual=desk.selected_long_transition(Path(temp)/"chooser.png",Path(temp)/"go-to.png",Path(temp)/"accepted.png",path)
                    self.assertEqual(actual,mode=="absent")
                self.assertEqual(captures,["selected.png","selected-again.png"] if mode in ("absent","twice-absent") else ["selected.png"])

    def test_native_band_observation_is_read_only_same_frame_and_one_final_return(self):
        item=VisualPathReadiness.item
        for mode in ("exact","wrong-band","foreground","wrong-fixture"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as temp:
                desk=object.__new__(mac.Chooser)
                desk.files=mac.chosen.chosen.put(Path(temp)/"files").resolve()
                path=str(desk.files/"HUGEDATA.txt")
                evidence=self.band_evidence();bands=evidence.pop("bands")
                if mode=="wrong-band":bands[0]["names"][0]["text"]="other-visible-text"
                if mode=="wrong-fixture":Path(path).write_bytes(b"b"*8193)
                sent=[];seen=[]
                desk.word,desk.window,desk.again="chosen",7,4
                def local(modal,fresh):
                    self.assertEqual((modal.name,fresh.name),("go-to.png","selected.png"))
                    seen.append(True)
                    return bands
                desk.desktop=types.SimpleNamespace(focused_field=lambda _pid:None,
                    screenshot=lambda _pid,_path:True,
                    vision=lambda file:{"chooser.png":[item("Cancel",.63,.37,.92)],
                        "go-to.png":[item("Go to Folder"),item("Cancel",.63,.37,.75)],
                        "accepted.png":[item("Cancel",.63,.37,.75),item("Open"),item("HUGEDATA.txt")]}[file.name],
                    windows=lambda _pid:"chooser",sheet_shape=lambda _pid:None,
                    copy_sentinel=lambda _value:sent.append("sentinel") or True,
                    copy_text=lambda **_kw:path.encode("ascii"),
                    selection_vision=lambda *_args:evidence,selection_band_vision=local,
                    front=lambda **_kw:(8 if mode=="foreground" and seen else 7,"app"))
                desk.hand=lambda keys:sent.extend(keys)
                desk.until=lambda _seconds,observe:observe()
                desk.need=self.assertTrue;desk.shot=lambda _name:None
                desk.gone=lambda:False;desk.dialog=lambda:True
                desk.finish=lambda key:sent.append("finish:"+key)
                if mode=="exact":
                    desk.answer(path,"choose HUGEDATA.txt")
                    self.assertEqual(sent.count("key code 36"),2)
                    self.assertEqual(seen,[True])
                else:
                    with self.assertRaises(AssertionError):desk.answer(path,"choose HUGEDATA.txt")
                    self.assertEqual(sent.count("key code 36"),1)
                    self.assertEqual(seen,[] if mode=="wrong-fixture" else [True])
                self.assertNotIn("finish:key code 36",sent)

    def test_exact_copy_then_only_one_selection_return(self):
        item=VisualPathReadiness.item
        base=[item("Cancel",.63,.37,.92)]
        modal=[item("Go to Folder"),item("Cancel",.63,.37,.75)]
        # Force original dimming proof to refuse; new positive state is
        # independently observed only after the exact path was typed/copied.
        after=[item("Cancel",.63,.37,.75),item("Open"),item("HUGEDATA.txt")]
        for mode in ("correct","footer-proof","wrong-copy","bad-fixture","wrong-selection","ambiguous-row","contradictory-open","foreground","stale-dialog"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as temp:
                desk=object.__new__(mac.Chooser)
                desk.files=mac.chosen.chosen.put(Path(temp)/"files").resolve()
                path=str(desk.files/"HUGEDATA.txt")
                evidence=self.evidence()
                sent=[];during=[];seen=[]
                if mode=="bad-fixture":Path(path).write_bytes(b"b"*8193)
                if mode=="wrong-selection":evidence["after"][3]["text"]="other.txt"
                if mode=="ambiguous-row":
                    evidence["after"].append(dict(evidence["after"][3],blue=0.))
                if mode in ("footer-proof","contradictory-open"):
                    evidence["before"].pop()
                    for rows in evidence.values():
                        rows.extend([self.box("New Folder",.400,.361,w=.040),
                                     self.box("Show Options",.457,.361,w=.048)])
                    if mode=="contradictory-open":
                        evidence["before"].append(self.box("Open",.90,.361))
                desk.word,desk.window,desk.again="chosen",7,4
                def selection(*files):
                    self.assertEqual([f.name for f in files],["chooser.png","go-to.png","selected.png"])
                    seen.append(True)
                    return evidence
                def front(**_kw):
                    return (8 if mode=="foreground" and seen else 7),"app"
                desk.desktop=types.SimpleNamespace(focused_field=lambda _pid:None,
                    screenshot=lambda _pid,_path:True,
                    vision=lambda file:{"chooser.png":base,"go-to.png":modal,"accepted.png":after}[file.name],
                    windows=lambda _pid:"chooser",sheet_shape=lambda _pid:None,
                    copy_sentinel=lambda value:sent.append("sentinel") or True,
                    copy_text=lambda **_kw:(path if mode!="wrong-copy" else path[:-1]).encode("ascii"),
                    selection_vision=selection,front=front)
                desk.hand=lambda keys:sent.extend(keys)
                desk.until=lambda _seconds,observe:observe()
                desk.need=self.assertTrue;desk.shot=lambda _name:None
                desk.gone=lambda:False
                desk.dialog=lambda:not(mode=="stale-dialog" and seen)
                desk.finish=lambda key:sent.append("finish:"+key)
                if mode in ("correct","footer-proof"):
                    desk.answer(path,"choose HUGEDATA.txt")
                    self.assertEqual(sent,[mac.GO_TO,f'keystroke "{path}"',"sentinel",mac.SELECT_ALL,mac.COPY,"key code 36","key code 36"])
                    self.assertEqual(seen,[True])
                else:
                    with self.assertRaises(AssertionError):desk.answer(path,"choose HUGEDATA.txt")
                    self.assertNotIn("finish:key code 36",sent)
                    self.assertEqual(sent.count("key code 36"),0 if mode=="wrong-copy" else 1)
                    if mode in ("wrong-copy","bad-fixture"):self.assertFalse(seen)


class CopySettling(unittest.TestCase):
    path = "/tmp/files/HUGEDATA.txt"
    sentinel = "liminal-chooser-unique"

    def desk(self, copied, fronts=None, advance=0., frozen=False):
        desk=object.__new__(mac.Chooser)
        desk.window,desk.need=7,self.assertTrue
        clock=[100.]
        observations=[]
        replies=iter(copied)
        leaders=iter(fronts) if fronts is not None else None
        def front(*,patience):
            self.assertGreater(patience,0)
            self.assertLessEqual(patience,3)
            observations.append("front")
            return (next(leaders) if leaders is not None else 7,"app")
        def read(*,patience):
            self.assertGreater(patience,0)
            self.assertLessEqual(patience,3)
            observations.append("read")
            clock[0]+=advance
            value=next(replies)
            if isinstance(value,Exception): raise value
            return value
        def sleep(seconds):
            self.assertGreater(seconds,0)
            self.assertLessEqual(seconds,.25)
            observations.append("sleep")
            if not frozen: clock[0]+=seconds
        desk.desktop=types.SimpleNamespace(front=front,copy_text=read)
        return desk,observations,clock,sleep

    def check(self,copied,expected_error=None,fronts=None,advance=0.,frozen=False):
        desk,trace,clock,sleep=self.desk(copied,fronts,advance,frozen)
        with mock.patch.object(mac.time,"monotonic",lambda:clock[0]),mock.patch.object(mac.time,"sleep",sleep):
            if expected_error is None: desk.settled_copy(self.path,self.sentinel)
            else:
                with self.assertRaisesRegex(AssertionError,expected_error): desk.settled_copy(self.path,self.sentinel)
        return trace

    def test_only_empty_or_exact_unchanged_sentinel_can_settle(self):
        self.assertEqual(self.check([self.sentinel.encode(),b"",self.path.encode()]),
                         ["front","read","front","sleep","front","read","front","sleep","front","read","front"])
        self.assertEqual(self.check([self.path.encode()]),["front","read","front"])

    def test_wrong_bytes_fail_immediately_no_poll_even_if_exact_follows(self):
        for wrong in (b"liminal-chooser-other", b"wrong", self.path.encode()+b"\n",
                      self.path.upper().encode(), b"\xff", self.sentinel.encode()+b"\0", None):
            with self.subTest(wrong=wrong):
                self.assertEqual(self.check([wrong,self.path.encode()],"exact fixture path"),
                                 ["front","read","front"])

    def test_canonical_alias_uri_and_basename_are_diagnostic_failures_not_success(self):
        for raw, kind in [
            (b"/private/tmp/files/HUGEDATA.txt", "private-prefix-alias"),
            (b"file:///tmp/files/HUGEDATA.txt", "file-url"),
            (b"HUGEDATA.txt", "basename-only"),
            (self.path.encode()+b"\n", "exact-plus-line-ending"),
            (b"confidential-clipboard-data", "other"),
        ]:
            with self.subTest(kind=kind), contextlib.redirect_stdout(io.StringIO()) as printed:
                self.assertEqual(self.check([raw,self.path.encode()],"exact fixture path"),
                                 ["front","read","front"])
            observation=printed.getvalue()
            self.assertIn("PACKAGED_CHOOSER_COPY_REFUSAL "+kind, observation)
            self.assertNotIn(raw.decode(), observation)
            self.assertNotIn(self.path, observation)
        # Exact expected spelling still passes, with the same one read.
        with contextlib.redirect_stdout(io.StringIO()) as printed:
            self.assertEqual(self.check([self.path.encode()]), ["front","read","front"])
        self.assertEqual(printed.getvalue(),"")

    def test_foreground_pid_before_and_after_every_read(self):
        self.assertEqual(self.check([self.path.encode()],"foreground app",fronts=[8]),["front"])
        self.assertEqual(self.check([self.path.encode()],"foreground app",fronts=[7,8]),["front","read","front"])
        self.assertEqual(self.check([b"",self.path.encode()],"foreground app",fronts=[7,7,None]),
                         ["front","read","front","sleep","front"])

    def test_budget_and_maximum_reads_never_accept_late_exact(self):
        self.assertEqual(self.check([self.path.encode()],"settlement budget",advance=3.1),["front","read"])
        trace=self.check([b""]*12+[self.path.encode()],"read limit",frozen=True)
        self.assertEqual(trace.count("read"),12)
        self.assertEqual(trace.count("front"),24)
        trace=self.check([b"",self.path.encode()],"settlement budget",advance=1.6)
        self.assertEqual(trace.count("read"),2)

    def test_bounded_actual_native_functions_return_raw_clipboard_bytes(self):
        with mock.patch.object(keys,"front",return_value=(7,"app")) as front, \
             mock.patch.object(mac.clipboard.MacDesk,"board",return_value=b"exact\n") as board:
            desktop=mac.Mac()
            self.assertEqual(desktop.front(patience=.5),(7,"app"))
            self.assertEqual(desktop.copy_text(patience=.25),b"exact\n")
            front.assert_called_once_with(patience=.5)
            board.assert_called_once_with("pbpaste",patience=.25)


if __name__ == "__main__":
    unittest.main()
