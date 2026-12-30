//! The Station Board (src/core/station-board.js): five of the small station modules, fed only by what
//! this world's harness has recorded. The harness database is only read. What the record cannot answer
//! stays unknown, and a scripted demo never counts as finished work.
use crate::{activity_heatmap::Heatmap, black_box::BlackBox, focus_cave::FocusCave, mall_hours::MallHours, quest_board::QuestBoard};
use liminal_base::{js, json, Db, Fail, Map, Res, Value};
use std::collections::{HashMap, HashSet, VecDeque};

const DAY: i64 = 86_400_000;
const PAGE: usize = 2000;
const MOST_EVENTS: usize = 20_000;
type Row = Map<String, Value>;
/// What can finish a quest.
pub const KINDS: [(&str, &str); 3] = [("check", "A check passes"), ("commit", "A commit is made"), ("task", "A crew member finishes a task")];
/// What the post office sends notices about.
pub const TOPICS: [(&str, &str); 4] = [("approvals", "Someone needs your answer"), ("finished", "A task finished"), ("trouble", "Something failed"), ("security", "Security needs a look")];
/// Which recorded events belong to which place. A place with no events of its own is not covered.
pub const PLACES: [(&str, &str, Option<&[&str]>); 9] = [
    ("crew", "Crew floor", Some(&["agent", "task", "step", "crew", "hr", "office", "department"])),
    ("approvals", "Approval desk", Some(&["approval"])),
    ("lab", "Engineering Lab", Some(&["check", "git", "project"])),
    ("automation", "Automation Plant", Some(&["workflow"])),
    ("archive", "Memory Archive", Some(&["memory"])),
    ("plugins", "Plugin Store", Some(&["plugin"])),
    ("relay", "Relay Tower", Some(&["worker"])),
    ("other", "Everything else", Some(&[])),
    ("radio", "Dream Radio", None),
];
const SCRIPTED: &str = "SELECT task_id FROM events WHERE type='task.created' AND json_extract(data,'$.scripted')=1";

fn names(h: &Db) -> Res<HashMap<String, String>> { Ok(h.all("SELECT id,name FROM agents", &[])?.into_iter().map(|r| (text(&r["id"]).to_owned(), text(&r["name"]).to_owned())).collect()) }
fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn data(v: &Value) -> Res<Value> { js::parse(text(v)).ok_or_else(|| Fail(js::json_error(text(v)).unwrap_or_default())) }

