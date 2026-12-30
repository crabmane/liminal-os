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
fn a_task_of_a_room_that_has_not_moved_is_left_alone() {
    let f = Folder::new("rooms");
    let h = f.open();
    let (a, t) = task(&h, script(json!([{ "say": "done" }])), json!({}));
    h.events.db.run("INSERT INTO workflow_tasks VALUES(?,'r','s')", &[t.as_str().into()]).expect("run");
    let before = kinds(&h).len();
    work(&h);
    assert_eq!((h.task(&t).expect("task").status.as_str(), kinds(&h).len()), ("queued", before));
    let why = "This task belongs to the Automation Bay, which has not been moved to the native edition yet. Open this world in the desktop edition to go on with it.";
    assert_eq!(h.cancel_task(&t).expect_err("left alone").0, why);
    let p = h.task(&t).expect("task").project_id;
    assert_eq!(h.create_task(&json!({ "projectId": p, "agentId": a, "title": "S", "goal": "G", "parentId": t })).expect_err("left alone").0, why);
}
#[test]
fn tools_that_have_not_moved_are_refused_before_anyone_is_asked() {
    let f = Folder::new("tools");
    let h = f.open();
    let (_, t) = task(&h, script(json!([{ "tool": { "name": "git_commit", "arguments": { "message": "m" } } }, { "tool": { "name": "run_check", "arguments": { "name": "test" } } }, { "say": "ok" }])), json!({}));
    work(&h);
    assert_eq!(h.task(&t).expect("task").status, "done");
    assert!(h.approvals("pending").expect("approvals").is_empty() && !kinds(&h).contains(&"approval.requested".into()));
    let said = h.events.db.all("SELECT output FROM tool_calls ORDER BY seq", &[]).expect("calls");
    assert_eq!(said[0]["output"], "git_commit has not been moved to the native edition yet, so it was not run.");
}
#[test]
fn a_network_model_is_refused_plainly_and_nothing_stands_in_for_it() {
    let f = Folder::new("network");
    let h = f.open();
    let (_, t) = task(&h, json!({ "kind": "openai-compatible", "model": "m", "endpoint": "http://127.0.0.1:9/v1", "keyEnv": "LIMINAL_TEST_KEY" }), json!({}));
    work(&h);
    let t = h.task(&t).expect("task");
    assert_eq!((t.status.as_str(), t.usage.steps), ("failed", 0));
    assert!(t.error.expect("a reason").contains("has not been moved to the native edition yet, so nothing was sent to it"));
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
fn a_dismissal_that_would_touch_a_workflow_is_refused_whole() {
    let f = Folder::new("dismissal");
    let h = f.open();
    let (a, _) = task(&h, script(json!([{ "say": "ok" }])), json!({}));
    let sub = h.hire(&json!({ "leadId": a, "name": "Sub", "profession": "Engineer" }), |p| Ok(p.clone())).expect("hired").id;
    h.events.db.exec(&format!("INSERT INTO workflows SELECT 'w','Nightly',id,'{{\"name\":\"Nightly\",\"steps\":[{{\"id\":\"s\",\"kind\":\"agent\",\"agentId\":\"{sub}\"}}]}}',1,NULL,NULL,1,NULL,1,1 FROM projects")).expect("workflow");
    let review = h.dismissal(&sub.as_str().into()).expect("review");
    assert_eq!(review["workflows"][0]["name"], "Nightly");
    let before = kinds(&h).len();
    assert_eq!(h.dismiss(&review).expect_err("refused").0, "Sub still has steps in a workflow. The Automation Bay has not been moved to the native edition yet. Open this world in the desktop edition to dismiss them.");
    assert!(h.agent(&sub).expect("agent").fired_at.is_none() && kinds(&h).len() == before);
}
#[test]
fn what_waits_in_a_room_that_has_not_moved_is_counted_and_said() {
    let f = Folder::new("waits");
    let h = f.open();
    assert_eq!(h.approval_queue().expect("queue"), json!({ "items": [], "calls": 0, "steps": 0, "requests": 0 }));
    h.events.db.exec("INSERT INTO mcp_requests VALUES('r','g','propose_task','{}','d','s','pending',NULL,NULL,1,NULL)").expect("request");
    let q = h.approval_queue().expect("queue");
    assert_eq!((&q["requests"], q["elsewhere"].is_string()), (&json!(1), true));
}
#[test]
fn a_reply_cut_off_at_the_budget_runs_nothing() {
    let f = Folder::new("cut");
    let h = f.open();
    let (_, t) = task(&h, json!({ "kind": "ollama", "model": "m" }), json!({ "maxTokens": 3000 }));
    let caps = RefCell::new(Vec::new());
    let r = Runner::with(&h, |q| {
        caps.borrow_mut().push(q.max_output_tokens.expect("a cap near the end of the budget"));
        assert!(q.tools.iter().all(|t| t["function"]["name"] != "git_commit" && t["function"]["name"] != "run_check"));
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
fn a_workflow_that_cannot_start_here_is_said_to_be_skipped() {
    let f = Folder::new("workflow");
    let h = f.open();
    let (_, t) = task(&h, script(json!([{ "say": "done" }])), json!({}));
    let p = h.task(&t).expect("task").project_id;
    h.events.db.run("INSERT INTO workflows VALUES('w','Nightly',?,'{}',1,NULL,'{\"on\":\"task.done\"}',1,NULL,1,1)", &[p.into()]).expect("workflow");
    work(&h);
    let said = h.events.list(0, 1000, None).expect("events").into_iter().find(|e| e.kind == "workflow.skipped").expect("said");
    assert_eq!(said.data["workflow"], "Nightly");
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
fn a_model_that_must_be_asked_over_the_network_is_not_said_to_be_checked() {
    let f = Folder::new("check");
    let h = f.open();
    let agent = |name: &str, provider: Value| h.create_agent(&json!({ "name": name, "provider": provider })).expect("agent").id;
    let (code, near) = (agent("Ada", json!({ "kind": "claude-code", "model": "sonnet" })), agent("Bea", json!({ "kind": "ollama", "model": "m" })));
    let remote = agent("Cy", json!({ "kind": "openai-compatible", "model": "m", "endpoint": "https://api.example.com/v1", "keyEnv": "LIMINAL_TEST_KEY_NEVER_SET", "remote": true }));
    let said = |id: &str| h.check_models(id).expect("checked")["primary"]["health"].clone();
    assert_eq!((said(&code)["ok"].clone(), said(&code)["message"].as_str()), (Value::Null, Some("Not asked here. It is tried when a task uses it.")));
    assert_eq!((said(&remote)["ok"].clone(), said(&remote)["message"].as_str()), (false.into(), Some("The environment variable LIMINAL_TEST_KEY_NEVER_SET is not set, so nothing was sent.")));
    let before = kinds(&h).len();
    assert!(h.check_models(&near).expect_err("not asked").0.contains("has not been moved to the native edition yet"));
    assert_eq!(kinds(&h).len(), before, "nothing was recorded for it");
}
#[test]
fn the_register_claims_nothing_this_edition_cannot_do() {
    let f = Folder::new("register");
    let h = f.open();
    h.create_agent(&json!({ "name": "Ada", "provider": { "kind": "ollama", "model": "m" } })).expect("agent");
    let list = h.integrations_with(&|_| true);
    let of = |id: &str| list.iter().find(|r| r["id"] == id).expect("listed");
    for id in ["git", "schedules", "watched", "hooks", "workers", "clients"] { assert_eq!((of(id)["state"].as_str(), of(id)["blocker"].as_str(), of(id)["where"].is_null()), (Some("off"), Some("A build of this app that has this part."), true), "{id}"); }
    assert_eq!((of("models-local")["state"].as_str(), of("models-local")["blocker"].as_str()), (Some("off"), Some("A build of this app that can ask a model. This one cannot yet: open this world in the desktop edition.")));
    assert!(list.iter().all(|r| r["state"] != "works"), "there is no project, so no check passed");
}
