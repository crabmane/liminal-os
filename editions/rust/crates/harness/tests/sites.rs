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
            "scanCase" => {
                let (_, canonical) = files::scan(&work, "site", &files::LIMITS)?;
                let got = files::scan(&work, "SITE", &files::LIMITS);
                if work.join("SITE").exists() {
                    let (name, actual) = got?;
                    assert_eq!(name, "SITE");
                    assert_eq!(actual.files_json(), canonical.files_json());
                    assert_eq!(actual.pages, canonical.pages);
                    assert_eq!(actual.bytes, canonical.bytes);
                    assert_eq!(actual.sha, canonical.sha);
                    assert_eq!(actual.skipped, canonical.skipped);
                } else {
                    assert_eq!(got.unwrap_err().0, "There is no folder SITE/ in this project yet.");
                }
                "verified".into()
            }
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

/// A page in a window that asks what the case says. The types leave out a page that is no text and a width that is no number.
struct Window(PathBuf);
impl Subject for Window {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        use liminal_harness::{site_preview as preview, web_studio::{Draw, VIEWPORTS}};
        if op == "names" { return Ok(json!([preview::SCHEME, VIEWPORTS.iter().map(|v| [v.0, v.1]).collect::<Vec<_>>()])); }
        let work = self.0.join("work");
        let mut on = preview::Showing::new(&Draw { workspace: &work, folder: "site", page: a[0]["page"].as_str().unwrap_or("\0"), width: js::safe_int(&a[0]["width"]).unwrap_or(0) })?;
        let token = on.url.split('/').nth(2).expect("a host").to_owned();
        let mut said = vec![json!([on.url, on.width, on.height])];
        for ask in a.get(1).and_then(Value::as_array).into_iter().flatten() {
            let url = text(&ask[1]).replacen('~', &token, 1);
            match text(&ask[0]) {
                "stay" => on.stay(),
                "may" => said.push(on.allows(&url).into()),
                how => { let r = on.answer(how, &url); said.push(json!([r.status, r.kind, r.policy == preview::policy(Some(&token)), r.body.map(|b| String::from_utf8_lossy(&b).into_owned())])); }
            }
        }
        let pixels: Vec<u8> = a.get(2).and_then(Value::as_array).map_or(vec![1, 2, 3, 4, 5, 6, 7, 8], |l| l.iter().filter_map(Value::as_u64).map(|n| n as u8).collect());
        Ok(json!({ "said": said, "served": on.served, "blocked": on.blocked, "blank": preview::flat(&pixels) }))
    }
}
#[test] fn the_window_of_a_page_is_handed_what_is_recorded() { assert_eq!(run::<Window>(include_str!("../../../cases/harness-site-preview.json")), 4); }
#[test]
fn the_policy_of_a_page_lets_nothing_in_but_its_own_files() {
    use liminal_harness::site_preview::policy;
    assert_eq!(policy(None), "default-src 'none'; form-action 'none'; base-uri 'none'");
    assert_eq!(policy(Some("t")), "default-src 'none'; img-src liminal-site://t data:; style-src liminal-site://t 'unsafe-inline'; font-src liminal-site://t; media-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'");
}