/// One recorded event as the quest board reads it, or None when no quest could be about it.
fn quest_event(row: &Row, names: &HashMap<String, String>, scripted: &HashSet<String>) -> Res<Option<Value>> {
    let d = data(&row["data"])?;
    let made = |kind: &str, subject: Value, verified: bool| json!({"kind": kind, "subject": subject, "verified": verified, "at": row["at"], "ref": format!("event {}", row["id"])});
    Ok(match text(&row["type"]) {
        "check.run" if d["status"] == "passed" => Some(made("check", d["check"].clone(), true)),
        "git.commit" => Some(made("commit", d["project"].clone(), true)),
        "task.state" if d["status"] == "done" => Some(made("task", names.get(text(&row["agent_id"])).map_or("", String::as_str).into(), !scripted.contains(text(&row["task_id"])))),
        _ => None,
    })
}
/// `saved` holds `{id, title, kind, subject, after, done}`. `after` is the last event already looked at
/// for an open quest, so an old event never finishes a new quest. Answers the quests moved forward, how
/// they look, and the boss.
pub fn quests(h: &Db, saved: &[Row]) -> Res<Value> {
    let mut board = QuestBoard::default();
    let mut quests = saved.to_vec();
    let mut at = Vec::new(); // the saved quest behind each one on the board
    let mut add = |board: &mut QuestBoard, quests: &[Row], i: usize| -> Res<()> { let q = &quests[i]; board.add_quest(text(&q["title"]), text(&q["kind"]), q["subject"].as_str())?; at.push(i); Ok(()) };
    let number = |v: &Value| v.as_i64().unwrap_or(0);
    let mut open = Vec::new();
    for i in 0..quests.len() {
        if !js::truthy(&quests[i]["done"]) { open.push(i); continue; }
        add(&mut board, &quests, i)?;
        let mut event = Map::from_iter([("kind".to_owned(), quests[i]["kind"].clone()), ("verified".into(), true.into())]);
        if let Value::Object(d) = &quests[i]["done"] { event.extend(d.clone()); }
        board.record_event(&event.into())?;
    }
    open.sort_by_key(|i| number(&quests[*i]["after"]));
    let mut waiting: VecDeque<usize> = open.iter().copied().collect();
    let mut finished = Vec::new();
    if let Some(first) = open.first() {
        let names = names(h)?;
        let scripted: HashSet<String> = h.all(SCRIPTED, &[])?.iter().map(|r| text(&r["task_id"]).to_owned()).collect();
        let mut last = number(&quests[*first]["after"]);
        loop {
            let rows = h.all("SELECT id,at,type,agent_id,task_id,data FROM events WHERE id>? AND type IN ('check.run','git.commit','task.state') ORDER BY id LIMIT ?", &[last.into(), PAGE.into()])?;
            for row in &rows {
                let id = number(&row["id"]);
                while waiting.front().is_some_and(|i| number(&quests[*i]["after"]) < id) { if let Some(i) = waiting.pop_front() { add(&mut board, &quests, i)?; } }
                if let Some(event) = quest_event(row, &names, &scripted)? { finished.extend(board.record_event(&event)?["completed"].as_array().cloned().unwrap_or_default()); }
                last = id;
            }
            if rows.len() < PAGE { break; }
        }
        for i in waiting { add(&mut board, &quests, i)?; }
        for c in &finished {
            let n = text(&c["id"]).strip_prefix("quest-").and_then(|n| n.parse::<usize>().ok()).unwrap_or(1);
            let e = &c["evidence"];
            quests[at[n - 1]].insert("done".into(), json!({"subject": if js::truthy(&e["subject"]) { e["subject"].clone() } else { Value::Null }, "at": e["at"], "ref": e["ref"]}));
        }
        for i in open { if !js::truthy(&quests[i]["done"]) { let after = number(&quests[i]["after"]).max(last); quests[i].insert("after".into(), after.into()); } }
    }
    let boss = board.set_backlog(&h.value("SELECT COUNT(*) AS n FROM tasks WHERE status NOT IN ('done','failed','cancelled')", &[])?)?;
    let mut view = vec![Value::Null; quests.len()];
    for (mut v, i) in board.list().into_iter().zip(at) { v["id"] = quests[i]["id"].clone(); view[i] = v; }
    Ok(json!({"quests": quests, "view": view, "boss": boss}))
}
/// `saved` holds `{goal, startedAt, after, endedAt, upTo, goalMet}`. A witness is a crew member whose
/// model or tool step was recorded while the session ran. Scripted demo steps are not company.
pub fn focus(h: &Db, saved: &[Row]) -> Res<Value> {
    let (mut cave, names) = (FocusCave::default(), names(h)?);
    for s in saved {
        let made = cave.start(text(&s["goal"]), "You", js::safe_int(&s["startedAt"]))?;
        let id = text(&made["id"]);
        let up_to = if s["upTo"].is_null() { json!(9_007_199_254_740_991_i64) } else { s["upTo"].clone() };
        let seen = h.all(&format!("SELECT agent_id, MIN(at) AS at, COUNT(*) AS steps FROM events WHERE id>? AND id<=? AND at>=? AND agent_id IS NOT NULL
      AND type IN ('step.model','step.tool') AND (task_id IS NULL OR task_id NOT IN ({SCRIPTED})) GROUP BY agent_id ORDER BY at LIMIT 20"), &[s["after"].clone(), up_to, s["startedAt"].clone()])?;
        for r in seen { cave.check_in(id, names.get(text(&r["agent_id"])).map_or("A former crew member", String::as_str), r["at"].as_i64(), Some(&format!("{} recorded step{}", r["steps"], if r["steps"] == 1 { "" } else { "s" })))?; }
        if !s["endedAt"].is_null() { cave.end(id, &s["goalMet"], js::safe_int(&s["endedAt"]))?; }
    }
    Ok(json!({"sessions": cave.list(), "summary": cave.summary()}))
}
/// Checks have real exit codes. A crew member's tool step has none, so its outcome stays unknown to the
/// box and the harness's own word for it stands beside it. `limit` is how many of each are looked at.
pub fn black_box(h: &Db, query: &str, limit: i64) -> Res<Value> {
    let (mut store, names) = (BlackBox::new(Some(limit * 2))?, names(h)?);
    struct Ran { command: String, exit: Value, at: Value, session: String, said: Option<Value> }
    let mut rows = Vec::new();
    for r in h.all("SELECT name,command,status,exit_code,started_at AS at FROM check_runs WHERE status<>'running' ORDER BY started_at DESC LIMIT ?", &[limit.into()])? {
        rows.push(Ran { command: text(&r["command"]).into(), exit: r["exit_code"].clone(), at: r["at"].clone(), session: format!("Check {}", text(&r["name"])), said: Some(r["status"].clone()) });
    }
    for r in h.all("SELECT at,agent_id,data FROM events WHERE type='step.tool' ORDER BY id DESC LIMIT ?", &[limit.into()])? {
        let d = data(&r["data"])?;
        let command = if js::truthy(&d["summary"]) { format!("{}: {}", text(&d["tool"]), text(&d["summary"])) } else { text(&d["tool"]).into() };
        rows.push(Ran { command, exit: Value::Null, at: r["at"].clone(), session: names.get(text(&r["agent_id"])).cloned().unwrap_or_else(|| "A former crew member".into()), said: d.get("outcome").cloned() });
    }
    rows.sort_by_key(|r| r.at.as_i64());
    let mut said = Vec::new();
    let mut kept = Vec::new();
    for r in rows { kept.push(store.record(&r.command, &r.exit, Some(&r.session), r.at.as_i64())?); said.push(r.said); }
    let found = if query.is_empty() { kept } else { store.search(query)? };
    let entries: Vec<Value> = found.iter().rev().take(40).map(|e| {
        let mut e = e.clone();
        e["command"] = js::head(text(&e["command"]), 400).into();
        if let Some(Some(word)) = e["id"].as_u64().and_then(|n| said.get(n as usize - 1)) { e["said"] = word.clone(); }
        e
    }).collect();
    Ok(json!({"entries": entries, "summary": store.summary(), "found": (!query.is_empty()).then_some(found.len())}))
}
pub fn heatmap(h: &Db, now: i64) -> Res<Value> {
    let (mut map, from) = (Heatmap::default(), now - DAY);
    for (id, _, groups) in PLACES { map.register_zone(id, Some(groups.is_some()))?; }
    let rows = h.all("SELECT type,at FROM events WHERE at>=? AND at<=? ORDER BY id DESC LIMIT ?", &[from.into(), now.into(), MOST_EVENTS.into()])?;
    for r in &rows {
        let group = text(&r["type"]).split('.').next().unwrap_or("");
        map.record(PLACES.iter().find(|p| p.2.is_some_and(|g| g.contains(&group))).map_or("other", |p| p.0), r["at"].as_i64())?;
    }
    let mut zones = map.snapshot(Some(from), Some(now + 1))?["zones"].take();
    for (z, p) in zones.as_array_mut().into_iter().flatten().zip(PLACES) { z["label"] = p.1.into(); }
    Ok(json!({"hours": 24, "capped": rows.len() == MOST_EVENTS, "zones": zones}))
}
fn cadence(s: &Value) -> String { if js::truthy(&s["every"]) { format!("every {} minutes", js::stringify(&s["every"])) } else { format!("daily at {}", text(&s["daily"])) } }
/// Schedules are read from the record the runner obeys. `running` is whether this app is the one running
/// them: null when another process holds them and this one cannot tell. `workers` are the relay's.
pub fn hours(h: &Db, now: i64, running: &Value, workers: &[Value]) -> Res<Vec<Value>> {
    let (mut mall, mut extra) = (MallHours::new(None)?, HashMap::new());
    for w in h.all("SELECT id,name,schedule,enabled,next_run_at FROM workflows WHERE schedule IS NOT NULL ORDER BY name", &[])? {
        let id = format!("workflow {}", text(&w["id"]));
        let open = if js::truthy(&w["enabled"]) { running.clone() } else { false.into() };
        mall.register(&id, w["name"].as_str())?;
        mall.report(&id, Some(&open), Some(now), Some(&format!("Schedule, {}", cadence(&data(&w["schedule"])?))))?;
        if open == true { extra.insert(id, w["next_run_at"].clone()); }
    }
    for w in workers.iter().filter(|w| !js::truthy(&w["revokedAt"])) {
        let id = format!("worker {}", text(&w["id"]));
        mall.register(&id, w["name"].as_str())?;
        if js::truthy(&w["onlineSince"]) { mall.report(&id, Some(&true.into()), Some(now), Some("Relay link"))?; }
        else if js::truthy(&w["lastSeenAt"]) { mall.report(&id, Some(&false.into()), w["lastSeenAt"].as_i64(), Some("Relay link"))?; }
    }
    Ok(mall.board(now).into_iter().map(|mut p| { let next = extra.get(text(&p["id"])).cloned(); p["nextAt"] = next.unwrap_or_default(); p }).collect())
}
/// The post office's words for one event `{type, agentId, data}`: the topic and the notice. Names only: a
/// notice can be read over a shoulder, so it never carries a task's title, a tool's input or a file's name.
pub fn letter(event: &Value, name_of: impl Fn(&Value) -> Option<String>) -> Option<(&'static str, String)> {
    let who = || name_of(&event["agentId"]).unwrap_or_else(|| "A crew member".into());
    let status = text(&event["data"]["status"]);
    Some(match text(&event["type"]) {
        "approval.requested" => ("approvals", format!("{} is waiting for your answer.", who())),
        "task.state" if status == "done" => ("finished", format!("{} finished a task.", who())),
        "task.state" if status == "failed" => ("trouble", format!("A task of {} failed.", who())),
        "check.run" if ["failed", "timeout", "error"].contains(&status) => ("trouble", "A check did not pass.".into()),
        "workflow.run" if status == "failed" => ("trouble", "A workflow run failed.".into()),
        _ => return None,
    })
}
