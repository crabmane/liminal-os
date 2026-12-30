//! The calls of the Automation Bay, its watches, and the Engineering Lab, for the replay.
use liminal_base::{fail, js, json, Clock, Res, Value};
use liminal_harness::devtools::By;
use liminal_harness::web_studio::{Draw, Drawn};
use liminal_harness::{automation, sandbox, Harness};
use std::path::Path;

fn s(a: &[Value], i: usize) -> &str { a.get(i).and_then(Value::as_str).unwrap_or("") }
fn v(a: &[Value], i: usize) -> &Value { a.get(i).unwrap_or(&Value::Null) }
pub fn answer(h: &Harness, clock: &Clock, op: &str, a: &[Value]) -> Res<Value> {
    let times = |f: &dyn Fn(i64) -> Res<Option<i64>>| -> Res<Vec<Value>> { v(a, 1).as_array().into_iter().flatten().map(|t| Ok(f(t.as_i64().unwrap_or(0))?.into())).collect() };
    Ok(match op {
        "cron" => { let c = automation::parse_cron(a[0].as_str())?; let mut l = times(&|t| Ok(automation::cron_next(&c, t, clock)))?; l.insert(0, c.text.as_str().into()); l.into() }
        "nextRun" => times(&|t| automation::next_run(&a[0], t, clock))?.into(),
        "fillFolder" => { let d = h.workspaces().join("tide-tables").join(s(a, 0)); std::fs::create_dir_all(&d)?; for i in 0..a[2].as_u64().unwrap_or(0) { std::fs::write(d.join(format!("{}{i}", s(a, 1))), "x")?; } Value::Null }
        "ticks" => { for _ in 0..a[0].as_u64().unwrap_or(0) { h.automation_tick()?; } Value::Null }
        "told" => h.db().all("SELECT input FROM workflow_runs ORDER BY rowid", &[])?.iter().map(|r| {
            let mut l: Vec<String> = r["input"].as_str().unwrap_or("").split('\n').map(|l| { let k = l.trim_end_matches(|c: char| c.is_ascii_digit()); if l.len() > k.len() { format!("{}#", &l[..k.len().max(l.len() - 3)]) } else { l.into() } }).collect();
            l.sort_by(|a, b| js::cmp(a, b));
            json!(l)
        }).collect(),
        "watchRow" => {
            let Some(mut r) = h.db().get("SELECT * FROM workflow_watch WHERE workflow_id=?", a)? else { return Ok(Value::Null) };
            let read = |v: &Value| v.as_str().and_then(js::parse).unwrap_or_default();
            let files = |mut o: Value| { if let Some(m) = o.as_object_mut().filter(|m| !m.contains_key("head")) { for f in m.values_mut() { *f = json!([f[0], f[2]]); } let mut l: Vec<_> = std::mem::take(m).into_iter().collect(); l.sort_by(|x, y| js::cmp(&x.0, &y.0)); m.extend(l); } o };
            r["state"] = files(read(&r["state"]));
            let c = read(&r["candidate"]);
            r["candidate"] = if c.is_null() { c } else { json!({ "seen": files(c["seen"].clone()), "note": c["note"] }) };
            r.into()
        }
        "automation.create" => h.create_workflow(&a[0])?,
        "automation.update" => h.update_workflow(s(a, 0), &a[1])?,
        "automation.get" => h.workflow(s(a, 0))?,
        "automation.list" => h.workflows()?.into(),
        "automation.summary" => h.workflow_summary()?,
        "automation.remove" => h.remove_workflow(s(a, 0))?,
        "automation.templates" => h.workflow_templates().into(),
        "automation.fromTemplate" => h.workflow_from_template(&a[0])?,
        "automation.export" => h.export_workflow(s(a, 0))?,
        "automation.import" => h.import_workflow(&a[0], v(a, 1)["projectId"].as_str())?,
        "automation.start" => h.start_workflow(s(a, 0), v(a, 1).get("input").unwrap_or(&"".into()))?,
        "automation.run" => h.workflow_run(s(a, 0))?,
        "automation.runs" => h.workflow_runs(v(a, 0)["workflowId"].as_str(), v(a, 0)["limit"].as_i64().unwrap_or(30))?.into(),
        "automation.recoverBlueprint" => h.recover_blueprint(&a[0])?,
        "automation.productionReport" => h.production_report(s(a, 0))?,
        "automation.cancel" => h.cancel_run(s(a, 0))?,
        "automation.decide" => h.decide_step(s(a, 0), s(a, 1), s(a, 2))?,
        "automation.waiting" => h.waiting_steps()?.into(),
        "automation.tick" => h.automation_tick()?.into(),
        "automation.nextRetryAt" => h.next_retry_at()?.into(),
        "automation.hookSecret" => h.hook_secret(s(a, 0))?,
        "automation.hookCheck" => { h.hook_check(s(a, 0), s(a, 1))?; Value::Null }
        "automation.hook" => h.hook(s(a, 0), s(a, 1), v(a, 2))?,
        "automation.hooksListening" => h.hooks_listening()?.into(),
        "automation.watch" => h.workflow_watch(s(a, 0))?,
        "dev.status" => h.repo_status(s(a, 0))?,
        "dev.init" => h.start_repo(s(a, 0))?,
        "dev.importRepo" => h.import_repo(s(a, 0), s(a, 1))?,
        "dev.diff" => h.repo_diff(s(a, 0), v(a, 1)["file"].as_str())?,
        "dev.log" => h.repo_log(s(a, 0), v(a, 1)["limit"].as_i64().unwrap_or(20))?.iter().map(|c| c.to_json()).collect(),
        "dev.commit" => { let o = v(a, 2); h.commit(s(a, 0), &a[1], &By { by: o["by"].as_str().unwrap_or("user"), author: o["author"].as_str().map(Into::into), agent: o["agentId"].as_str(), task: o["taskId"].as_str() })?.to_json() }
        "dev.patch" => h.repo_patch(s(a, 0))?,
        "dev.saveCheck" => h.save_check(a[0].as_str(), &a[1])?,
        "dev.removeCheck" => h.remove_check(s(a, 0))?,
        "dev.check" => h.check(s(a, 0))?,
        "dev.checks" => h.checks(v(a, 0)["projectId"].as_str())?.into(),
        "dev.checkRuns" => h.check_runs(v(a, 0)["checkId"].as_str(), v(a, 0)["projectId"].as_str(), v(a, 0)["limit"].as_i64().unwrap_or(20))?.into(),
        "dev.cancelCheckRun" => { h.cancel_check(s(a, 0))?; json!({ "id": a[0] }) }
        "boxArgs" => {
            let (o, text) = (v(a, 2), |v: &Value| v.as_str().unwrap_or("").to_owned());
            let list = |v: &Value| v.as_array().into_iter().flatten().map(text).collect::<Vec<_>>();
            let (there, keep) = (list(&o["there"]), list(&o["keep"]).iter().map(Into::into).collect::<Vec<_>>());
            let env: Vec<_> = o["env"].as_object().into_iter().flatten().map(|(k, v)| (k.clone(), text(v))).collect();
            json!(sandbox::box_args(Path::new(s(a, 0)), &list(&a[1]), &sandbox::View { cwd: o["cwd"].as_str().map(Path::new), env: &env, keep: &keep, network: o["network"] == true, home: Path::new("/home/me"), exists: &|p| there.iter().any(|t| Path::new(t) == p), link: &|p| o["links"][&*p.to_string_lossy()].as_str().map(Into::into) }))
        }
        "runCheck" => { let r = h.run_check(s(a, 0))?; h.await_check(&r)? }
        "cancelled" => { let r = h.run_check(s(a, 0))?; std::thread::sleep(std::time::Duration::from_millis(300)); h.cancel_check(&r)?; h.await_check(&r)? }
        "many" => { for _ in 0..a[1].as_u64().unwrap_or(0) { let r = h.run_check(s(a, 0))?; h.await_check(&r)?; } Value::Null }
        _ => fail!("no call {op}"),
    })
}
/// Git beside the app's own, for what an owner does in a checkout.
pub fn git(dir: &Path, args: &[&str]) -> String {
    let mut c = std::process::Command::new("git");
    for (k, _) in std::env::vars_os() { if k.to_string_lossy().starts_with("GIT_") { c.env_remove(k); } }
    let out = c.arg("-C").arg(dir).args(["-c", "user.name=Mo", "-c", "user.email=mo@example.invalid", "-c", "commit.gpgsign=false"]).args(args).env("GIT_CONFIG_NOSYSTEM", "1").env("GIT_CONFIG_GLOBAL", "/dev/null").output().expect("git runs");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).into_owned()
}
fn swap(text: &str, from: &str, to: &str, stop: impl Fn(char) -> bool) -> String {
    let mut parts = text.split(from);
    let mut out = parts.next().unwrap_or("").to_owned();
    for p in parts { out.push_str(to); out.push_str(p.trim_start_matches(|c| !stop(c))); }
    out
}
/// Names commits, dates and this computer's folders by stand-ins, as the recording does.
pub fn mask(dir: &Path, commits: &mut Vec<String>, text: &str) -> String {
    let mut spaces: Vec<_> = std::fs::read_dir(dir.join("world/workspaces")).into_iter().flatten().flatten().map(|e| e.path()).collect();
    spaces.sort();
    for p in std::iter::once(dir.join("src")).chain(spaces) {
        if p.join(".git/HEAD").exists() { for c in git(&p, &["rev-list", "--all", "--reflog", "--reverse", "--topo-order"]).lines() { if !commits.iter().any(|x| x == c) { commits.push(c.into()); } } }
    }
    let mut text = text.to_owned();
    for (i, c) in commits.iter().enumerate() { text = text.replace(c.as_str(), &format!("<c{i}>")).replace(&c[..12], &format!("<c{i}:12>")).replace(&c[..7], &format!("<c{i}:7>")); }
    text = swap(&text, "Date: ", "Date: then", |c| c == '\\' || c == '\n');
    text = swap(&text, "\"resolved\":\"", "\"resolved\":\"found", |c| c == '"');
    // A day before a name and a colon, in a log an agent is told.
    let chars: Vec<char> = text.chars().collect();
    let (mut out, mut i) = (String::new(), 0);
    while i < chars.len() {
        let day = chars.len() > i + 11 && chars[i..i + 10].iter().enumerate().all(|(k, c)| if k == 4 || k == 7 { *c == '-' } else { c.is_ascii_digit() }) && chars[i + 10] == ' ';
        if day && chars[i + 11..].iter().take_while(|c| **c != ':').count() < 40 { out.push_str("day "); i += 11; } else { out.push(chars[i]); i += 1; }
    }
    let mut parts = out.split("\"at\":");
    let mut whole = parts.next().unwrap_or("").to_owned();
    for p in parts { let n = p.bytes().take_while(u8::is_ascii_digit).count(); if n == 13 && p[n..].starts_with(",\"subject\"") { whole.push_str("\"at\":0"); whole.push_str(&p[n..]); } else { whole.push_str("\"at\":"); whole.push_str(p); } }
    whole
}

