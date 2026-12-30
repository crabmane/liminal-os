//! The files of the Media Studio against what the original JavaScript answered.
#![cfg(unix)]
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, js, json, Fail, Map, Res, Value};
use liminal_harness::media_files as files;
use std::path::PathBuf;
mod samples;

fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
struct Files(PathBuf, Value);
impl Files {
    fn answer(&self, op: &str, a: &[Value]) -> Res<Value> {
        let (dir, work) = (&self.0, self.0.join("work"));
        let at = |v: &Value| text(v).replacen('~', &dir.to_string_lossy(), 1);
        let limits = |how: &Value| { let (mut l, n) = (files::LIMITS, &how["limits"]); if let Some(b) = n["bytes"].as_u64() { l.bytes = b; } for (k, to) in [("list", &mut l.list), ("walk", &mut l.walk), ("depth", &mut l.depth)] { if let Some(x) = n[k].as_u64() { *to = x as usize; } } l };
        let cues = |t: &str| files::parse_subtitles(t, &files::LIMITS).map(|(f, n)| json!({ "format": f, "cues": n }));
        let how = a.get(1).unwrap_or(&Value::Null);
        Ok(match op {
            "types" => {
                let types: Map<String, Value> = files::TYPES.iter().map(|t| (t.id.into(), json!({ "kind": t.kind, "label": t.label, "ext": t.ext }))).collect();
                let l = files::LIMITS;
                json!([types, files::MEDIA_KINDS.iter().map(|(k, v)| ((*k).to_owned(), Value::from(*v))).collect::<Map<_, _>>(), { "bytes": l.bytes, "list": l.list, "walk": l.walk, "depth": l.depth, "subtitles": l.subtitles, "cues": l.cues }])
            }
            "sniff" => match files::sniff(&js::from_base64(text(&self.1["heads"][a[0].as_u64().expect("place") as usize]))) { files::Seen::Type(t) => json!({ "type": t }), files::Seen::Saw(s) => json!({ "type": null, "saw": s }) },
            "subtitles" => cues(text(&self.1["subtitles"][a[0].as_u64().expect("place") as usize]))?,
            "long" => cues(&a.iter().map(|p| text(&p[0]).repeat(p[1].as_u64().expect("times") as usize)).collect::<String>())?,
            "cues" => cues(&(0..a[0].as_u64().expect("number")).map(|i| format!("1\n00:00:01,000 --> 00:00:02,000\n{i}\n")).collect::<Vec<_>>().join("\n"))?,
            "put" => { samples::put(dir, a)?; Value::Null }
            "inspect" => { let f = files::inspect(&work, text(&a[0]), &files::Look { kind: how["kind"].as_str(), limits: limits(how), ..files::Look::default() })?; json!({ "rel": f.rel, "sha256": f.sha256, "bytes": f.bytes, "type": f.kind, "mtimeMs": f.mtime }) }
            "list" => files::list(&work, a[0]["kind"].as_str(), &limits(&a[0]))?,
            "link" => { std::os::unix::fs::symlink(at(&a[0]), at(&a[1]))?; Value::Null }
            "bringIn" => {
                let has = how["has"].as_str();
                let known = |_: &str| if has == Some("fail") { fail!("It broke.") } else { Ok(has.map(Into::into)) };
                let b = files::bring_in(&at(&a[0]), &work, how["kind"].as_str(), limits(how), has.is_some().then_some(&known))?;
                let mut v = json!({ "rel": b.rel, "sha256": b.sha256, "bytes": b.bytes, "type": b.kind });
                if b.already { v["already"] = true.into(); }
                v
            }
            "taken" => { for i in 1..1000 { std::fs::write(work.join("media").join(if i > 1 { format!("a-{i}.png") } else { "a.png".into() }), "")?; } Value::Null }
            "names" => { let mut l: Vec<String> = std::fs::read_dir(dir.join(text(&a[0])))?.map(|e| Ok(e?.file_name().to_string_lossy().into_owned())).collect::<Res<_>>()?; l.sort_by(|a, b| js::cmp(a, b)); json!(l) }
            op => panic!("no call {op}"),
        })
    }
}
impl Subject for Files {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone(), js::read(&std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../../../scripts/rust-cases/lib/media-heads.json"))?)?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { self.answer(op, a).map_err(|e| Fail(e.0.replace(&*self.0.to_string_lossy(), "<profile>"))) }
}
#[test] fn the_files_of_the_studio_answer_as_recorded() { assert_eq!(run::<Files>(include_str!("../../../cases/harness-media-files.json")), 6); }

/// A pipe is not waited for, and a file that changes while it is read gives no hash and leaves no copy.
#[test]
fn a_file_that_does_not_stand_still_is_refused() {
    let dir = liminal_base::files::real(&std::env::temp_dir()).expect("temp").join(format!("liminal-media-{}", liminal_base::ids::uuid()));
    let (work, big) = (dir.join("work"), dir.join("big.png"));
    std::fs::create_dir_all(&work).expect("folder");
    samples::put(&dir, &[json!("big.png"), json!("png"), json!("x"), json!(0), json!(900_000)]).expect("file");
    let asked = std::cell::Cell::new(0);
    let grow = || { asked.set(asked.get() + 1); if asked.get() == 2 { std::io::Write::write_all(&mut std::fs::OpenOptions::new().append(true).open(&big).expect("open"), b"more").expect("grown"); } false };
    let look = files::Look { stop: &grow, ..files::Look::default() };
    assert_eq!(files::inspect(&dir, "big.png", &look).expect_err("grew").why, "changed");
    let stop = || true;
    assert_eq!(files::inspect(&dir, "big.png", &files::Look { stop: &stop, ..files::Look::default() }).expect_err("stopped").text, "Reading big.png was stopped.");
    assert!(std::process::Command::new("mkfifo").arg(dir.join("pipe")).status().expect("mkfifo").success());
    assert_eq!(files::inspect(&dir, "pipe", &files::Look::default()).expect_err("pipe").text, "pipe is not an ordinary file.");
    // A copy that runs is stopped when the app quits, and leaves nothing.
    let known = |_: &str| { files::stop_bring_ins(); Ok(None) };
    assert_eq!(files::bring_in(&big.to_string_lossy(), &work, Some("image"), files::LIMITS, Some(&known)).expect_err("stopped").text, "Bringing in big.png was stopped.");
    assert_eq!(std::fs::read_dir(work.join("media")).expect("media").count(), 0);
    std::fs::remove_dir_all(dir).expect("remove");
}
