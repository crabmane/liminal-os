import hashlib
import fnmatch
from pathlib import Path
import stat
import tempfile
import struct
import sys
import json
import shutil
import unittest
from unittest import mock
from zipfile import ZipFile, ZipInfo
from package_distribution import copy_project, copy_sealed_export, name, normalize, notices, version, verify_preview, copy_city_assets, CITY_ASSET_PINS, CITY_ASSET_ORIGINALS, copy_broadcast_assets, BROADCAST_ASSET_PINS, BROADCAST_ASSET_ORIGINALS, copy_curtain_assets, CURTAIN_ASSET_PINS, CURTAIN_ASSET_ORIGINALS, copy_seating_assets, SEATING_ASSET_PINS, SEATING_ASSET_ORIGINALS, copy_fascia_assets, FASCIA_ASSET_PINS, FASCIA_ASSET_ORIGINALS, PROJECT

from package_distribution import copy_surface_maps, copy_fixed_assets, SURFACE_MAP_PINS, SURFACE_MAP_LENGTHS

class DistributionTests(unittest.TestCase):
    def test_clean_release_project_copies_and_seals_only_reviewed_editor_plugin(self):
        project = PROJECT.joinpath("project.godot").read_text()
        self.assertIn("config/disable_project_settings_override=true", project)
        self.assertIn('buses/default_bus_layout=""', project)
        self.assertIn('enabled=PackedStringArray("res://addons/sealed_export/plugin.cfg")', project)
        filters = [line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("exclude_filter=")]
        self.assertEqual(len(filters), 3)
        names = [path.name for path in PROJECT.glob("smoke*.gd")] + ["smoke-package-boundary.py"]
        for entries in filters:
            self.assertIn("addons/sealed_export/*", entries)
            self.assertTrue(all(any(fnmatch.fnmatch(name, pattern) for pattern in entries) for name in names))
        with tempfile.TemporaryDirectory() as tmp:
            project_copy = Path(tmp) / "clean"
            copy_project(project_copy)
            addon = project_copy / "addons" / "sealed_export"
            expected = {"plugin.cfg", "plugin.gd", "seal.gd"}
            self.assertEqual({path.name for path in addon.iterdir()}, expected)
            for name in expected:
                self.assertEqual((addon / name).read_bytes(), (PROJECT.parent / "godot" / "addons" / "sealed_export" / name).read_bytes())
            self.assertEqual((project_copy / "project.godot").read_bytes(), (PROJECT / "project.godot").read_bytes())
            self.assertFalse(list(project_copy.glob("smoke*")))

    def test_exact_original_surface_maps_and_export_allowlist(self):
        source=PROJECT/"surface_maps"
        manifest=json.loads((source/"manifest.json").read_text())
        self.assertEqual(manifest["format"],"liminal-atrium-terrazzo/1")
        self.assertEqual(manifest["resolution"],512)
        self.assertEqual(manifest["channels"],"RGB8")
        self.assertEqual(manifest["world_scale"],.85)
        self.assertEqual(manifest["license"],"MIT")
        self.assertEqual(set(manifest["maps"]),{"albedo","roughness","normal"})
        self.assertEqual(sum(SURFACE_MAP_LENGTHS.values()),831236)
        for field,entry in manifest["maps"].items():
            self.assertEqual(entry["bytes"],SURFACE_MAP_LENGTHS[entry["file"]])
            self.assertEqual(entry["sha256"],SURFACE_MAP_PINS[entry["file"]])
            raw=(source/entry["file"]).read_bytes()
            self.assertEqual(len(raw),entry["bytes"])
            self.assertEqual(hashlib.sha256(raw).hexdigest(),entry["sha256"])
            self.assertEqual(raw[:8],b"\x89PNG\r\n\x1a\n")
            self.assertEqual(struct.unpack_from(">IIBBBBB",raw,16),(512,512,8,2,0,0,0))
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        expected={"surface_maps/"+name for name in SURFACE_MAP_PINS}
        for entries in filters:
            self.assertEqual({entry for entry in entries if entry.startswith("surface_maps/")},expected)
            self.assertEqual(len(entries),len(set(entries)))
        with tempfile.TemporaryDirectory() as tmp:
            output=Path(tmp)/"clean"
            copy_surface_maps(source,output)
            self.assertEqual({f.name for f in output.iterdir()},set(SURFACE_MAP_PINS))
            self.assertTrue(all((source/name).read_bytes()==(output/name).read_bytes() for name in SURFACE_MAP_PINS))
            with self.assertRaisesRegex(ValueError,"reserved"):
                copy_fixed_assets(PROJECT/"city_assets",None,Path(tmp)/"old",CITY_ASSET_PINS,"City")

    def test_surface_map_refuses_missing_extra_link_and_altered_bytes(self):
        source=PROJECT/"surface_maps"
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for name in SURFACE_MAP_PINS:
                copy=root/name.replace(".",".-")
                shutil.copytree(source,copy)
                path=copy/name
                original=path.read_bytes()
                path.write_bytes(original[:-1]+bytes([original[-1]^1]))
                with self.assertRaisesRegex(ValueError,"digest mismatch"):
                    copy_surface_maps(copy,root/"output")
                self.assertFalse((root/"output").exists())
                path.unlink()
                with self.assertRaisesRegex(ValueError,"missing"):
                    copy_surface_maps(copy,root/"output")
                path.symlink_to(source/name)
                with self.assertRaisesRegex(ValueError,"bounded regular"):
                    copy_surface_maps(copy,root/"output")
                path.unlink()
                path.write_bytes(original[:-1])
                with self.assertRaisesRegex(ValueError,"bounded regular"):
                    copy_surface_maps(copy,root/"output")
            extra=root/"extra"
            shutil.copytree(source,extra)
            (extra/"unreviewed.png.raw").write_bytes(b"not an asset")
            with self.assertRaisesRegex(ValueError,"unreviewed"):
                copy_surface_maps(extra,root/"output")
            self.assertFalse((root/"output").exists())

    def test_seal_rejects_changed_and_linked_inputs_without_copying_extras(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            original = root / "godot" / "addons" / "sealed_export"
            local = root / "godot-3d" / "addons" / "sealed_export"
            original.parent.mkdir(parents=True)
            local.parent.mkdir(parents=True)
            shutil.copytree(PROJECT.parent / "godot" / "addons" / "sealed_export", original)
            shutil.copytree(PROJECT / "addons" / "sealed_export", local)
            (local / "unreviewed.gd").write_text("# Not part of the fixed export input")
            with mock.patch("package_distribution.PROJECT", root / "godot-3d"):
                copy_sealed_export(root / "output")
                self.assertEqual({p.name for p in (root / "output/addons/sealed_export").iterdir()}, {"plugin.cfg","plugin.gd","seal.gd"})
                copied = local / "seal.gd"
                copied.write_bytes(copied.read_bytes() + b"\n# changed")
                with self.assertRaisesRegex(ValueError, "match the reviewed"):
                    copy_sealed_export(root / "changed")
                copied.unlink()
                copied.symlink_to(original / "seal.gd")
                with self.assertRaisesRegex(ValueError, "regular file"):
                    copy_sealed_export(root / "linked")
                self.assertFalse((root / "changed").exists())
                self.assertFalse((root / "linked").exists())

    def test_city_asset_metadata_and_preset_allowlist(self):
        # Validate actual embedded geometry using the original Blender kit
        # checker, including no external image, texture or buffer URIs.
        sys.path.insert(0,str(CITY_ASSET_ORIGINALS.parent))
        from validate_kit import validate
        manifest=validate(CITY_ASSET_ORIGINALS)
        for asset in manifest["assets"]:
            self.assertEqual(CITY_ASSET_PINS[asset["file"]+".raw"],asset["sha256"])
        preset=PROJECT.joinpath("export_presets.cfg").read_text()
        filters=[line.split('"')[1] for line in preset.splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        for entry in filters:
            self.assertTrue({"city_assets/"+name for name in CITY_ASSET_PINS}.issubset(set(entry.split(","))))
            self.assertFalse(any("*" in part for part in entry.split(",") if part.startswith("city_assets/")))
        self.assertEqual(json.loads(PROJECT.joinpath("city_assets/manifest.json").read_text()),manifest)

    def test_separate_broadcast_asset_metadata_and_integrity(self):
        # The old four catalogue entries and their manifest remain separate.
        sys.path.insert(0,str(BROADCAST_ASSET_ORIGINALS.parent))
        import importlib.util
        spec=importlib.util.spec_from_file_location("validate_original_broadcast",BROADCAST_ASSET_ORIGINALS.parent/"validate_asset.py")
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(BROADCAST_ASSET_ORIGINALS)
        self.assertEqual(BROADCAST_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("broadcast_assets/manifest.json").read_text()),manifest)
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("broadcast_assets/")},{"broadcast_assets/"+name for name in BROADCAST_ASSET_PINS})
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); source=root/"source"; originals=root/"originals"
            shutil.copytree(PROJECT/"broadcast_assets",source)
            shutil.copytree(BROADCAST_ASSET_ORIGINALS,originals)
            copy_broadcast_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(BROADCAST_ASSET_PINS))
            for filename,pin in BROADCAST_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            target=source/"BROADCAST_CRT.glb.raw"; old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_broadcast_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            unknown=source/"other.glb.raw"; unknown.write_bytes(b"not approved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_broadcast_assets(source,originals,root/"unknown")
            unknown.unlink()
            original=originals/"BROADCAST_CRT.glb"; original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_broadcast_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"broadcast_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_broadcast_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","unknown","mismatched","linked")))

    def test_separate_curtain_asset_metadata_and_integrity(self):
        sys.path.insert(0,str(CURTAIN_ASSET_ORIGINALS.parent))
        # Different module name already imported for Broadcast. Resolve the
        # explicit local Curtain validator, not whichever appears first in sys.path.
        import importlib.util
        module_path=CURTAIN_ASSET_ORIGINALS.parent/"validate_asset.py"
        spec=importlib.util.spec_from_file_location("validate_original_curtain",module_path)
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(CURTAIN_ASSET_ORIGINALS)
        self.assertEqual(CURTAIN_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("curtain_assets/manifest.json").read_text()),manifest)
        self.assertEqual(set(CURTAIN_ASSET_PINS),{"manifest.json","CURTAIN_DRAPE.glb.raw"})
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("curtain_assets/")},{"curtain_assets/"+name for name in CURTAIN_ASSET_PINS})
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"curtain_assets",source)
            shutil.copytree(CURTAIN_ASSET_ORIGINALS,originals)
            copy_curtain_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(CURTAIN_ASSET_PINS))
            for filename,pin in CURTAIN_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            target=source/"CURTAIN_DRAPE.glb.raw";old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_curtain_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            extra=source/"unapproved.glb.raw";extra.write_bytes(b"unapproved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_curtain_assets(source,originals,root/"extra")
            extra.unlink()
            original=originals/"CURTAIN_DRAPE.glb";original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_curtain_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"curtain_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_curtain_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","extra","mismatched","linked")))

    def test_separate_seating_asset_metadata_and_integrity(self):
        import importlib.util
        module_path=SEATING_ASSET_ORIGINALS.parent/"validate_asset.py"
        spec=importlib.util.spec_from_file_location("validate_original_seating",module_path)
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(SEATING_ASSET_ORIGINALS)
        self.assertEqual(SEATING_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("seating_assets/manifest.json").read_text()),manifest)
        self.assertEqual(set(SEATING_ASSET_PINS),{"manifest.json","CURTAIN_BANQUETTE.glb.raw"})
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        self.assertEqual(set(CURTAIN_ASSET_PINS),{"manifest.json","CURTAIN_DRAPE.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("seating_assets/")},{"seating_assets/"+name for name in SEATING_ASSET_PINS})
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"seating_assets",source)
            shutil.copytree(SEATING_ASSET_ORIGINALS,originals)
            copy_seating_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(SEATING_ASSET_PINS))
            for filename,pin in SEATING_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            target=source/"CURTAIN_BANQUETTE.glb.raw";old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_seating_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            extra=source/"unapproved.glb.raw";extra.write_bytes(b"unapproved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_seating_assets(source,originals,root/"extra")
            extra.unlink()
            original=originals/"CURTAIN_BANQUETTE.glb";original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_seating_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"seating_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_seating_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","extra","mismatched","linked")))

    def test_separate_fascia_asset_metadata_and_integrity(self):
        import importlib.util
        module_path=FASCIA_ASSET_ORIGINALS.parent/"validate_asset.py"
        spec=importlib.util.spec_from_file_location("validate_original_fascia",module_path)
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(FASCIA_ASSET_ORIGINALS)
        self.assertEqual(FASCIA_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("retail_fascia_assets/manifest.json").read_text()),manifest)
        self.assertEqual(set(FASCIA_ASSET_PINS),{"manifest.json","RETAIL_FASCIA.glb.raw"})
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        self.assertEqual(set(CURTAIN_ASSET_PINS),{"manifest.json","CURTAIN_DRAPE.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("retail_fascia_assets/")},{"retail_fascia_assets/"+name for name in FASCIA_ASSET_PINS})
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"retail_fascia_assets",source)
            shutil.copytree(FASCIA_ASSET_ORIGINALS,originals)
            copy_fascia_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(FASCIA_ASSET_PINS))
            for filename,pin in FASCIA_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            target=source/"RETAIL_FASCIA.glb.raw";old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_fascia_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            extra=source/"unapproved.glb.raw";extra.write_bytes(b"unapproved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_fascia_assets(source,originals,root/"extra")
            extra.unlink()
            original=originals/"RETAIL_FASCIA.glb";original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_fascia_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"retail_fascia_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_fascia_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","extra","mismatched","linked")))

    def test_separate_calculator_asset_metadata_and_integrity(self):
        import importlib.util
        from package_distribution import CALCULATOR_ASSET_ORIGINALS, CALCULATOR_ASSET_PINS, copy_calculator_assets
        module_path=CALCULATOR_ASSET_ORIGINALS.parent/"validate_asset.py"
        spec=importlib.util.spec_from_file_location("validate_original_calculator",module_path)
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(CALCULATOR_ASSET_ORIGINALS)
        self.assertEqual(CALCULATOR_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("calculator_assets/manifest.json").read_text()),manifest)
        self.assertEqual(set(CALCULATOR_ASSET_PINS),{"manifest.json","ATRIUM_CALCULATOR.glb.raw"})
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        self.assertEqual(set(CURTAIN_ASSET_PINS),{"manifest.json","CURTAIN_DRAPE.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("calculator_assets/")},{"calculator_assets/"+name for name in CALCULATOR_ASSET_PINS})
        excludes=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("exclude_filter=")]
        self.assertEqual(len(excludes),3)
        for entry in excludes:
            self.assertTrue({"smoke_calculator_asset.gd","smoke_calculator_asset.gd.uid"}.issubset(entry))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"calculator_assets",source)
            shutil.copytree(CALCULATOR_ASSET_ORIGINALS,originals)
            copy_calculator_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(CALCULATOR_ASSET_PINS))
            for filename,pin in CALCULATOR_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            copy_project(root/"project")
            self.assertEqual({p.name for p in (root/"project/calculator_assets").iterdir()},set(CALCULATOR_ASSET_PINS))
            self.assertTrue((root/"project/calculator_asset.gd").is_file())
            self.assertFalse((root/"project/smoke_calculator_asset.gd").exists())
            target=source/"ATRIUM_CALCULATOR.glb.raw";old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_calculator_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            extra=source/"unapproved.glb.raw";extra.write_bytes(b"unapproved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_calculator_assets(source,originals,root/"extra")
            extra.unlink()
            original=originals/"ATRIUM_CALCULATOR.glb";original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_calculator_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"calculator_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_calculator_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","extra","mismatched","linked")))

    def test_separate_catalogue_asset_metadata_and_integrity(self):
        import importlib.util
        from package_distribution import CATALOGUE_ASSET_ORIGINALS, CATALOGUE_ASSET_PINS, copy_catalogue_assets
        module_path=CATALOGUE_ASSET_ORIGINALS.parent/"validate_asset.py"
        spec=importlib.util.spec_from_file_location("validate_original_catalogue",module_path)
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(CATALOGUE_ASSET_ORIGINALS)
        self.assertEqual(CATALOGUE_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("archive_catalogue_assets/manifest.json").read_text()),manifest)
        self.assertEqual(set(CATALOGUE_ASSET_PINS),{"manifest.json","MEMORY_CATALOGUE.glb.raw"})
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        self.assertEqual(set(CURTAIN_ASSET_PINS),{"manifest.json","CURTAIN_DRAPE.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("archive_catalogue_assets/")},{"archive_catalogue_assets/"+name for name in CATALOGUE_ASSET_PINS})
        excludes=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("exclude_filter=")]
        self.assertEqual(len(excludes),3)
        for entry in excludes:
            self.assertTrue({"smoke_archive_catalogue_asset.gd","smoke_archive_catalogue_asset.gd.uid"}.issubset(entry))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"archive_catalogue_assets",source)
            shutil.copytree(CATALOGUE_ASSET_ORIGINALS,originals)
            copy_catalogue_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(CATALOGUE_ASSET_PINS))
            for filename,pin in CATALOGUE_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            copy_project(root/"project")
            self.assertEqual({p.name for p in (root/"project/archive_catalogue_assets").iterdir()},set(CATALOGUE_ASSET_PINS))
            self.assertTrue((root/"project/archive_catalogue_asset.gd").is_file())
            self.assertFalse((root/"project/smoke_archive_catalogue_asset.gd").exists())
            target=source/"MEMORY_CATALOGUE.glb.raw";old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_catalogue_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            extra=source/"unapproved.glb.raw";extra.write_bytes(b"unapproved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_catalogue_assets(source,originals,root/"extra")
            extra.unlink()
            original=originals/"MEMORY_CATALOGUE.glb";original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_catalogue_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"archive_catalogue_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_catalogue_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","extra","mismatched","linked")))

    def test_separate_lounge_radio_model_integrity(self):
        import importlib.util
        from package_distribution import LOUNGE_RADIO_ASSET_ORIGINALS, LOUNGE_RADIO_ASSET_PINS, copy_lounge_radio_assets
        module_path=LOUNGE_RADIO_ASSET_ORIGINALS.parent/"validate_asset.py"
        spec=importlib.util.spec_from_file_location("validate_original_lounge_radio",module_path)
        validator=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(validator)
        manifest=validator.validate(LOUNGE_RADIO_ASSET_ORIGINALS)
        self.assertEqual(LOUNGE_RADIO_ASSET_PINS[manifest["asset"]["file"]+".raw"],manifest["asset"]["sha256"])
        self.assertEqual(json.loads(PROJECT.joinpath("radio_assets/manifest.json").read_text()),manifest)
        self.assertEqual(set(LOUNGE_RADIO_ASSET_PINS),{"manifest.json","LOUNGE_RADIO.glb.raw"})
        self.assertEqual(len(CITY_ASSET_PINS),5)
        self.assertEqual(set(BROADCAST_ASSET_PINS),{"manifest.json","BROADCAST_CRT.glb.raw"})
        self.assertEqual(set(CURTAIN_ASSET_PINS),{"manifest.json","CURTAIN_DRAPE.glb.raw"})
        filters=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("include_filter=")]
        self.assertEqual(len(filters),3)
        for entry in filters:
            self.assertEqual({part for part in entry if part.startswith("radio_assets/")},{"radio_assets/"+name for name in LOUNGE_RADIO_ASSET_PINS})
        excludes=[line.split('"')[1].split(",") for line in PROJECT.joinpath("export_presets.cfg").read_text().splitlines() if line.startswith("exclude_filter=")]
        self.assertEqual(len(excludes),3)
        for entry in excludes:
            self.assertTrue({"smoke_lounge_radio.gd","smoke_lounge_radio.gd.uid"}.issubset(entry))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"radio_assets",source)
            shutil.copytree(LOUNGE_RADIO_ASSET_ORIGINALS,originals)
            copy_lounge_radio_assets(source,originals,root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()},set(LOUNGE_RADIO_ASSET_PINS))
            for filename,pin in LOUNGE_RADIO_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            copy_project(root/"project")
            self.assertEqual({p.name for p in (root/"project/radio_assets").iterdir()},set(LOUNGE_RADIO_ASSET_PINS))
            self.assertTrue((root/"project/lounge_radio_asset.gd").is_file())
            self.assertFalse((root/"project/smoke_lounge_radio.gd").exists())
            target=source/"LOUNGE_RADIO.glb.raw";old=target.read_bytes()
            target.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_lounge_radio_assets(source,originals,root/"tampered")
            target.write_bytes(old)
            extra=source/"unapproved.glb.raw";extra.write_bytes(b"unapproved")
            with self.assertRaisesRegex(ValueError,"Unexpected, missing or unreviewed"):
                copy_lounge_radio_assets(source,originals,root/"extra")
            extra.unlink()
            original=originals/"LOUNGE_RADIO.glb";original.write_bytes(old[:-1]+bytes([old[-1]^1]))
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_lounge_radio_assets(source,originals,root/"mismatched")
            original.write_bytes(old)
            target.unlink();target.symlink_to(PROJECT/"radio_assets"/target.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_lounge_radio_assets(source,originals,root/"linked")
            self.assertFalse(any((root/name).exists() for name in ("tampered","extra","mismatched","linked")))

    def test_radio_clean_copy_and_exact_allowlist(self):
        from package_distribution import copy_radio_asset, RADIO_NAME, RADIO_SHA256, RADIO_SIZE
        raw=PROJECT/"data/radio"/RADIO_NAME
        source_bytes=raw.read_bytes()
        self.assertEqual(len(source_bytes),RADIO_SIZE)
        self.assertEqual(hashlib.sha256(source_bytes).hexdigest(),RADIO_SHA256)
        self.assertEqual(source_bytes,(PROJECT.parent/"godot/data/radio"/RADIO_NAME).read_bytes())
        lines=(PROJECT/"export_presets.cfg").read_text().splitlines()
        includes=[line.split('"')[1].split(",") for line in lines if line.startswith("include_filter=")]
        excludes=[line.split('"')[1].split(",") for line in lines if line.startswith("exclude_filter=")]
        self.assertEqual(len(includes),3)
        self.assertEqual(len(excludes),3)
        for entries in includes:
            self.assertEqual({part for part in entries if part.startswith("data/")},{"data/radio/"+RADIO_NAME})
        for entries in excludes:
            self.assertTrue({"smoke_dream_radio.gd","smoke_dream_radio.gd.uid"}.issubset(entries))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            source,reference=root/"3d",root/"2d"
            a,b=source/"data/radio"/RADIO_NAME,reference/"data/radio"/RADIO_NAME
            for file in (a,b):
                file.parent.mkdir(parents=True);file.write_bytes(source_bytes)
            copy_radio_asset(source,reference,root/"valid")
            self.assertEqual((root/"valid/data/radio"/RADIO_NAME).read_bytes(),source_bytes)
            copy_project(root/"clean")
            self.assertEqual((root/"clean/data/radio"/RADIO_NAME).read_bytes(),source_bytes)
            self.assertEqual({p.name for p in (root/"clean/data").iterdir()},{"radio"})
            self.assertFalse((root/"clean/smoke_dream_radio.gd").exists())
            def refused(case):
                with self.assertRaises(ValueError):
                    copy_radio_asset(source,reference,root/case)
                self.assertFalse((root/case).exists())
            a.unlink();refused("missing");a.write_bytes(source_bytes)
            a.write_bytes(source_bytes[:-1]+bytes([source_bytes[-1]^1]));refused("tampered");a.write_bytes(source_bytes)
            a.write_bytes(source_bytes+b"!");refused("oversize");a.write_bytes(source_bytes)
            a.unlink();a.symlink_to(b);refused("symlink");a.unlink();a.write_bytes(source_bytes)
            (a.parent/"extra.raw").write_bytes(b"?");refused("extra");(a.parent/"extra.raw").unlink()
            (source/"data/extra").mkdir();refused("extra-data");(source/"data/extra").rmdir()
            b.write_bytes(source_bytes[:-1]+bytes([source_bytes[-1]^1]));refused("reference-mismatch");b.write_bytes(source_bytes)
            b.unlink();b.symlink_to(a);refused("reference-link");b.unlink();b.write_bytes(source_bytes)
            b.unlink();refused("reference-missing");b.write_bytes(source_bytes)
            shutil.rmtree(a.parent);a.parent.symlink_to(b.parent,target_is_directory=True);refused("linked-folder")

    def test_names(self):
        v=version()
        self.assertEqual(name("linux-x64",v),f"LIMINAL-OS-Godot-3D-{v}-linux-x64.zip")
        self.assertEqual(name("macos-universal",v),f"LIMINAL-OS-Godot-3D-{v}-macos-universal.zip")
        self.assertEqual(name("windows-x64",v),f"LIMINAL-OS-Godot-3D-{v}-windows-x64.zip")
        for target, invalid in [("../linux",v),("linux-x64","0.1.0\n"),("linux-x64","../0.1.0")]:
            with self.assertRaises(ValueError): name(target,invalid)

    def test_flat_zip_repro_permissions_and_no_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/"source"; src.mkdir()
            launcher=src/"Archive01.x86_64"; launcher.write_bytes(b"fixture")
            first, second=root/"first.zip",root/"second.zip"
            self.assertEqual(normalize("linux-x64",src,first),normalize("linux-x64",src,second))
            self.assertEqual(first.read_bytes(),second.read_bytes())
            with ZipFile(first) as archive:
                self.assertEqual(archive.namelist(),[launcher.name, *notices()])
                for filename, data in notices().items():
                    self.assertEqual(archive.read(filename), data)
                    self.assertEqual(stat.S_IMODE(archive.getinfo(filename).external_attr>>16),0o644)
                self.assertEqual(stat.S_IMODE(archive.getinfo(launcher.name).external_attr>>16),0o755)
            (src/"linked").symlink_to(launcher)
            with self.assertRaises(ValueError): normalize("linux-x64",src,root/"refused.zip")

    def test_architecture_checked(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/"source"; src.mkdir()
            header=bytearray(64);header[:6]=b"\x7fELF\x02\x01"
            struct.pack_into("<H",header,18,0x3e)
            (src/"Archive01.x86_64").write_bytes(header)
            archive=root/"valid.zip";normalize("linux-x64",src,archive)
            verify_preview(archive,"linux-x64",version())
            # An otherwise valid archive without the required notice is rejected.
            missing=root/"missing.zip"
            with ZipFile(archive) as src_zip, ZipFile(missing,"w") as dst_zip:
                for info in src_zip.infolist():
                    if info.filename != "GODOT-COPYRIGHT.txt":
                        dst_zip.writestr(info,src_zip.read(info))
            with self.assertRaisesRegex(ValueError,"Missing packaged notice"):
                verify_preview(missing,"linux-x64",version())
            altered=root/"altered.zip"
            with ZipFile(archive) as src_zip, ZipFile(altered,"w") as dst_zip:
                for info in src_zip.infolist():
                    dst_zip.writestr(info,b"tampered" if info.filename == "GODOT-LICENSE.txt" else src_zip.read(info))
            with self.assertRaisesRegex(ValueError,"altered packaged notice"):
                verify_preview(altered,"linux-x64",version())
            struct.pack_into("<H",header,18,0xb7)
            (src/"Archive01.x86_64").write_bytes(header)
            broken=root/"wrong.zip";normalize("linux-x64",src,broken)
            with self.assertRaises(ValueError): verify_preview(broken,"linux-x64",version())

    def test_city_asset_copy_requires_exact_original_and_fixed_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"source";originals=root/"originals"
            shutil.copytree(PROJECT/"city_assets",source)
            shutil.copytree(CITY_ASSET_ORIGINALS,originals)
            copy_city_assets(source, originals, root/"copied")
            self.assertEqual({p.name for p in (root/"copied").iterdir()}, set(CITY_ASSET_PINS))
            for filename, pin in CITY_ASSET_PINS.items():
                self.assertEqual(hashlib.sha256((root/"copied"/filename).read_bytes()).hexdigest(),pin)
            unexpected=source/"unknown.glb";unexpected.write_bytes(b"unsupported")
            with self.assertRaisesRegex(ValueError,"unreviewed"):
                copy_city_assets(source, originals, root/"refused1")
            unexpected.unlink()
            fixed=source/"manifest.json";old=fixed.read_bytes()
            fixed.write_bytes(old+b"# changed metadata")
            with self.assertRaisesRegex(ValueError,"digest mismatch"):
                copy_city_assets(source, originals, root/"refused2")
            fixed.write_bytes(old)
            original=originals/"CITY_StreetModule.glb";original.write_bytes(b"wrong")
            with self.assertRaisesRegex(ValueError,"differs from original"):
                copy_city_assets(source, originals, root/"refused3")
            original.write_bytes((CITY_ASSET_ORIGINALS/original.name).read_bytes())
            fixed.unlink();fixed.symlink_to(PROJECT/"city_assets"/fixed.name)
            with self.assertRaisesRegex(ValueError,"bounded regular"):
                copy_city_assets(source, originals, root/"refused4")
            self.assertFalse(any((root/f"refused{i}").exists() for i in range(1,5)))

    def test_macos_repack_and_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); src=root/"source"; src.mkdir(); original=src/"Archive01.zip"
            binary="Archive01.app/Contents/MacOS/Archive01"
            with ZipFile(original,"w") as archive:
                info=ZipInfo(binary);info.create_system=3;info.external_attr=(stat.S_IFREG|0o755)<<16
                archive.writestr(info,b"fixture")
            first,second=root/"one.zip",root/"two.zip"
            self.assertEqual(normalize("macos-universal",src,first),normalize("macos-universal",src,second))
            self.assertEqual(first.read_bytes(),second.read_bytes())
            with ZipFile(first) as packaged:
                self.assertEqual(packaged.read(binary),b"fixture")
                self.assertEqual(set(packaged.namelist()),{binary,*notices()})
            with ZipFile(original,"a") as archive: archive.writestr("Archive01.app/../bad",b"no")
            with self.assertRaises(ValueError): normalize("macos-universal",src,root/"refused.zip")

if __name__=="__main__": unittest.main()
