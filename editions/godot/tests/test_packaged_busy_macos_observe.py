"""Pure local fixtures for Busy OCR categories; no native keyboard or app."""
import contextlib
import io
import math
import types
import tempfile
from pathlib import Path
import unittest
from unittest import mock

from packaged_busy_macos_observe import (
    FOREIGN, STATES, STEPS, busy_desk, busy_observation_summary, busy_proof,
)
from packaged_work_macos_observe import REQUIRED, NEXUS_HEADING


def rows(state):
    labels = STATES[state] if state in STATES else REQUIRED[state]
    return [{"text":label,"confidence":.9,"x":.72,"y":.85-i*.075}
            for i,label in enumerate(labels)]


def observation(state):
    return {"crop":{"left":.55,"right":.95,"bottom":.08,"top":.98},
            "full":rows(state),"pane":rows(state)}


class BusyDiagnostic(unittest.TestCase):
    def test_crew_heading_separator_is_typographic_in_both_proofs_and_vetoes(self):
        for state in ("crew-permissions", "crew-hr"):
            for separator in (" · ", " • ", " "):
                value = observation(state)
                for group in ("full", "pane"):
                    value[group][2]["text"] = "Crew Quarters"+separator+"optional model chat"
                self.assertTrue(busy_proof(value,state))
                self.assertIn("result=accepted",busy_observation_summary(value,state))
                foreign = observation("hire")
                foreign["pane"].append(value["pane"][2])
                self.assertFalse(busy_proof(foreign,"hire"))
                value["full"].append(rows(state)[2])
                self.assertFalse(busy_proof(value,state))
            for wrong in ("Crew Quarters", "Crew Quarters model chat", "Crew Quarters mandatory model chat",
                          "Crew Quarters · optional model chat extra", "Crew Quarters · Local Identities"):
                value = observation(state)
                for group in ("full", "pane"):
                    value[group][2]["text"] = wrong
                self.assertFalse(busy_proof(value,state))
            value = observation(state)
            for group in ("full", "pane"):
                value[group][2].update(text="Crew Quarters optional model chat",confidence=.64)
            self.assertFalse(busy_proof(value,state))

    def test_fixed_exact_witness_counts_and_geometry_keep_original_proofs(self):
        for state in ("nexus","directory",*STATES):
            value=observation(state)
            self.assertTrue(busy_proof(value,state),state)
            report=busy_observation_summary(value,state)
            self.assertIn("geometry=pass width=0.400 height=0.900",report,state)
            self.assertIn("result=accepted",report,state)
            for prefix in ("full=[","pane=["):
                counts=report.split(prefix,1)[1].split("]",1)[0].split(", ")
                self.assertEqual(counts,[r["text"]+":1/1" for r in value["full"]],state)
            self.assertEqual(report.count("layout=complete"),2,state)
            private="PRIVATE_VISION_SENTINEL employee file path"
            value["full"].append({**value["full"][0],"text":private})
            self.assertTrue(busy_proof(value,state),state)
            self.assertNotIn(private,busy_observation_summary(value,state))
            # Incomplete passes cannot be pooled. Diagnostic includes exact
            # missing label counts but never treats the trace as authority.
            value=observation(state)
            a=value["full"]
            value["full"]=a[:-1]
            value["pane"]=a[-1:]
            self.assertFalse(busy_proof(value,state),state)
            report=busy_observation_summary(value,state)
            self.assertIn("layout=incomplete",report)
            self.assertNotIn("result=accepted",report)
        n=observation("nexus")
        n["full"].append({**n["full"][0],"y":.94})
        self.assertFalse(busy_proof(n,"nexus"))
        self.assertIn("01 The Nexus:2/2",busy_observation_summary(n,"nexus"))
        self.assertIn("result=duplicate-witness",busy_observation_summary(n,"nexus"))

    def test_old_and_new_nexus_labels_are_hard_vetoes_for_busy_states(self):
        for name,category in (("Offline sample check (not AI)","nexus-old-check"),
                              ("Offline scripted sample check","nexus-scripted-check"),(NEXUS_HEADING,"nexus-heading")):
            self.assertIn(name,FOREIGN)
            for state in STATES:
                for group in ("full","pane"):
                    value=observation(state)
                    # A conflicting exact fixed label vetoes even when weak.
                    value[group].append({**value[group][0],"text":name,"confidence":.1})
                    self.assertFalse(busy_proof(value,state),(state,group,name))
                    report=busy_observation_summary(value,state)
                    self.assertIn("veto="+category,report)
                    self.assertIn("result=refused",report)
        for state,wrong,expected in (("hire","Reports to PRIVATE_UNKNOWN_LEAD","lead-conflicts=1"),
                                    ("hire","Keyboard focus: PRIVATE_FILE_NAME","focus=2/1"),
                                    ("named","Wren","name-case=1")):
            value=observation(state)
            value["pane"].append({**value["pane"][0],"text":wrong,"confidence":.2})
            self.assertFalse(busy_proof(value,state),state)
            report=busy_observation_summary(value,state)
            self.assertIn(expected,report)
            self.assertNotIn(wrong,report)

    def test_diagnostic_categories_do_not_relax_geometry_or_cross_pass_veto(self):
        value=observation("hire")
        value["crop"]={"left":.6,"right":.85,"bottom":.08,"top":.98}
        self.assertFalse(busy_proof(value,"hire"))
        self.assertIn("geometry=refused width=0.250 height=0.900",busy_observation_summary(value,"hire"))
        self.assertIn("result=maximized-geometry",busy_observation_summary(value,"hire"))
        value=observation("hire")
        value["pane"][0]["x"]+=.04
        self.assertFalse(busy_proof(value,"hire"))
        self.assertIn("witness-position-conflicts=1",busy_observation_summary(value,"hire"))
        value=observation("hire")
        value["full"][0]["confidence"]=.2
        self.assertTrue(busy_proof(value,"hire"))  # still one complete pane proof
        self.assertIn("full=[07  HR Department:0/1",busy_observation_summary(value,"hire"))
        value["pane"][0]["confidence"]=.2
        self.assertFalse(busy_proof(value,"hire"))
        self.assertIn("layout=incomplete",busy_observation_summary(value,"hire"))

    def test_whole_malformed_observations_fixed_unavailable_and_no_proof(self):
        valid=observation("hire")
        invalid=[None,[],{}, {**valid,"extra":"PRIVATE_SHAPE"},
                 {**valid,"crop":{"left":0,"right":1,"top":1,"bottom":10**1000}},
                 {**valid,"crop":{"left":.9,"right":.5,"top":.9,"bottom":.1}},
                 {**valid,"full":[None]}, {**valid,"pane":valid["pane"]*100},
                 {**valid,"full":[{**valid["full"][0],"text":"PRIVATE_LONG"*8193}]},
                 {**valid,"pane":[{**valid["pane"][0],"x":.1}]}]
        for x in (True,None,math.nan,math.inf,-math.inf,10**1000,-1,1.1,".9"):
            invalid.append({**valid,"full":[{**valid["full"][0],"confidence":x}]})
        for value in invalid:
            for state in ("nexus","directory","hire"):
                self.assertEqual(busy_observation_summary(value,state),"unavailable")
                self.assertFalse(busy_proof(value,state))
        self.assertEqual(busy_observation_summary(valid,"PRIVATE_STATE"),"unavailable")
        self.assertFalse(busy_proof(valid,[]))

    def test_same_frame_diagnostic_does_not_replay_or_send_after_refusal(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        lease=Path(tmp.name)/"colony-v1.json.writer"/"owner";lease.parent.mkdir();lease.write_bytes(b"a"*48)
        class Original:
            def __init__(self,observations):
                self.starts=1;self.window=123;self.kept="profile";self.sent=[];self.trace=[];self.keys=self.interrupted=0
                self.data=Path(tmp.name);self.observations=iter(observations);self.notices=[]
                self.process=types.SimpleNamespace(pid=123,poll=lambda:None)
                self.desktop=types.SimpleNamespace(front=lambda:(123,"app"),held=lambda:[],
                    screenshot=self.screenshot,work_vision=self.vision,work_picture=self.picture_bytes)
            def screenshot(self,pid,path):
                self.trace.append(("screen",pid));path.write_bytes(b"exact OCR frame");return True
            def vision(self,path,pid):
                self.trace.append(("ocr",pid));assert path.read_bytes()==b"exact OCR frame";return next(self.observations)
            def picture_bytes(self,path):
                self.trace.append(("picture",path.read_bytes()));return path.read_bytes()
            def alive(self): pass
            def saved(self): return self.kept
            def need(self,ok,message):
                if not ok:raise AssertionError(message)
            def send(self,step):self.sent.append(step["name"]);self.keys+=step["times"]
            def beside(self,when):self.notices.append(when)
            def told_again(self,what):self.notices.append(what)
        name=STEPS[0][0];step={"name":name,"key":"F6","times":1}
        def desk(observations):
            result=busy_desk(Original)(observations);result.at=f"run 1, step 1, {name}";return result
        with mock.patch("packaged_busy_macos_observe.time.sleep") as sleep:
            observed=observation("nexus")
            observed["full"]=[{**observed["full"][0],"text":"PRIVATE_OCR_SENTINEL"}]
            d=desk([observed]);output=io.StringIO()
            with contextlib.redirect_stdout(output):
                with self.assertRaisesRegex(AssertionError,"No action was sent"): d.send(step)
            self.assertEqual(d.sent,[])
            self.assertEqual(d.trace,[("screen",123),("ocr",123),("picture",b"exact OCR frame")])
            self.assertEqual(d._busy_picture,b"exact OCR frame")
            self.assertIn("PACKAGED_BUSY_OBSERVATION nexus: refused",output.getvalue())
            self.assertIn("PACKAGED_BUSY_EVIDENCE nexus: geometry=pass",output.getvalue())
            self.assertIn("result=no-complete-full-nexus",output.getvalue())
            self.assertNotIn("PRIVATE_OCR_SENTINEL",output.getvalue())
            sleep.assert_called_once_with(1.5)
            d=desk([{"crop":{},"full":[],"pane":[]}]);output=io.StringIO()
            with contextlib.redirect_stdout(output):
                with self.assertRaisesRegex(AssertionError,"No action was sent"):d.send(step)
            self.assertIn("PACKAGED_BUSY_EVIDENCE nexus: unavailable",output.getvalue())
            self.assertEqual(d.sent,[])
            self.assertEqual(d.trace,[("screen",123),("ocr",123),("picture",b"exact OCR frame")])
            d=desk([observation("nexus"),observation("directory")]);d.send(step)
            self.assertEqual(d.sent,[name])
            self.assertEqual(d.trace,[("screen",123),("ocr",123)]*2)
            self.assertIsNone(d._busy_picture)

            d=desk([observation("nexus"),observation("nexus"),observation("directory"),observation("directory")])
            d.send(step);self.assertEqual(d.sent,[name,name]);self.assertEqual(len(d.notices),2)
            self.assertEqual(d.trace,[("screen",123),("ocr",123),("screen",123),("ocr",123),("picture",b"exact OCR frame"),("screen",123),("ocr",123)])
            d.at="run 1, step 2, to Crew Quarters"
            d.send({"name":"to Crew Quarters","key":"Tab","times":11})
            self.assertEqual(d.sent,[name,name,"to Crew Quarters"])
            self.assertEqual(d.trace[-2:],[("screen",123),("ocr",123)])

            for bad in (observation("crew-select"),{"crop":{},"full":[],"pane":[]}):
                d=desk([observation("nexus"),bad])
                with self.assertRaisesRegex(AssertionError,"no navigation or action was repeated"):d.send(step)
                self.assertEqual(d.sent,[name])
            d=desk([observation("nexus"),observation("nexus"),observation("nexus")])
            with self.assertRaisesRegex(AssertionError,"No action was sent"):d.send(step)
            self.assertEqual(d.sent,[name,name])
            d=desk([observation("nexus"),observation("nexus")])
            original=d.desktop.work_vision
            def changed(path,pid):
                result=original(path,pid)
                if d.sent:d.interrupted+=1
                return result
            d.desktop.work_vision=changed
            with self.assertRaisesRegex(AssertionError,"foreground or launched PID changed"):d.send(step)
            self.assertEqual(d.sent,[name])


if __name__=="__main__":
    unittest.main()
