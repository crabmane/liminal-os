"""Source asset integrity regression tests; no engine or import permissions."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from validate_kit import validate

KIT=Path(__file__).resolve().parent/"generated"

class KitTests(unittest.TestCase):
    def stage(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        dest=Path(tmp.name)/"kit"
        shutil.copytree(KIT,dest)
        return dest

    def rewrite_manifest(self, folder, fix):
        p=folder/"manifest.json"; data=json.loads(p.read_text())
        fix(data)
        p.write_text(json.dumps(data))

    def validate(self, folder):
        with redirect_stdout(io.StringIO()):
            return validate(folder)

    def test_real_checked_in_kit(self):
        result=self.validate(KIT)
        self.assertEqual(len(result["assets"]),4)
        self.assertEqual(sum(e["triangles"] for e in result["assets"]),6240)

    def test_changed_glb_rejected(self):
        folder=self.stage()
        file=folder/"CITY_OfficeTower.glb"
        raw=bytearray(file.read_bytes()); raw[-1]^=1; file.write_bytes(raw)
        with self.assertRaisesRegex(ValueError,"checksum"):
            self.validate(folder)

    def test_manifest_cannot_select_path(self):
        folder=self.stage()
        self.rewrite_manifest(folder,lambda d:d["assets"][0].update(file="../CITY_OfficeTower.glb"))
        with self.assertRaisesRegex(ValueError,"file name"):
            self.validate(folder)

    def test_wrong_footprint_rejected(self):
        folder=self.stage()
        self.rewrite_manifest(folder,lambda d:d["assets"][0].update(footprint_grid_m=[1,1]))
        with self.assertRaisesRegex(ValueError,"footprint"):
            self.validate(folder)

    def test_symlink_rejected(self):
        folder=self.stage()
        file=folder/"CITY_StreetModule.glb"
        file.unlink()
        try: file.symlink_to(KIT/"CITY_StreetModule.glb")
        except OSError: self.skipTest("Symlink creation unavailable")
        with self.assertRaisesRegex(ValueError,"regular file"):
            self.validate(folder)

if __name__=="__main__":
    unittest.main()