/// The Web Studio's calls, with a stand-in that draws a page.
pub const STUDIO: &[&str] = &["drawer", "pictures", "spoil", "fill", "exportSite"];
pub fn studio(h: &Harness, dir: &Path, drawer: &std::cell::RefCell<Option<Value>>, op: &str, a: &[Value]) -> Res<Value> {
    let kept = || -> Res<Vec<std::path::PathBuf>> { let mut l: Vec<_> = std::fs::read_dir(dir.join("world/site-previews"))?.map(|e| Ok(e?.path())).collect::<Res<_>>()?; l.sort(); Ok(l) };
    Ok(match op {
        "drawer" => { *drawer.borrow_mut() = Some(a[0].clone()); Value::Null }
        "pictures" => kept()?.iter().map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned())).collect(),
        "spoil" => { for f in kept()? { std::fs::write(f, "other")?; } Value::Null }
        "fill" => { std::fs::write(dir.join("world/workspaces/tide-tables").join(s(a, 0)), s(a, 1).repeat(a[2].as_u64().expect("times") as usize))?; Value::Null }
        "exportSite" => h.export_site(&a[0], &a[1].as_str().map_or(a[1].clone(), |d| d.replacen('~', &dir.to_string_lossy(), 1).into()), &a[2])?,
        "sites.rules" => h.site_rules(),
        "sites.list" => h.sites()?.into(),
        "sites.get" => h.site(&a[0])?,
        "sites.create" => h.create_site(&a[0])?,
        "sites.update" => h.update_site(&a[0], &a[1], v(a, 2))?,
        "sites.remove" => json!({ "removed": true, "cancelled": h.remove_site(&a[0], v(a, 1))?, "filesKept": true }),
        "sites.starter" => h.add_site_starter(&a[0], v(a, 1))?,
        "sites.askPage" => h.ask_site_page(&a[0], &a[1], v(a, 2))?,
        "sites.check" => h.check_site(&a[0])?,
        "sites.preview" => {
            let how = drawer.borrow().clone();
            let draw = |_: &Draw<'_>| -> Res<Option<Drawn>> {
                let x = how.clone().unwrap_or_default();
                if let Some(no) = x["fail"].as_str() { fail!("{no}"); }
                if let Some(f) = x["change"].as_str() { std::fs::write(dir.join(f), "changed")?; }
                let n = |k: &str| x[k].as_i64().unwrap_or(0);
                Ok(x.is_object().then(|| Drawn { png: x["png"].as_str().unwrap_or("").repeat(x["times"].as_u64().unwrap_or(1) as usize).into_bytes(), served: n("served"), blocked: n("blocked"), blank: x["blank"] == true }))
            };
            h.preview_site(&a[0], &a[1], how.is_some().then_some(&draw))?
        }
        "sites.picture" => h.site_picture(&a[0])?,
        "sites.submit" => h.submit_site(&a[0], &a[1], v(a, 2))?,
        "sites.approve" => h.approve_site(&a[0], &a[1], v(a, 2))?,
        "sites.sendBack" => h.send_site_back(&a[0], &a[1], v(a, 2))?,
        _ => panic!("no call {op}"),
    })
}

