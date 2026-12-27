"""Non-shipping Linux x64 sidecar archive proof, pinned known 3D source only."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
from unittest.mock import patch
from zipfile import ZipFile
from export_pair import REPO, recreate, distribution
from repack_experiment import VERSION, official_pack
from verify_pack import MAX_PACK, read_regular, refuse, verify_known

LAUNCHER = "Archive01.x86_64"
SIDECAR = "Archive01.pck"
TEMPLATE = "linux_release.x86_64"
PRESET = "Linux x64 Preview"
MAX_TEMPLATE = 256 * 1024 * 1024

def sha(path: Path, algorithm="sha256") -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, algorithm).hexdigest()

def own_env(root: Path) -> dict[str, str]:
    result = dict(os.environ, HOME=str(root/"home"), XDG_DATA_HOME=str(root/"data"),
                  XDG_CONFIG_HOME=str(root/"config"), XDG_CACHE_HOME=str(root/"cache"))
    for key in ("HOME", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"):
        Path(result[key]).mkdir()
    return result

def stage_template(template: Path, root: Path) -> str:
    dest = root / "data/godot/export_templates/4.8.stable" / TEMPLATE
    dest.parent.mkdir(parents=True)
    # Hash the same open regular descriptor whose member is extracted, not a
    # neighboring path; use the pinned full official archive, not a loose ELF.
    fd = os.open(template, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        refuse(stat.S_ISREG(before.st_mode) and before.st_size <= 2_000_000_000, "Expected official regular template archive")
        refuse(hashlib.file_digest(stream,"sha512").hexdigest() == distribution.TEMPLATE_SHA,
               "Template archive pin mismatch")
        stream.seek(0)
        with ZipFile(stream) as z:
            member = z.getinfo("templates/" + TEMPLATE)
            refuse(0 < member.file_size <= MAX_TEMPLATE, "Unexpected template size")
            with z.open(member) as src, dest.open("xb") as dst:
                shutil.copyfileobj(src,dst)
        after = os.fstat(stream.fileno())
        refuse((before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)
               == (after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns),
               "Template changed during verification")
    return sha(dest)

def make_archive(editor: Path, template: Path, seed: Path, scratch: Path,
                 output: Path, reverse: bool) -> dict:
    with tempfile.TemporaryDirectory(prefix="linux-sidecar-build-",dir=scratch) as folder:
        root = Path(folder)
        env = own_env(root)
        template_digest = stage_template(template,root)
        source = root/"godot-3d"
        recreate(seed,source,reverse)
        for relative in (Path("addons/sealed_export"),Path("data/radio")):
            dest = root/"godot"/relative
            dest.parent.mkdir(parents=True,exist_ok=True)
            recreate(REPO/"editions/godot"/relative,dest,reverse)
        project = root/"staged"
        with patch.object(distribution,"PROJECT",source):
            distribution.copy_project(project)
        # Change exactly the supported Linux option in the disposable copy.
        # Windows/macOS presets and the checked-in source remain untouched.
        preset = project/"export_presets.cfg"
        original = preset.read_text()
        key = '[preset.0.options]\nbinary_format/architecture="x86_64"\nbinary_format/embed_pck=true'
        refuse(original.count(key)==1,"Expected old embedded Linux preset")
        preset.write_text(original.replace(key,key.replace("embed_pck=true","embed_pck=false"),1))
        refuse(distribution.run([str(editor),"--version"],env).strip()==VERSION,"Wrong editor")
        distribution.run([str(editor),"--headless","--path",str(project),"--editor","--import","--quit"],env)
        exported = root/"exported"
        exported.mkdir()
        distribution.run([str(editor),"--headless","--path",str(project),"--export-release",PRESET,str(exported/LAUNCHER)],env)
        refuse(set(p.name for p in exported.iterdir())=={LAUNCHER,SIDECAR},"Unexpected Linux export members")
        refuse(stat.S_ISREG((exported/LAUNCHER).lstat().st_mode) and sha(exported/LAUNCHER)==template_digest,
               "Nonembedded launcher differs from pinned official template")
        raw = read_regular(exported/SIDECAR,MAX_PACK)
        members = verify_known(raw)
        canonical = official_pack(editor,members,scratch)
        refuse(verify_known(canonical)==members,"Canonical PCK changed payloads")
        # Replace only the reviewed standalone sidecar in a private export
        # directory, before archive creation, never modify any ELF bytes.
        (exported/SIDECAR).unlink()
        with (exported/SIDECAR).open("xb") as stream:
            stream.write(canonical)
        receipt = distribution.normalize("linux-x64",exported,output)
        distribution.verify_preview(output,"linux-x64",distribution.version())
        expected = distribution.notices()
        with ZipFile(output) as z:
            refuse(set(z.namelist())=={LAUNCHER,SIDECAR,*expected}
                   and len(z.infolist())==2+len(expected),"Unexpected exact archive members")
            for name in (LAUNCHER,SIDECAR,*expected):
                info=z.getinfo(name)
                mode=0o755 if name==LAUNCHER else 0o644
                refuse(stat.S_IMODE(info.external_attr>>16)==mode
                       and info.date_time==(1980,1,1,0,0,0),"Unexpected archive metadata")
            refuse(hashlib.sha256(z.read(SIDECAR)).hexdigest()==hashlib.sha256(canonical).hexdigest(),"Archived PCK differs")
            with z.open(LAUNCHER) as stream:
                refuse(hashlib.file_digest(stream,"sha256").hexdigest()==template_digest,"Archived launcher differs")
        return {"rawSha256":hashlib.sha256(raw).hexdigest(),"canonicalSha256":hashlib.sha256(canonical).hexdigest(),
                "canonicalBytes":len(canonical),"memberCount":len(members),"launcherSha256":template_digest,
                "archiveSha256":receipt,"archiveBytes":output.stat().st_size,
                "sourceOrder":os.listdir(source/"city_assets"),"stagedOrder":os.listdir(project/"city_assets")}

def launch(launcher: Path, cwd: Path, root: Path, success: bool, expected_profile: str) -> dict:
    root.mkdir()
    env=own_env(root)
    # Deliberately no --main-pack or --path. Test engine basename lookup.
    proc=subprocess.run([str(launcher),"--headless","--quit-after","12"],cwd=cwd,env=env,
                        capture_output=True,text=True,timeout=70)
    said=proc.stdout+proc.stderr
    profile=Path(env["XDG_DATA_HOME"])/expected_profile
    if success:
        refuse(proc.returncode==0 and "Godot Engine" in said and "ERROR:" not in said,
               f"Native launch failed: {said[-1500:]}")
        refuse((profile/"logs/godot.log").is_file(),"Missing expected project profile log")
        refuse(not list(root.rglob("archive-preview-v1.txt")),"Unexpected notebook creation")
    else:
        refuse(proc.returncode!=0 and not profile.exists(),"Unusable sidecar did not fail cleanly")
    return {"returncode":proc.returncode,"expectedProfileLog":(profile/"logs/godot.log").is_file()}

def inert_fixture(editor: Path, root: Path) -> bytes:
    # Controlled data-only alternate pack proves the plain launcher isn't an
    # integrity verifier. No executable scripts, plugins, network or writes.
    src=root/"inert_project"
    src.mkdir()
    (src/"project.godot").write_text('config_version=5\n[application]\nconfig/name="Inert sidecar substitution test"\nconfig/use_custom_user_dir=true\nconfig/custom_user_dir_name="sidecar-inert-marker"\nrun/main_scene="res://inert.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n')
    (src/"inert.tscn").write_text('[gd_scene format=3]\n[node name="InertSubstitutionMarker" type="Node"]\n')
    (src/"export_presets.cfg").write_text('[preset.0]\nname="Inert Linux PCK"\nplatform="Linux"\nrunnable=true\nexport_filter="all_resources"\ninclude_filter=""\nexclude_filter=""\nexport_path=""\nscript_export_mode=2\n[preset.0.options]\nbinary_format/architecture="x86_64"\nbinary_format/embed_pck=false\n')
    envroot=root/"fixture_env"
    envroot.mkdir()
    env=own_env(envroot)
    distribution.run([str(editor),"--headless","--path",str(src),"--editor","--import","--quit"],env)
    out=root/"inert.pck"
    distribution.run([str(editor),"--headless","--path",str(src),"--export-pack","Inert Linux PCK",str(out)],env)
    data=read_regular(out,MAX_PACK)
    try:
        verify_known(data)
    except ValueError:
        return data
    raise ValueError("Unexpected inert fixture matching exact reviewed LIMINAL pack")

def runtime_checks(editor: Path, archive: Path, receipt: dict, scratch: Path) -> dict:
    profile="liminal-os-3d-preview"
    with tempfile.TemporaryDirectory(prefix="linux-sidecar-runtime-",dir=scratch) as folder:
        root=Path(folder)
        unpack=root/"first-extraction"
        unpack.mkdir()
        with ZipFile(archive) as z:
            refuse(set(z.namelist())=={LAUNCHER,SIDECAR,*distribution.notices()},"Archive set changed")
            for name in z.namelist():
                with z.open(name) as src,(unpack/name).open("xb") as dst:
                    shutil.copyfileobj(src,dst)
                (unpack/name).chmod(0o755 if name==LAUNCHER else 0o644)
        moved=root/"renamed installation with spaces"
        unpack.rename(moved)
        launcher=moved/LAUNCHER
        sibling=moved/SIDECAR
        refuse(sha(launcher)==receipt["launcherSha256"] and sha(sibling)==receipt["canonicalSha256"],"Extracted bytes changed")
        cwd=root/"unrelated cwd"
        cwd.mkdir()
        (cwd/SIDECAR).write_bytes(b"Invalid decoy in working directory.")
        result=launch(launcher,cwd,root/"launch",True,profile)
        result["secondFreshStart"]=launch(launcher,cwd,root/"second-fresh-start",True,profile)["returncode"]
        boundary=subprocess.run([sys.executable,str(REPO/"editions/godot-3d/smoke-package-boundary.py"),str(launcher)],
                                capture_output=True,text=True,timeout=100)
        refuse(boundary.returncode==0 and "3D_PACKAGE_BOUNDARY_OK" in boundary.stdout,"Native boundary failure: "+boundary.stdout+boundary.stderr)
        result["boundary"]=boundary.stdout.strip()
        # Rename sibling while leaving the launcher unmodified. No host
        # files touched outside the private extraction; wrong-name PCK and
        # a malformed file beside the game must not launch the intended app.
        hidden=moved/"wrong-name.pck"
        sibling.rename(hidden)
        result["wrongBasename"]=launch(launcher,cwd,root/"missing",False,profile)
        sibling.write_bytes(b"Malformed PCK.")
        result["malformedSibling"]=launch(launcher,cwd,root/"invalid",False,profile)
        sibling.unlink()
        # Intentionally substitute a pack we created ourselves. This is not
        # a hostile content test; it identifies the extra integrity boundary
        # introduced by a separately replaceable file.
        sibling.write_bytes(inert_fixture(editor,root))
        result["inertSubstitution"]=launch(launcher,cwd,root/"substitute",True,"sidecar-inert-marker")
        refuse(not (root/"substitute/data"/profile).exists(),"Wrong project unexpectedly loaded")
        sibling.unlink()
        hidden.rename(sibling)
        refuse(sha(sibling)==receipt["canonicalSha256"] and sha(launcher)==receipt["launcherSha256"],"Original bytes not restored")
        result["restored"]=launch(launcher,cwd,root/"restored",True,profile)["returncode"]
        return result

def main(args):
    refuse(sys.platform=="linux","Linux-only experiment")
    editor=args.editor.resolve(strict=True)
    refuse(stat.S_ISREG(editor.lstat().st_mode),"Regular pinned editor required")
    refuse(not args.out.exists() and not args.out.is_symlink() and args.out.parent.is_dir(),"Unused output folder required")
    a,b=args.first_stage.resolve(strict=True),args.second_stage.resolve(strict=True)
    refuse(a.stat().st_dev!=b.stat().st_dev and a.is_dir() and b.is_dir(),"Two different staging filesystem devices required")
    with tempfile.TemporaryDirectory(prefix="sidecar-seed-",dir=a) as t:
        seed=Path(t)/"seed"
        distribution.copy_project(seed)
        first=Path(t)/"first.zip";second=Path(t)/"second.zip"
        x=make_archive(editor,args.templates,seed,a,first,False)
        y=make_archive(editor,args.templates,seed,b,second,True)
        refuse(x["sourceOrder"]!=y["sourceOrder"] and x["stagedOrder"]!=y["stagedOrder"],"Did not reproduce divergent directory enumeration")
        refuse(x["rawSha256"]!=y["rawSha256"],"Did not reproduce raw member ordering difference")
        for key in ("canonicalSha256","canonicalBytes","launcherSha256","memberCount","archiveSha256","archiveBytes"):
            refuse(x[key]==y[key],"Independent archive disagreement: "+key)
        # Digest equality plus actual byte equality.
        with first.open("rb") as f,second.open("rb") as g:
            while True:
                p,q=f.read(1024*1024),g.read(1024*1024)
                refuse(p==q,"Archive bytes disagree")
                if not p: break
        checked=[runtime_checks(editor,first,x,a),runtime_checks(editor,second,y,b)]
        args.out.mkdir(mode=0o700)
        report={"first":x,"second":y,"nativeHeadless":checked,"releaseReady":False,
                "note":"Linux x64 non-shipping prototype only; inert sibling substitution was accepted by plain launcher."}
        (args.out/"evidence.json").write_text(json.dumps(report,indent=2)+"\n")
        print(json.dumps(report,indent=2))

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for flag in ("editor","templates","out","first-stage","second-stage"):
        parser.add_argument("--"+flag,type=Path,required=True)
    try:
        main(parser.parse_args())
    except (ValueError,OSError,subprocess.SubprocessError) as error:
        parser.exit(1,"Experiment refused: "+str(error)+"\n")
