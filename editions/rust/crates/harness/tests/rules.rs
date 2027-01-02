//! Rules the native harness keeps that no recording can show: what it leaves to the desktop edition,
//! and what it never does.
use liminal_base::{json, Clock, Value};
use liminal_harness::providers::{Asked, Reply, Tokens};
use liminal_harness::{How, Harness, Runner};
use std::cell::RefCell;
use std::path::PathBuf;

struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self { let d = std::env::temp_dir().join(format!("liminal-rules-{name}-{}", std::process::id())); let _ = std::fs::remove_dir_all(&d); Self(d) }
    fn open(&self) -> Harness { Harness::open(&self.0, Clock::fixed(1_767_000_000_000), How::default()).expect("opens") }
}
impl Drop for Folder { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

fn script(turns: Value) -> Value { json!({ "kind": "scripted", "script": turns }) }
/// An agent with this provider, a project, and one task for them.
fn task(h: &Harness, provider: Value, budget: Value) -> (String, String) {
    let a = h.create_agent(&json!({ "name": "Ada", "provider": provider })).expect("agent").id;
    let p = h.create_project(&json!({ "name": "Tides" })).expect("project").id;
    let t = h.create_task(&json!({ "projectId": p, "agentId": a, "title": "T", "goal": "G", "budget": budget })).expect("task").id;
    (a, t)
}
fn work(h: &Harness) { let r = Runner::new(h); assert!(r.start().expect("lock")); r.run_ready().expect("runs"); }
fn kinds(h: &Harness) -> Vec<String> { h.events.list(0, 1000, None).expect("events").into_iter().map(|e| e.kind).collect() }

#[test]
fn a_task_of_the_last_room_to_move_runs_here_and_its_draft_waits_for_the_owner() {
    let f = Folder::new("rooms");
    let h = f.open();
    let (a, t) = task(&h, script(json!([{ "say": "A draft." }])), json!({}));
    let project = h.task(&t).expect("task").project_id;
    let made = h.create_production(&json!({ "projectId": project, "kind": "script", "name": "Tides" })).expect("made");
    let asked = h.ask_production_draft(&made["id"], &json!({ "agentId": a }), &made["revision"]).expect("asked");
    let own = asked["taskId"].as_str().expect("a task");
    assert_eq!(h.elsewhere_refusal(own).expect("asked"), None);
    work(&h);
    assert_eq!(h.task(own).expect("task").status, "done");
    let now = h.production(&made["id"]).expect("there");
    assert_eq!((now["state"].as_str(), now["body"].as_str()), (Some("draft"), Some("")), "nothing is written over the owner's text");
    h.use_production_proposal(&made["id"], &now["revision"]).expect("used by the owner");
    assert_eq!(h.production(&made["id"]).expect("there")["body"], "A draft.");
}
#[test]
fn a_model_this_edition_cannot_ask_is_refused_plainly_and_nothing_stands_in_for_it() {
    for (name, provider) in [("code", json!({ "kind": "claude-code", "model": "sonnet" })), ("magnitude", json!({ "kind": "magnitude", "model": "m" }))] {
        let f = Folder::new(name);
        let h = f.open();
        let (a, t) = task(&h, provider, json!({}));
        h.set_fallbacks(&a, &json!([{ "kind": "ollama", "model": "m", "endpoint": "http://127.0.0.1:9" }]), &json!(0), true).expect("a route");
        work(&h);
        let t = h.task(&t).expect("task");
        assert_eq!((t.status.as_str(), t.usage.steps), ("failed", 0));
        assert!(t.error.expect("a reason").contains("has not been moved to the native edition yet, so nothing was sent to it"));
        assert!(!kinds(&h).contains(&"route.fallback".into()));
    }
}
#[test]
fn a_model_at_a_spending_limit_is_not_asked() {
    let f = Folder::new("limits");
    let h = f.open();
    let (_, t) = task(&h, json!({ "kind": "ollama", "model": "m" }), json!({}));
    let limit = h.set_spend_limit(&json!({ "scope": "organization", "period": "day", "tokens": 0 }), &Value::Null).expect("limit");
    let asked = RefCell::new(0);
    let r = Runner::with(&h, |_| { *asked.borrow_mut() += 1; Ok(Reply { text: "Done.".into(), calls: vec![], model: "m".into(), usage: Tokens { input: 1, output: 1, estimated: false }, truncated: false, protocol_error: None }) });
    assert!(r.start().expect("lock"));
    r.run_ready().expect("runs");
    r.run_ready().expect("runs");
    assert_eq!((h.task(&t).expect("task").status.as_str(), *asked.borrow()), ("queued", 0));
    assert_eq!(kinds(&h).iter().filter(|k| *k == "agent.state").count(), 1, "said once");
    h.set_spend_limit(&json!({ "scope": "organization", "period": "day", "tokens": 9 }), &limit["revision"]).expect("raised");
    r.run_ready().expect("runs");
    assert_eq!((h.task(&t).expect("task").status.as_str(), *asked.borrow()), ("done", 1));
}
#[test]
fn what_a_client_proposes_waits_beside_the_rest() {
    let f = Folder::new("waits");
    let h = f.open();
    assert_eq!(h.approval_queue().expect("queue"), json!({ "items": [], "calls": 0, "steps": 0, "requests": 0 }));
    h.events.db.exec("INSERT INTO mcp_requests VALUES('r','g','propose_task','{}','d','s','pending',NULL,NULL,1,NULL)").expect("request");
    let q = h.approval_queue().expect("queue");
    // Its access is not on record, so it can be read here and not approved.
    assert_eq!((&q["requests"], &q["items"][0]["kind"], &q["items"][0]["canApprove"]), (&json!(1), &json!("mcp"), &json!(false)));
}
#[test]
fn a_reply_cut_off_at_the_budget_runs_nothing() {
    let f = Folder::new("cut");
    let h = f.open();
    let (_, t) = task(&h, json!({ "kind": "ollama", "model": "m" }), json!({ "maxTokens": 3000 }));
    let caps = RefCell::new(Vec::new());
    let r = Runner::with(&h, |q| {
        caps.borrow_mut().push(q.max_output_tokens.expect("a cap near the end of the budget"));
        let call = Asked { id: "c".into(), name: "write_file".into(), arguments: Some(json!({ "path": "a", "content": "b" })) };
        Ok(Reply { text: "half".into(), calls: vec![call], model: "m".into(), usage: Tokens { input: 100, output: q.max_output_tokens.unwrap_or(0), estimated: false }, truncated: true, protocol_error: None })
    });
    assert!(r.start().expect("lock"));
    r.run_ready().expect("runs");
    let t = h.task(&t).expect("task");
    assert_eq!((t.status.as_str(), t.usage.steps), ("failed", 1));
    assert!(t.error.expect("a reason").starts_with("The reply was cut off at the token budget (") && (1..3000).contains(&caps.borrow()[0]));
    assert_eq!(h.events.db.int("SELECT COUNT(*) FROM tool_calls", &[]).expect("count"), 0);
}
#[test]
fn only_one_runner_works_on_a_world() {
    let f = Folder::new("lock");
    let h = f.open();
    let (_, t) = task(&h, script(json!([{ "say": "done" }])), json!({}));
    let first = Runner::new(&h);
    assert!(first.start().expect("lock"));
    let watching = Harness::open(&f.0, Clock::fixed(1), How { attach: true, expire: true }).expect("opens");
    let second = Runner::new(&watching);
    assert!(!second.start().expect("held"));
    assert_eq!((second.run_ready().expect("nothing"), second.status().owner), (0, Some(std::process::id().into())));
    drop(second);
    assert!(f.0.join("harness.lock").exists(), "a watcher leaves the owner's lock alone");
    first.close();
    assert!(!f.0.join("harness.lock").exists());
    let third = Runner::new(&watching);
    assert!(third.start().expect("free again"));
    third.run_ready().expect("runs");
    assert_eq!(watching.task(&t).expect("task").status, "done");
}
#[test]
fn stopping_from_another_thread_puts_the_task_back() {
    let f = Folder::new("stop");
    let h = f.open();
    let (_, t) = task(&h, json!({ "kind": "ollama", "model": "m" }), json!({}));
    let r = Runner::with(&h, |q| { while !q.stop.stopped() { std::thread::yield_now(); } Ok(Reply { text: "late".into(), ..Reply::default() }) });
    assert!(r.start().expect("lock"));
    let stop = r.stopper();
    let other = std::thread::spawn(move || stop.stop());
    r.run_ready().expect("runs");
    other.join().expect("joined");
    let t = h.task(&t).expect("task");
    assert_eq!((t.status.as_str(), t.usage.steps, t.result), ("queued", 0, None));
}
#[cfg(unix)]
#[test]
fn what_has_run_is_not_run_again_because_its_result_could_not_be_written() {
    // One write is refused with the words SQLite has for a full disk; the others are taken.
    for (name, tool, args, refused) in [
        ("write", "write_file", json!({ "path": "a.txt", "content": "mine" }), "BEFORE UPDATE ON main.tool_calls WHEN NEW.state='done'"),
        ("note", "remember", json!({ "title": "Frost", "body": "Late in May." }), "BEFORE INSERT ON main.memories"),
        ("result", "run_check", json!({ "name": "count" }), "BEFORE UPDATE ON main.check_runs"),
        ("started", "run_check", json!({ "name": "count" }), "BEFORE INSERT ON main.check_runs"),
    ] {
        let f = Folder::new(name);
        let h = f.open();
        let (_, t) = task(&h, script(json!([{ "say": "", "tool": { "name": tool, "arguments": args } }, { "say": "Done." }])), json!({}));
        let p = h.project(&h.task(&t).expect("task").project_id).expect("project");
        h.save_check(None, &json!({ "projectId": p.id, "name": "count", "program": "sh", "args": ["-c", "echo x >> ran.txt"], "ask": false })).expect("saved");
        let r = Runner::new(&h);
        assert!(r.start().expect("lock"));
        h.db().exec(&format!("CREATE TEMP TRIGGER full {refused} BEGIN SELECT RAISE(ABORT,'database or disk is full'); END")).expect("a trigger");
        let mut end = r.run_ready();
        for a in h.approvals("pending").expect("approvals") { h.decide(&a.id, "approved").expect("approved"); end = r.run_ready(); }
        assert_eq!(end.expect_err("refused").0, "database or disk is full", "{name}");
        assert!(r.run_ready().is_err());
        assert_eq!((h.task(&t).expect("task").status.as_str(), r.status().running, r.status().problem.is_some_and(|p| p.starts_with("This world could not save to its database (database or disk is full). What was about to start waits"))), ("running", vec![t.clone()], true), "{name}");
        std::fs::write(p.workspace.join("a.txt"), "changed since").expect("written");
        h.db().exec("DROP TRIGGER full").expect("room again");
        r.run_ready().expect("runs");
        assert_eq!((h.task(&t).expect("task").status.as_str(), r.status().problem), ("done", None), "{name}");
        let said = h.messages(&t).expect("messages").into_iter().find(|m| m["role"] == "tool").expect("a result")["content"].to_string();
        assert!(!said.contains("Error") && !said.contains("interrupted"), "{name}: {said}");
        match name {
            "write" => assert_eq!(std::fs::read_to_string(p.workspace.join("a.txt")).expect("read"), "changed since"),
            "note" => assert_eq!(h.db().int("SELECT COUNT(*) FROM memories WHERE title='Frost'", &[]).expect("count"), 1),
            _ => assert_eq!((std::fs::read_to_string(p.workspace.join("ran.txt")).expect("read").as_str(), h.db().int("SELECT COUNT(*) FROM check_runs WHERE status='passed'", &[]).expect("count")), ("x\n", 1), "{name}"),
        }
    }
}
#[test]
fn a_reply_that_waits_is_lost_with_its_runner_and_the_task_is_taken_up_again() {
    let f = Folder::new("lost");
    let h = f.open();
    let (_, t) = task(&h, json!({ "kind": "ollama", "model": "m" }), json!({}));
    let r = Runner::with(&h, |_| { h.db().exec("PRAGMA query_only=1")?; Ok(Reply { text: "Paid for.".into(), ..Reply::default() }) });
    assert!(r.start().expect("lock"));
    r.run_ready().expect_err("refused");
    drop(r);
    h.db().exec("PRAGMA query_only=0").expect("room again");
    assert_eq!((h.task(&t).expect("task").status.as_str(), f.0.join("harness.lock").exists()), ("running", false));
    drop(h);
    let h = f.open();
    assert_eq!((h.task(&t).expect("task").status.as_str(), h.task(&t).expect("task").usage.steps), ("queued", 0));
}
#[test]
fn a_draft_about_a_contact_starts_no_workflow_and_none_is_said_to_be_skipped() {
    let f = Folder::new("draft");
    let h = f.open();
    let (a, t) = task(&h, script(json!([{ "say": "done" }])), json!({}));
    h.cancel_task(&t).expect("cancelled");
    let p = h.task(&t).expect("task").project_id;
    h.events.db.run("INSERT INTO workflows VALUES('w','Nightly',?,'{}',1,NULL,'{\"on\":\"task.done\"}',1,NULL,1,1)", &[p.as_str().into()]).expect("workflow");
    let c = h.add_contact(&json!({ "name": "Mara Voss" })).expect("contact");
    let asked = h.draft_for_contact(&c["id"], &json!({ "agentId": a, "projectId": p, "ask": "A hello." })).expect("asked");
    work(&h);
    assert_eq!(h.task(asked["taskId"].as_str().expect("id")).expect("task").status, "done");
    assert_eq!(h.contact(&c["id"]).expect("contact")["entries"][0]["body"], "done");
    assert!(!kinds(&h).contains(&"workflow.skipped".into()));
}
#[test]
fn the_register_claims_nothing_this_edition_cannot_do() {
    let f = Folder::new("register");
    let h = f.open();
    h.create_agent(&json!({ "name": "Ada", "provider": { "kind": "ollama", "model": "m" } })).expect("agent");
    h.create_agent(&json!({ "name": "Cy", "provider": { "kind": "claude-code", "model": "sonnet" } })).expect("agent");
    let list = h.integrations_with(&|_| true);
    let of = |id: &str| list.iter().find(|r| r["id"] == id).expect("listed");
    assert_eq!((of("workers")["state"].as_str(), of("workers")["blocker"].as_str(), of("workers")["where"].is_null()), (Some("off"), Some("A build of this app that has this part."), true));
    assert_eq!((of("models-local")["state"].as_str(), of("models-local")["blocker"].clone()), (Some("ready"), Value::Null), "it can be asked, and nothing says it answered");
    assert_eq!((of("models-cloud")["state"].as_str(), of("models-cloud")["blocker"].as_str()), (Some("off"), Some("A build of this app that can ask 1 of these models. This one cannot yet: open this world in the desktop edition.")));
    assert!(list.iter().all(|r| r["state"] != "works"), "there is no project, so no check passed");
}
#[test]
fn what_a_call_sent_never_holds_a_token_of_this_world() {
    let f = Folder::new("tokens");
    let h = f.open();
    let (a, t) = task(&h, script(json!([{ "say": "ok" }])), json!({}));
    let (file, token) = liminal_harness::auth::ensure_token(&f.0, liminal_harness::auth::TOKEN_FILE).expect("made");
    assert_eq!(liminal_harness::auth::ensure_token(&f.0, liminal_harness::auth::TOKEN_FILE).expect("read").1, token);
    let p = h.task(&t).expect("task").project_id;
    let w = h.create_workflow(&json!({ "name": "W", "projectId": p, "trigger": { "on": "webhook" }, "steps": [{ "id": "s", "kind": "agent", "agentId": a, "goal": "{{input}}" }] })).expect("saved")["id"].as_str().expect("id").to_owned();
    let secret = h.hook_secret(&w).expect("secret")["secret"].as_str().expect("secret").to_owned();
    h.hook(&w, &secret, &json!({ "a": token, "b": [secret, format!("x{token}")] })).expect("noted");
    let kept = h.events.db.value("SELECT pending_note FROM workflow_watch", &[]).expect("row").to_string();
    assert!(!kept.contains(&token) && !kept.contains(&secret) && kept.matches("[redacted secret]").count() == 3, "{kept}");
    assert_eq!(["Too many wrong calls. Wait a minute.", "That address and secret start nothing here.", "The body holds more than 64 levels of lists and records."].map(|t| liminal_harness::watch::hook_status(&liminal_base::Fail::new(t))), [429, 401, 400]);
    #[cfg(unix)]
    {
        std::fs::set_permissions(&file, std::os::unix::fs::PermissionsExt::from_mode(0o644)).expect("mode");
        assert!(liminal_harness::auth::read_token(&file).expect_err("refused").0.contains("can be read by other users"));
    }
    let _ = file;
}
#[test]
fn a_check_that_cannot_be_boxed_does_not_run_while_the_owner_wants_it_boxed() {
    let f = Folder::new("boxed");
    let h = f.open();
    let p = h.create_project(&json!({ "name": "Tides" })).expect("project");
    h.set_sandbox(true).expect("on");
    let c = h.save_check(None, &json!({ "projectId": p.id, "name": "test", "program": if cfg!(windows) { "hostname" } else { "touch" }, "args": if cfg!(windows) { json!([]) } else { json!(["made"]) } })).expect("saved");
    let run = h.run_check(c["id"].as_str().expect("id")).expect("begun");
    let r = h.await_check(&run).expect("ended");
    match liminal_harness::sandbox::probe() {
        Ok(_) => assert_eq!((&r["status"], r["command"].as_str().expect("command").ends_with("(in a sandbox)")), (&json!("passed"), true)),
        Err(why) => assert_eq!((r["status"].as_str(), r["output"].as_str(), p.workspace.join("made").exists()), (Some("error"), Some(format!("The check did not run. Checks are set to run in a sandbox. {why}").as_str()), false)),
    }
    assert!(!p.workspace.join(".git").exists(), "nothing is left behind");
}
#[cfg(unix)]
#[test]
fn a_world_that_closes_stops_its_checks_and_says_so_when_it_opens_again() {
    let f = Folder::new("closing");
    let h = f.open();
    let p = h.create_project(&json!({ "name": "Tides" })).expect("project");
    let c = h.save_check(None, &json!({ "projectId": p.id, "name": "slow", "program": "sh", "args": ["-c", "(sleep 1; echo late > late.txt) & wait"] })).expect("saved");
    let run = h.run_check(c["id"].as_str().expect("id")).expect("begun");
    drop(h);
    let h = f.open();
    let r = h.check_run(&run).expect("run");
    assert_eq!((r["status"].as_str(), r["output"].as_str()), (Some("interrupted"), Some("The app closed before this check finished, so its result is unknown.")));
    std::thread::sleep(std::time::Duration::from_millis(1300));
    assert!(!p.workspace.join("late.txt").exists(), "what the check started was stopped with it");
}
#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn a_world_that_closes_stops_a_check_child_that_ignores_term() {
    use std::time::{Duration, Instant};
    let f = Folder::new("closing-stubborn");
    let h = f.open();
    let p = h.create_project(&json!({ "name": "Tides" })).expect("project");
    // The marker proves the descendant started and installed its TERM disposition.
    // It cannot make late.txt unless the test releases it, and will exit even on failure.
    let c = h.save_check(None, &json!({ "projectId": p.id, "name": "stubborn", "program": "sh", "args": ["-c", "(trap '' TERM; echo ready > ready.txt; i=0; while [ ! -f release.txt ] && [ \"$i\" -lt 100 ]; do i=$((i+1)); sleep 0.05; done; if [ -f release.txt ]; then echo late > late.txt; fi) & wait"] })).expect("saved");
    let run = h.run_check(c["id"].as_str().expect("id")).expect("begun");
    let deadline = Instant::now() + Duration::from_secs(4);
    while !p.workspace.join("ready.txt").exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert!(p.workspace.join("ready.txt").exists(), "the descendant reached its gate");
    assert!(!p.workspace.join("late.txt").exists(), "the gate is closed");
    drop(h);
    let h = f.open();
    let r = h.check_run(&run).expect("run");
    assert_eq!((r["status"].as_str(), r["output"].as_str()), (Some("interrupted"), Some("The app closed before this check finished, so its result is unknown.")));
    std::fs::write(p.workspace.join("release.txt"), b"release").expect("release gate");
    std::thread::sleep(Duration::from_millis(1300));
    assert!(!p.workspace.join("late.txt").exists(), "even the TERM-ignoring descendant was stopped with the world");
}
#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn a_check_whose_leader_exits_still_stops_its_descendant() {
    use std::time::{Duration, Instant};
    let f = Folder::new("closing-output-holder");
    let h = f.open();
    let p = h.create_project(&json!({ "name": "Tides" })).expect("project");
    // The check's shell exits while its descendant keeps the inherited output pipes open.
    // The shell's separate marker and the descendant's marker make both sides observable.
    let c = h.save_check(None, &json!({ "projectId": p.id, "name": "output-holder", "program": "sh", "args": ["-c", "(trap '' TERM; : > ready.txt; i=0; while [ ! -f release.txt ] && [ \"$i\" -lt 100 ]; do i=$((i+1)); sleep 0.05; done; [ ! -f release.txt ] || : > late.txt) & : > leaving.txt; exit 0"] })).expect("saved");
    let run = h.run_check(c["id"].as_str().expect("id")).expect("begun");
    let deadline = Instant::now() + Duration::from_secs(4);
    while !(p.workspace.join("ready.txt").exists() && p.workspace.join("leaving.txt").exists()) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert!(p.workspace.join("ready.txt").exists() && p.workspace.join("leaving.txt").exists(), "both shell markers reached");
    // Poll several times while the descendant blocks on the release gate; no output is complete.
    for _ in 0..5 {
        assert!(!h.poll_checks().expect("poll"));
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(h.check_run(&run).expect("still running")["status"], "running");
    drop(h);
    let h = f.open();
    let r = h.check_run(&run).expect("interrupted");
    assert_eq!((r["status"].as_str(), r["output"].as_str()), (Some("interrupted"), Some("The app closed before this check finished, so its result is unknown.")));
    std::fs::write(p.workspace.join("release.txt"), b"release").expect("release gate");
    std::thread::sleep(Duration::from_millis(1300));
    assert!(!p.workspace.join("late.txt").exists(), "an output-holding descendant cannot outlive closure");
}
/// The normal test runner never starts this fixture. An explicitly launched copy in the
/// disposable workspace starts a bounded child in a different process group, while
/// retaining both inherited output pipes. No external program beyond the standard shell.
#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn escaped_check_fixture() {
    use std::os::unix::process::CommandExt;
    if std::env::var_os("LIMINAL_CHECK_ESCAPE_FIXTURE").as_deref() != Some(std::ffi::OsStr::new("1")) { return; }
    let _child = std::process::Command::new("sh")
        .args(["-c", "echo captured; : > ready.txt; i=0; while [ ! -f release.txt ] && [ \"$i\" -lt 300 ]; do i=$((i+1)); sleep 0.05; done; [ ! -f release.txt ] || : > done.txt"])
        .process_group(0).spawn().expect("escaped fixture child");
}
#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn escaped_output_cannot_hold_cancelled_or_timed_out_checks_forever() {
    use std::time::{Duration, Instant};
    for (folder, cancel, expected) in [("escaped-cancel", true, "cancelled"), ("escaped-timeout", false, "timeout")] {
        let f = Folder::new(folder);
        let h = f.open();
        let p = h.create_project(&json!({ "name": "Tides" })).expect("project");
        std::os::unix::fs::symlink(std::env::current_exe().expect("test executable"), p.workspace.join("helper")).expect("fixture symlink");
        let c = h.save_check(None, &json!({ "projectId": p.id, "name": "escaped-output", "program": "sh", "args": ["-c", "LIMINAL_CHECK_ESCAPE_FIXTURE=1 ./helper --exact escaped_check_fixture --nocapture"], "timeoutSeconds": 5 })).expect("saved");
        let run = h.run_check(c["id"].as_str().expect("id")).expect("begun");
        let ready = Instant::now() + Duration::from_secs(4);
        while !p.workspace.join("ready.txt").exists() && Instant::now() < ready { std::thread::sleep(Duration::from_millis(10)); }
        assert!(p.workspace.join("ready.txt").exists(), "the separate group is holding output");
        assert_eq!(h.check_run(&run).expect("running")["status"], "running");
        if cancel { h.cancel_check(&run).expect("stop"); }
        let deadline = Instant::now() + Duration::from_secs(11);
        while h.check_run(&run).expect("poll status")["status"] == "running" && Instant::now() < deadline {
            h.poll_checks().expect("poll");
            std::thread::sleep(Duration::from_millis(10));
        }
        let r = h.check_run(&run).expect("result");
        assert_eq!(r["status"], expected, "escaped output must not turn a stopped check into success or leave it running");
        let out = r["output"].as_str().expect("output");
        assert!(out.contains("captured") && out.contains("output capture incomplete"), "{out}");
        assert_eq!(h.checks_running(), 0);
        assert!(!p.workspace.join("done.txt").exists(), "the escaped child has not been claimed terminated");
        std::fs::write(p.workspace.join("release.txt"), b"release").expect("release fixture");
        let done = Instant::now() + Duration::from_secs(3);
        while !p.workspace.join("done.txt").exists() && Instant::now() < done { std::thread::sleep(Duration::from_millis(10)); }
        assert!(p.workspace.join("done.txt").exists(), "the test owns and releases its escaped fixture");
        drop(h);
        assert_eq!(f.open().check_run(&run).expect("record persisted")["status"], expected);
    }
}
#[test]
fn the_state_shows_a_chosen_theme_only_while_its_plugin_is_on() {
    let f = Folder::new("theme");
    let h = f.open();
    h.events.db.exec("INSERT INTO plugins VALUES('night','1.0.0','d',1,'catalog',NULL,1,1); INSERT INTO plugin_versions VALUES('night','1.0.0','d','{\"name\":\"Night\",\"contributes\":{\"themes\":[{\"id\":\"dusk\",\"name\":\"Dusk\",\"colors\":{}}]}}','[]','catalog',1); INSERT INTO settings VALUES('theme','night/dusk')").expect("a plugin of the desktop edition");
    assert_eq!(h.state().expect("state")["plugins"], json!({ "installed": 1, "enabled": 1, "running": 0, "theme": { "key": "night/dusk", "name": "Dusk", "plugin": "Night", "colors": {} } }));
    h.events.db.exec("UPDATE plugins SET enabled=0").expect("off");
    assert_eq!(h.state().expect("state")["plugins"], json!({ "installed": 1, "enabled": 0, "running": 0, "theme": null }));
}
