//! The Web Studio's rules and files against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Fail, Res, Value};
use liminal_harness::{site_files as files, site_rules as rules};
use std::path::PathBuf;

fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
struct Rules(Value);
impl Rules {
    fn one(&self, f: &str, html: &str, how: &Value) -> Value {
        let list: Vec<String> = how["files"].as_array().into_iter().flatten().filter_map(|f| f.as_str().map(Into::into)).collect();
        let r = match f { "check" => rules::check(html, text(&how["page"]), &list), "checkStyle" => rules::check_style(html, text(&how["file"]), &list), "checkSvg" => rules::check_svg(html, text(&how["file"])), "tokenize" => rules::tokenize(html), f => panic!("no {f}") };
        let sha = js::sha256(js::stringify(&r));
        if let Some(l) = r.as_array() { return json!([l.len(), sha]); }
        let mut out = vec![sha.into(), r["total"].clone()];
        out.extend(r["findings"].as_array().into_iter().flatten().take(8).map(|f| format!("{} {} {}", text(&f["rule"]), f["line"], text(&f["text"])).into()));
        out.extend(r["limits"].as_array().into_iter().flatten().cloned());
        out.into()
    }
}
impl Subject for Rules {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(js::read(&std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../../../scripts/rust-cases/lib/site-pages.json"))?)?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "rules" => json!([rules::RULES_VERSION, rules::SAYS, rules::MAX_BYTES, rules::RULES.iter().map(|r| json!({ "id": r.id, "group": r.group, "title": r.title })).collect::<Vec<_>>()]),
            "page" => { let p = &self.0[a[0].as_u64().expect("place") as usize]; self.one(text(&p[0]), text(&p[1]), &p[2]) }
            f => { let html: String = a[0].as_array().expect("pieces").iter().map(|p| text(&p[0]).repeat(p[1].as_u64().expect("times") as usize)).collect(); self.one(f, &html, a.get(1).unwrap_or(&Value::Null)) }
        })
    }
}
#[test] fn the_rules_answer_as_recorded() { assert_eq!(run::<Rules>(include_str!("../../../cases/harness-site-rules.json")), 6); }

#[cfg(unix)]
struct Files(PathBuf);
#[cfg(unix)]
impl Files {
    fn answer(&self, op: &str, a: &[Value]) -> Res<Value> {
        let (dir, work) = (&self.0, self.0.join("work"));
        let at = |v: &Value| text(v).replacen('~', &dir.to_string_lossy(), 1);
        let limits = |v: Option<&Value>| {
            let mut l = files::LIMITS;
            let n = |k: &str| v.and_then(|v| v[k].as_u64());
            for (k, to) in [("files", &mut l.files), ("pages", &mut l.pages), ("depth", &mut l.depth), ("folders", &mut l.folders), ("skipped", &mut l.skipped), ("path", &mut l.path)] { if let Some(n) = n(k) { *to = n as usize; } }
            for (k, to) in [("bytes", &mut l.bytes), ("file", &mut l.file)] { if let Some(n) = n(k) { *to = n; } }
            l
        };
        Ok(match op {
            "folderName" => files::folder_name(a[0].as_str())?.into(),
            "types" => { let l = files::LIMITS; json!([{ "files": l.files, "bytes": l.bytes, "file": l.file, "pages": l.pages, "depth": l.depth, "folders": l.folders, "skipped": l.skipped, "path": l.path }, files::TYPES]) }
            "scan" => { let (name, s) = files::scan(&work, text(&a[0]), &limits(a.get(1)))?; json!({ "folder": name, "files": s.files_json(), "pages": s.pages, "bytes": s.bytes, "sha": s.sha, "skipped": s.skipped_json() }) }
            "resolve" => files::resolve(&work, text(&a[0]), text(&a[1]), &limits(a.get(2))).map_or(Value::Null, |s| json!({ "abs": s.abs.to_string_lossy(), "rel": s.rel, "type": s.kind, "bytes": s.bytes })),
            "exportTo" => { let (dest, s) = files::export_to(&work, text(&a[0]), &at(&a[1]), a.get(2).and_then(|h| h["expect"].as_str()), &limits(a.get(2)))?; json!({ "files": s.files.len(), "bytes": s.bytes, "sha": s.sha, "dest": dest.to_string_lossy(), "skipped": s.skipped_json() }) }
            "link" => { std::os::unix::fs::symlink(at(&a[0]), at(&a[1]))?; Value::Null }
            "many" => { for i in 0..a[1].as_u64().expect("number") { std::fs::write(work.join(format!("{}{i}", text(&a[0]))), "x")?; } Value::Null }
            op => panic!("no call {op}"),
        })
    }
}
#[cfg(unix)]
impl Subject for Files {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> { self.answer(op, a).map_err(|e| Fail(e.0.replace(&*self.0.to_string_lossy(), "<profile>"))) }
}
#[cfg(unix)]
#[test] fn the_files_of_a_site_answer_as_recorded() { assert_eq!(run::<Files>(include_str!("../../../cases/harness-site-files.json")), 6); }
