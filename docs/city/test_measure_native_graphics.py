"""Data-contract tests and opt-in actual headless refusal/route prerequisites."""
import copy
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

import measure_native_graphics as proof


def fixture():
    phase = {"intervals_us": [16667] * 240, "last_frame_counters": {"objects": 200, "draw_calls": 87}}
    return {"schema": "liminal-native-graphics-raw/1", "platform": "Linux", "display_server": "X11", "method": "forward_plus", "driver": "vulkan", "adapter": "Synthetic data contract fixture", "vendor": None, "api_version": "1.3", "width": 960, "height": 600, "refresh_hz": 60.0, "vsync": 1, "max_fps": 0, "captures": False, "original": copy.deepcopy(phase), "high512": copy.deepcopy(phase)}


class DataContract(unittest.TestCase):
    def validate(self, raw):
        return proof.validate_raw(json.dumps(raw), "forward_plus", False)

    def test_known_nearest_rank_and_no_outlier_discard(self):
        values = list(range(1000,1240))
        values[-1] = 250_000
        result = proof.summarize(values)
        self.assertEqual(result["samples"], 240)
        self.assertEqual(result["elapsed_us"], sum(values))
        self.assertEqual(result["p50_ms"], 1.119)
        self.assertEqual(result["p95_ms"], 1.227)
        self.assertEqual(result["p99_ms"], 1.237)
        self.assertEqual(result["max_ms"], 250.0)
        self.assertEqual(result["observed_draws_per_second"], round(240e6/sum(values),3))

    def test_bad_interval_shapes_and_bounds(self):
        for bad in ([], [1]*239, [1]*241, tuple([1]*240), [True]*240, [1.0]*240, [0]*240, [-1]*240, [10_000_001]+[1]*239, [1_000_000]*240, [str(1)]*240):
            with self.subTest(sample_type=type(bad).__name__, size=len(bad)), self.assertRaises(proof.Refused):
                proof.summarize(bad)
        self.assertEqual(proof.summarize([1]*240)["p99_ms"], .001)
        self.assertEqual(proof.summarize([10_000_000]+[1]*239)["max_ms"], 10_000.0)

    def test_honest_unknown_omitted_counters(self):
        row=fixture();row["refresh_hz"]=None;row["original"]["last_frame_counters"]={}
        cooked=self.validate(row)
        self.assertIsNone(cooked["vendor"])
        self.assertIsNone(cooked["refresh_hz"])
        self.assertEqual(cooked["original"]["last_frame_counters"], {})
        self.assertEqual(cooked["original"]["cadence"]["samples"], 240)
        self.assertIn("not GPU execution time",cooked["measurement"])

    def test_schema_metadata_and_software_refusal(self):
        changes={"schema":"other", "platform":"headless", "display_server":"headless", "method":"gl_compatibility", "width":1920, "height":True, "refresh_hz":float('nan'), "vsync":4, "max_fps":-1, "captures":True, "driver":"dummy", "adapter":"llvmpipe (LLVM 20)", "vendor":"Microsoft Basic Render Driver", "api_version":"\x01", "unknown":True}
        for name,bad in changes.items():
            row=fixture();row[name]=bad
            with self.subTest(name=name), self.assertRaises(proof.Refused): self.validate(row)
        for field in ("adapter","driver","platform"):
            row=fixture();row[field]=None
            with self.subTest(field=field), self.assertRaises(proof.Refused): self.validate(row)

    def test_duplicate_and_invalid_raw_receipts(self):
        raw=json.dumps(fixture())
        for bad in ('{"schema":"forged",'+raw[1:], raw+'{}', '[]', ' '*32769, raw.replace('"refresh_hz": 60.0','"refresh_hz": Infinity'), raw.replace('"draw_calls": 87','"draw_calls": 87, "draw_calls": 88')):
            with self.subTest(length=len(bad)), self.assertRaises(proof.Refused): proof.validate_raw(bad,"forward_plus",False)

    def test_counters_and_missing_phase(self):
        for bad in ([], {"fake":1}, {"objects":0}, {"objects":True}, {"objects":1.5}, {"objects":1<<53}, {"objects":-1}):
            row=fixture();row["high512"]["last_frame_counters"]=bad
            with self.subTest(bad=bad), self.assertRaises(proof.Refused): self.validate(row)
        row=fixture();del row["high512"]
        with self.assertRaises(proof.Refused): self.validate(row)

    def test_profile_locations_and_new_output(self):
        for platform,part in (("linux","data"),("darwin","home/Library/Application Support"),("win32","appdata")):
            with tempfile.TemporaryDirectory() as folder:
                base=Path(folder).resolve();profile,env=proof.make_profile(base,platform)
                self.assertEqual(profile,base/part/"liminal-os-3d-preview")
                self.assertEqual((profile/"native-graphics-proof.marker").read_text(),env["LIMINAL_GRAPHICS_QA_NONCE"])
                self.assertEqual(env["LIMINAL_GRAPHICS_QA_PROFILE"],profile.as_posix())
                output=base/"new-report"
                proof.output_report(output,self.validate(fixture()),{})
                self.assertEqual(list(p.name for p in output.iterdir()),["report.json"])
                prior=(output/"report.json").read_bytes()
                with self.assertRaises(proof.Refused): proof.output_report(output,{},{})
                self.assertEqual((output/"report.json").read_bytes(),prior)

    @unittest.skipUnless(os.getenv("LIMINAL_NATIVE_GRAPHICS_GODOT"), "set editor path for actual headless prerequisites, no native evidence")
    def test_actual_headless_refusal_and_same_scene_prerequisites(self):
        editor=shutil.which(os.environ["LIMINAL_NATIVE_GRAPHICS_GODOT"])
        self.assertIsNotNone(editor)
        with self.assertRaisesRegex(proof.Refused,"^headless$"):
            proof.run(editor,"gl_compatibility",headless_refusal_test=True)
        with self.assertRaisesRegex(proof.Refused,"^headless$"):
            proof.run(editor,"forward_plus",captures=True,headless_refusal_test=True)
        with tempfile.TemporaryDirectory(prefix="liminal-native-prerequisite-") as folder:
            profile,env=proof.make_profile(Path(folder).resolve(),sys.platform)
            test=Path(__file__).with_name("test_native_graphics_scene.gd")
            result=subprocess.run([editor,"--headless","--path",str(proof.PROJECT),"--script",str(test),"--",str(proof.PROBE)],env=env,capture_output=True,text=True,timeout=60)
            self.assertEqual(result.returncode,0,result.stdout+result.stderr)
            self.assertIn("NATIVE_GRAPHICS_PREREQUISITE_OK",result.stdout)
            self.assertNotIn("SCRIPT ERROR",result.stderr)
            self.assertNotIn("NATIVE_GRAPHICS_RAW",result.stdout)
            self.assertEqual(sorted(p.name for p in profile.iterdir() if p.is_file()),["native-graphics-proof.marker"])


if __name__ == "__main__": unittest.main()