pub const MEDIA: &[&str] = &["mediaPut", "mediaTools", "bringIn", "handed"];
pub fn media(h: &Harness, dir: &Path, op: &str, a: &[Value]) -> Res<Value> {
    let work = dir.join("world/workspaces/tide-tables");
    let asked = |keys: &[&str]| -> Res<Value> { let r = h.ask_production_draft(&a[0], &a[1], v(a, 2))?; Ok(if keys.is_empty() { r } else { keys.iter().map(|k| ((*k).to_owned(), r[*k].clone())).collect::<liminal_base::Map<_, _>>().into() }) };
    Ok(match op {
        "mediaPut" => { crate::samples::put(&work, a)?; Value::Null }
        "mediaTools" => { let mut t = h.media_tools(); t["programs"] = t["programs"].as_array().into_iter().flatten().map(|p| p["name"].clone()).collect(); t }
        "bringIn" => {
            let got = h.bring_in_media(&a[0], &work.join(s(a, 1)).to_string_lossy(), liminal_harness::media_files::LIMITS)?;
            std::fs::OpenOptions::new().write(true).open(work.join(&got.rel))?.set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_700_000_000))?;
            let mut r = json!({ "rel": got.rel, "sha256": got.sha256, "bytes": got.bytes, "type": got.kind });
            if got.already { r["already"] = true.into(); }
            r
        }
        "handed" => asked(&["taskId", "handed", "revision"])?,
        "media.list" => h.productions()?.into(),
        "media.get" => h.production(&a[0])?,
        "media.create" => h.create_production(&a[0])?,
        "media.update" => h.update_production(&a[0], &a[1], v(a, 2))?,
        "media.remove" => json!({ "removed": true, "cancelled": h.remove_production(&a[0], v(a, 1))?, "filesKept": true }),
        "media.candidates" => h.media_candidates(&a[0])?,
        "media.register" => h.register_media(&a[0], &a[1], v(a, 2))?,
        "media.verify" => h.verify_media(&a[0])?,
        "media.standing" => json!(h.standing_media(&a[0], s(a, 1))?),
        "media.submit" => h.submit_production(&a[0], &a[1], v(a, 2))?,
        "media.approve" => h.approve_production(&a[0], &a[1], v(a, 2))?,
        "media.sendBack" => h.send_production_back(&a[0], &a[1], v(a, 2))?,
        "media.askDraft" => asked(&[])?,
        "media.useProposal" => h.use_production_proposal(&a[0], v(a, 1))?,
        "media.dropProposal" => h.drop_production_proposal(&a[0], v(a, 1))?,
        "media.attachments" => h.attachments(&a[0])?.into(),
        "media.attach" => h.attach_media(&a[0], &a[1], v(a, 2))?,
        "media.detach" => h.detach_media(&a[0], &a[1], v(a, 2))?,
        "media.recordPublished" => h.publish_piece(&a[0], &a[1], v(a, 2))?,
        _ => panic!("no call {op}"),
    })
}
