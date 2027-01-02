//! Replays what the real classes answered in the real engine, recorded by godot-cases/record_*.gd.
//! Every group is required; a missing recording fails compilation rather than silently passing.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, json, Fail, Res, Value};
use liminal_worlds::multiverse::{self, Multiverse};
use liminal_worlds::workbench::Workbench;
use liminal_worlds::{abyssal, crossroads as book, dead_signal as signal};
use liminal_worlds::{concourse::Concourse, crew_card, scoped_text::{self as files_in, Sought}, session_capture};
use liminal_worlds::{afterhours as floor, board_clearing as clearing, hand_down, rail_desk as desk, team_report, typed_expenses as costs, usage_ledger as usage};
use liminal_worlds::{agent_policy as policy, crew_memory as memory, demo_check as demo, poolnet, somnia, somnia_life as life};
use liminal_worlds::{atlas::Atlas, classes, community_layout as layout, custom_crew as crew, exact_text as exact, gd, profile::{Kept, Profile}, world_bundle as bundle, world_packages as packages, world_registry::Registry};
use liminal_worlds::{approved_handoff as handoff, guide_check as guides, guide_flow as flows, guide_night as nights, reply_wait, server_room};
use liminal_worlds::{casebook, colony, crew_life, research, wing_buildings as plots, wings};
use liminal_worlds::{core_snapshot, freight::Flight, traveler::{self, Kept as Card}};
use std::path::PathBuf;

fn replay(group: &str) { replay_with::<Godot>(group); }
fn replay_with<S: Subject>(group: &str) {
    let text = match group {
        "engine" => include_str!("../../../cases/godot-engine.json"),
        "profile" => include_str!("../../../cases/godot-profile.json"),
        "crew" => include_str!("../../../cases/godot-crew.json"),
        "transit" => include_str!("../../../cases/godot-transit.json"),
        "packages" => include_str!("../../../cases/godot-packages.json"),
        "chosen" => include_str!("../../../cases/godot-chosen.json"),
        "office" => include_str!("../../../cases/godot-office.json"),
        "notebooks" => include_str!("../../../cases/godot-notebooks.json"),
        "preview" => include_str!("../../../cases/godot-preview.json"),
        "shift" => include_str!("../../../cases/godot-shift.json"),
        "town" => include_str!("../../../cases/godot-town.json"),
        "outpost" => include_str!("../../../cases/godot-outpost.json"),
        _ => panic!("Unknown Godot recording: {group}"),
    };
    assert!(run::<S>(text) > 0, "no cases in {group}");
}
#[test] fn engine_as_recorded() { replay("engine"); }
#[test] fn profile_as_recorded() { replay("profile"); }
#[test] fn crew_as_recorded() { replay("crew"); }
#[test] fn transit_as_recorded() { replay("transit"); }
#[test] fn packages_as_recorded() { replay("packages"); }
#[test] fn chosen_as_recorded() { replay_with::<Records>("chosen"); }
#[test] fn office_as_recorded() { replay_with::<Records>("office"); }
#[test] fn notebooks_as_recorded() { replay_with::<Records>("notebooks"); }
#[test] fn preview_as_recorded() { replay_with::<Preview>("preview"); }
#[test] fn shift_as_recorded() { replay_with::<Records>("shift"); }
#[test] fn town_as_recorded() { replay_with::<Records>("town"); }
#[test] fn outpost_as_recorded() { replay_with::<Records>("outpost"); }

struct Godot { p: Profile, file: Option<String>, rail: Option<Multiverse>, pending: Vec<(&'static str, Value)> }
fn told(kept: Kept) -> Value { json!(kept.err().map_or("OK".into(), |e| e.to_string())) }
fn done(r: Res<()>) -> Res<Value> { r.map(|()| json!({"ok": true})) }
fn id(r: Res<String>) -> Res<Value> { r.map(|id| json!({"ok": true, "id": id})) }
fn at(q: layout::At) -> String { format!("({}, {})", q.0, q.1) }
fn grid(v: &Value) -> Vec<Vec<char>> { v.as_array().unwrap().iter().map(|r| r.as_str().unwrap().chars().collect()).collect() }

impl Godot {
    fn rail(&mut self) -> (&mut Multiverse, &mut Profile) { (self.rail.get_or_insert_with(|| Multiverse::new(&self.p)), &mut self.p) }
    fn opened(&mut self) -> Value { self.rail = None; json!(self.p.load_error) }
}
/// The values that a recorded file cannot tell apart, built here as record_engine.gd builds them.
fn fixed(name: &str) -> Value {
    match name {
        "numbers" => json!(gd::stringify(&json!({"whole": 1, "decimal": 1.0, "zero": 0.0, "minus": -1.5, "big": 9007199254740993_i64, "small": 0.000001234, "third": 1.0 / 3.0, "time": 1797979600.2147612, "far": 1e21, "edge": 123456789012345.67, "tenth": 0.1, "near": 0.30000000000000004}), "")),
        "escapes" => json!(gd::stringify(&json!("\u{8}\u{c}\n\r\t\u{b}\"\\/\u{1}\u{1f}\u{7f}é🙂"), "")),
        "exact" => json!(exact::json(&json!({"a": "\u{b}\u{1}\\v\\\u{b}", "b": [1, {"c": []}], "d": {}}), "")),
        "tabs" => json!(exact::json(&json!({"a": "\u{b}\u{1}", "b": [1, {"c": []}], "d": {}}), "\t")),
        "spaces" => json!(exact::json(&json!({"b": [1.0, [2]], "a": null}), "  ")),
        "order" => json!(gd::stringify(&json!({"b": 1, "a": 2, "B": 3, "é": 4, "a-b": 5, "a1": 6, "10": 7, "9": 8, "🙂": 9, "～": 10, "": 11, "ab": 12}), "")),
        "errors" => { use gd::Wrong::*; json!([Unauthorized, OutOfMemory, InvalidData, InvalidParameter].map(|e| e.to_string())) }
        "equal" => json!([json!({"a": 1}) == json!({"a": 1.0}), json!([1]) == json!([1.0]), json!({"a": 1, "b": 2}) == json!({"b": 2, "a": 1}), exact::is_number(Some(&json!(1.0)), 1)]),
        other => panic!("unknown value {other}"),
    }
}
impl Subject for Godot {
    fn open(_: &Stage) -> Res<Self> { Ok(Self { p: Profile::new(), file: None, rail: None, pending: vec![] }) }
    fn call(&mut self, op: &str, args: &[Value]) -> Res<Value> {
        let s = |i: usize| args[i].as_str().unwrap_or_else(|| panic!("{op}: text argument {i}"));
        let f = |i: usize| args[i].as_f64().expect("number");
        let n = |i: usize| f(i) as i64;
        let ticks = |i: usize| Some(n(i)).filter(|t| *t >= 0);
        let parsed = |i: usize| gd::parse(s(i)).expect("JSON");
        let p = &mut self.p;
        Ok(match op {
            // The engine.
            "fixed" => fixed(s(0)),
            "parse" => json!(gd::parse(s(0)).map_or("refused".into(), |v| gd::stringify(&v, ""))),
            "strip" => json!(gd::strip(s(0))),
            "sha256" => json!(gd::sha256(s(0))),
            "length" => json!(gd::len(s(0))),
            "sort" => { let mut rows = args[0].as_array().unwrap().clone(); gd::sort(&mut rows, |a, b| a[0].as_f64() < b[0].as_f64()); json!(rows) }
            "class" => {
                let (_, class) = classes::ALL.iter().find(|(name, _)| *name == s(0)).expect("a class");
                json!(class.iter().map(|(a, b)| format!("{:x}-{b:x}", a.max(&1))).collect::<Vec<_>>().join(","))
            }
            // The profile.
            "load" => { self.file = Some(s(0).into()); self.p = Profile::of(s(0)); self.opened() }
            "reopen" => { self.p = self.p.saved().or(self.file.as_deref()).map_or_else(Profile::new, Profile::of); self.opened() }
            "read_only" => { p.read_only = args[0] == true; Value::Null }
            "saved" => json!(p.saved().or(self.file.as_deref())),
            "set" => told(p.set_value(s(0), s(1), parsed(2))),
            "sets" => told(p.set_values(gd::map(&parsed(0)).iter().map(|(k, v)| (k.as_str(), v.clone())).collect())),
            "recovery" => json!(p.recovery_copy()?),
            "shown" => json!(exact::shown(s(0))),
            "warning" => json!(exact::warning(s(0))),
            // The roster.
            "create" => id(crew::create(p, s(0)))?,
            "hire" => id(crew::hire(p, s(0), s(1)))?,
            "adopt" => { crew::adopt(p, s(0), s(1))?; json!({"ok": true, "id": s(0)}) }
            "rename" => done(crew::rename(p, s(0), s(1)))?,
            "members" => json!(crew::members(p)),
            "staff" => json!(crew::staff(p)),
            "bosses" => json!(crew::bosses(p)),
            "below" => json!(crew::below(p, s(0))),
            "change_lead" => done(crew::change_lead(p, s(0), s(1), s(2)))?,
            "employment" => {
                // The next step saves them, as that edition's core does.
                let sections = crew::employment_change(p, s(0), s(1)).unwrap_or_default();
                self.pending = sections.clone();
                Value::Object(sections.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
            }
            "applied" => told(p.set_values(std::mem::take(&mut self.pending))),
            "unreadable" => json!([crew::unreadable(p), crew::teams_unreadable(p)]),
            // Stations, worlds and journeys.
            "ride" => json!(Atlas::new().ride(s(0), s(1))),
            "phase" => json!(liminal_worlds::atlas::phase(n(0))),
            "worlds" => json!(Registry::new().worlds()),
            "connections" => json!(Registry::new().connections(s(0))),
            "route" => json!(Registry::new().route(s(0), s(1))),
            "manifest" => json!(Registry::new().load_manifest(&parsed(0))),
            "riders" => json!(multiverse::rider_ids(p)),
            "ledger" => { let (r, _) = self.rail(); json!({"schema": 1, "visitors": r.visitors, "log": r.log, "sites": r.sites}) }
            "unknown_format" => json!(self.rail().0.unreadable),
            "board" => { let (r, p) = self.rail(); done(r.board(p, s(0), s(1), f(2), ticks(3)))? }
            "remaining" => { let (r, p) = self.rail(); json!(r.remaining(p, s(0), f(1), ticks(2))) }
            "cancel" => { let (r, p) = self.rail(); done(r.cancel(p, s(0), f(1), f(2), ticks(3)))? }
            "reconcile" => { let (r, p) = self.rail(); json!({"arrived": r.reconcile(p, f(0), ticks(1))?}) }
            "site" => { let (r, p) = self.rail(); done(r.record_site(p, s(0), s(1)))? }
            // Packages, rooms and bundles.
            "package.preview" => packages::preview(p, s(0))?.told(),
            "package.apply" => done(packages::apply(p, s(0), s(1)))?,
            "package.remove" => done(packages::remove(p, s(0)))?,
            "installed" => json!(packages::installed(p)),
            "problem" => json!(packages::problem(p)),
            "room.preview" => { let (room, proof) = layout::preview(p, s(0), s(1))?; let mut told = room.told(); told["proof"] = json!(proof); told }
            "room.save" => done(layout::save(p, s(0), s(1), s(2)))?,
            "room.load" => layout::load_room(p, s(0)).map_or(json!({}), |r| r.told()),
            "room.saved" => json!(layout::saved(p, s(0))),
            "furniture" => json!(layout::furniture(&grid(&args[0]))),
            "path" => json!(layout::path(&grid(&args[0]), (n(1), n(2)), (n(3), n(4))).into_iter().map(at).collect::<Vec<_>>()),
            "door" | "read" | "words" | "arrival" => {
                let room = layout::load_room(p, s(0)).ok_or(Fail::new("no room"))?;
                match op {
                    "door" => json!(layout::door(&room, (n(1), n(2))).map_or(String::new(), String::from)),
                    "read" => json!(layout::read(&room, (n(1), n(2)))),
                    "words" => json!(layout::words(&room, |_| s(1).into())),
                    _ => json!(at(layout::arrival(&room, s(1)))),
                }
            }
            "bundle.preview" => bundle::preview(p, s(0))?.told(),
            "bundle.apply" => done(bundle::apply(p, s(0), s(1)))?,
            "bundle.export" => json!(bundle::export_room(p, s(0)).unwrap_or_default()),
            "bundle.reviewed" => json!(bundle::reviewed_export(p, s(0), s(1)).unwrap_or_default()),
            other => fail!("unknown step {other}"),
        })
    }
}

/// The records a profile keeps, with the task board as it was opened. The recorders write a time of day
/// and what is drawn at random as fixed words, and fields in the order of their names; so does this.
struct Records { p: Profile, file: Option<String>, board: Workbench, stamp: i64, rail: Multiverse }
const NOW: &str = "2026-12-30T12:00:00";
fn sorted(v: Value) -> Value {
    match v {
        Value::Object(m) => { let mut rows: Vec<_> = m.into_iter().collect(); rows.sort_by(|a, b| a.0.cmp(&b.0)); Value::Object(rows.into_iter().map(|(k, v)| (k, sorted(v))).collect()) }
        Value::Array(l) => Value::Array(l.into_iter().map(sorted).collect()),
        v => v,
    }
}
/// A generation of approvals is drawn at random.
fn masked(text: &str) -> String {
    let key = "\"worker_epoch\":\"";
    let mut out = String::new();
    for (i, part) in text.split(key).enumerate() { if i == 0 { out.push_str(part); } else { out.push_str(key); out.push_str(&"e".repeat(32)); out.push_str(&part[32..]); } }
    out
}
fn chars(s: &str) -> Vec<char> { s.chars().collect() }
fn place(at: Option<usize>) -> Value { json!(at.map_or(-1, |i| i as i64)) }
fn cell((x, y): (i64, i64)) -> String { format!("({x}, {y})") }
/// A folder of its own under the system's temp with the files a step names, gone after the step.
struct Filled(PathBuf, String);
impl Filled {
    fn of(files: &Value) -> Self {
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let root = std::env::temp_dir().join(format!("liminal-worlds-recorded-{}-{}", std::process::id(), NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
        for (name, told) in files.as_object().unwrap() {
            let at = root.join(name);
            // A text is given whole, or as pairs of a piece and how many times it stands.
            let text = told.as_str().map_or_else(|| told.as_array().unwrap().iter().map(|p| p[0].as_str().unwrap().repeat(p[1].as_f64().unwrap() as usize)).collect(), String::from);
            std::fs::create_dir_all(at.parent().unwrap()).unwrap();
            std::fs::write(at, text).unwrap();
        }
        let told = root.to_str().unwrap().replace('\\', "/");
        Self(root, told)
    }
    fn path(&self) -> &str { &self.1 }
    fn file(&self, name: &str) -> String { format!("{}/{name}", self.1) }
}
impl Drop for Filled { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
/// What a page returns when all is well: its own parts, and that it is well.
fn well(mut v: Value) -> Value { v["ok"] = json!(true); v }
fn parts(l: Vec<(&'static str, Value)>) -> Value { Value::Object(l.into_iter().map(|(k, v)| (k.to_string(), v)).collect()) }
fn count(r: Res<i64>) -> Res<Value> { r.map(|id| json!({"ok": true, "id": id})) }
impl Records {
    fn opened(&mut self) -> Value { self.board = Workbench::open(&mut self.p, true, NOW); self.rail = Multiverse::new(&self.p); json!(self.p.load_error) }
}
impl Subject for Records {
    fn open(_: &Stage) -> Res<Self> { let mut p = Profile::new(); let board = Workbench::open(&mut p, true, NOW); let rail = Multiverse::new(&p); Ok(Self { p, file: None, board, stamp: 1000, rail }) }
    fn call(&mut self, op: &str, args: &[Value]) -> Res<Value> { self.told(op, args).map(sorted) }
}
impl Records {
    fn told(&mut self, op: &str, args: &[Value]) -> Res<Value> {
        let s = |i: usize| args[i].as_str().unwrap_or_else(|| panic!("{op}: text argument {i}"));
        let n = |i: usize| args[i].as_f64().expect("number") as i64;
        let yes = |i: usize| args[i] == true;
        // The recorder wrote these with the engine's own words, where a whole number and a decimal differ (7 and 7.0): each stays what it was.
        let parsed = |i: usize| s(i).parse::<Value>().unwrap_or_else(|e| panic!("{op}: {e}: {}", s(i)));
        let time = Some(self.stamp);
        let numbers = |i: usize| args[i].as_array().unwrap().iter().map(|v| v.as_f64().unwrap() as i64).collect::<Vec<_>>();
        let named = |l: Vec<(i64, String)>, key: &str| json!(l.into_iter().map(|(id, n)| json!({"id": id, key: n})).collect::<Vec<_>>());
        let found = |l: Vec<(usize, String)>| json!(l.into_iter().map(|(line, excerpt)| json!({"line": line, "excerpt": excerpt})).collect::<Vec<_>>());
        let files = |i: usize| args[i].as_array().unwrap().iter().map(|f| (gd::text(f, "label"), gd::text(f, "body"))).collect::<Vec<_>>();
        let unproved = |mut v: Value| { v.as_object_mut().unwrap().shift_remove("proof"); v };
        let proof = |r: Res<Value>| r.ok().and_then(|v| v["proof"].as_str().map(String::from)).unwrap_or_default();
        let (p, b, t) = (&mut self.p, &mut self.board, &mut self.rail);
        Ok(match op {
            "load" => { self.file = Some(s(0).into()); self.p = Profile::of(s(0)); self.opened() }
            "reopen" => { self.p = self.p.saved().or(self.file.as_deref()).map_or_else(Profile::new, Profile::of); self.opened() }
            "read_only" => { p.read_only = yes(0); Value::Null }
            "saved" => json!(p.saved().or(self.file.as_deref()).map(masked)),
            // What is set went through the engine's reader first, which gives nothing for a \v of its own writing.
            "set" => told(p.set_value(s(0), s(1), gd::parse(s(2)).unwrap_or_default())),
            "section" => json!(p.section(s(0))),
            "clock" => { self.stamp = n(0); Value::Null }
            "adopt" => { crew::adopt(p, s(0), s(1))?; json!({"ok": true, "id": s(0)}) }
            "among" => { let v = match s(1) { "1" => json!(1), "1.0" => json!(1.0), _ => args[0].clone() }; json!([gd::among(Some(&v), &[1, 2]), gd::same(Some(&v), None)]) }
            "demo" => json!([demo::approval(), demo::run(&demo::approval(), NOW), demo::run("other", NOW)]),
            // Focus sessions.
            "pool.current" => poolnet::current(p, time).map_or(json!({}), |(o, e)| json!({"started_at": o.started, "duration_seconds": o.seconds, "elapsed_seconds": e, "remaining_seconds": o.seconds - e, "due": e == o.seconds, "clock_available": self.stamp >= 0})),
            "pool.history" => json!(poolnet::history(p).iter().map(poolnet::told).collect::<Vec<_>>()),
            "pool.unreadable" => json!(poolnet::unreadable(p)),
            "pool.start" => done(poolnet::start(p, n(0), time))?,
            "pool.stop" => done(poolnet::stop(p, time))?,
            "pool.complete" => done(poolnet::complete(p, time))?,
            "pool.desk" => { let d = poolnet::desk(p)?; json!({"draft": d.draft, "minutes": d.minutes, "show_history": d.show_history, "revision": d.revision}) }
            "pool.save_desk" => done(poolnet::save_desk(p, s(0), n(1), yes(2), s(3)))?,
            "pool.volume" => done(poolnet::save_volume(p, n(0)))?,
            "pool.level" => json!([poolnet::volume(p), poolnet::volume_unreadable(p)]),
            // The task board.
            "board" => json!([b.board, b.unreadable]),
            "board.add" => count(b.add(p, s(0), s(1), s(2), s(3), n(4), &parsed(5), NOW))?,
            "board.preview" => b.preview(p, n(0))?.told(),
            "board.run" => count(b.run(p, n(0), s(1), NOW))?,
            "board.start" => count(b.start_model(p, n(0), s(1), NOW))?,
            "board.finish" => count(b.finish_model(p, n(0), parsed(1), NOW))?,
            "board.cancel" => count(b.cancel(p, n(0), NOW))?,
            "board.pause" => done(b.pause(p, yes(0), NOW))?,
            "board.without" => b.without_queued_work(s(0), NOW),
            "policy.rules" => json!(policy::rules(p, s(0))),
            "policy.check" => done(policy::check(p, s(0), s(1), yes(2)))?,
            "policy.set" => done(policy::set_permission(p, s(0), s(1), yes(2), NOW))?,
            "policy.audit" => json!(policy::audit(p)),
            "policy.without" => policy::without(p, s(0), NOW),
            "ticket" => told(p.set_value("worker_handoff", "", json!({"version": n(0), "id": n(1), "provider": s(2)}))),
            "memory.preview" => { let (body, proof) = memory::preview(p, s(0), s(1), s(2))?; json!({"title": s(1), "kind": s(2), "body": body, "proof": proof}) }
            "memory.remember" => done(memory::remember(p, s(0), s(1), s(2), s(3), NOW))?,
            "memory.forget" => done(memory::forget(p, s(0), s(1), s(2), s(3)))?,
            "memory.entries" => json!(memory::entries(p, s(0))),
            // The outpost.
            "camp.layout" => somnia::layout(p).map_or(json!({}), |o| o.told()),
            "camp.layout_of" => somnia::layout_of(s(0)).map_or(json!({}), |o| o.told()),
            "camp.assignments" => json!(somnia::assignments(p)),
            "camp.preview" => { let (o, clears) = somnia::preview(p, s(0))?; json!({"ok": true, "layout": o.told(), "clears_assignments": clears}) }
            "camp.regenerate" => json!({"ok": true, "layout": somnia::regenerate(p, s(0), yes(1))?.told()}),
            "camp.assign" => done(somnia::assign(p, s(0), s(1)))?,
            "camp.unassign" => done(somnia::unassign(p, s(0)))?,
            "camp.collaborations" => json!(somnia::collaborations(p, b)),
            "camp.sources" => json!(somnia::followup_sources(p, b, s(0)).into_iter().map(|(id, crew)| json!({"id": id, "crew": crew})).collect::<Vec<_>>()),
            "camp.preview_followup" => somnia::preview_followup(p, b, n(0), s(1), s(2))?,
            "camp.queue" => count(somnia::queue_followup(p, b, n(0), s(1), s(2), s(3), NOW))?,
            "life.view" => life::view(p)?,
            "life.pass" => done(life::pass_day(p, s(0)))?,
            "life.start" => done(life::start_here(p))?,
            // Departments, their expenses and counted requests.
            "costs.add" => done(costs::add(p, s(0), s(1), s(2), s(3), s(4), s(5), "2026-12-30"))?,
            "costs.remove" => { let mut row = parsed(0); row["id"] = json!(gd::int(&row["id"])); done(costs::remove(p, &row))? }
            "costs.rows" => json!(costs::rows(p)),
            "costs.totals" => costs::totals(p).unwrap_or(json!({})),
            "costs.unreadable" => json!(costs::unreadable(p)),
            "usage.reserve" => done(usage::reserve(p, s(0), s(1)))?,
            "usage.report" => done(usage::report(p, s(0), s(1), &parsed(2)))?,
            "usage.set_limit" => done(usage::set_limit(p, s(0), n(1)))?,
            "usage.snapshot" => usage::snapshot(p, s(0)),
            "usage.retained" => usage::retained_report(p),
            "usage.states" => json!([usage::unreadable(p), usage::whole(p)]),
            "floor.assign" => done(floor::assign(p, s(0), s(1)))?,
            "floor.link" => done(floor::link_task(p, b, s(0), n(1)))?,
            "floor.unlink" => done(floor::unlink_task(p, b, s(0), n(1)))?,
            "floor.save_brief" => done(floor::save_brief(p, s(0), s(1)))?,
            "floor.brief" => json!(floor::brief(p, s(0))),
            "floor.preview_handoff" => { let r = floor::preview_handoff(p, b, s(0), s(1), n(2))?; json!({"title": r.title, "revision": r.revision, "proof": r.proof}) }
            "floor.handoff" => done(floor::create_handoff(p, b, s(0), s(1), n(2), s(3)))?,
            "floor.receive" => done(floor::receive_handoff(p, b, s(0), n(1), s(2), NOW))?,
            "floor.preview_followup" => { let (title, proof) = floor::preview_followup(p, b, s(0), n(1), s(2))?; json!({"title": title, "proof": proof}) }
            "floor.queue" => count(floor::queue_followup(p, b, s(0), n(1), s(2), s(3), NOW))?,
            "floor.withdraw" => done(floor::withdraw_handoff(p, s(0), n(1)))?,
            "floor.unreadable" => json!(floor::unreadable(p)),
            "floor.tasks" => json!(floor::tasks(p, b, s(0))),
            "floor.handoffs" => json!(floor::handoffs(p, b, s(0))),
            "floor.metrics" => json!(floor::metrics(p, b, s(0))),
            "floor.usage" => floor::linked_usage(p, b, s(0)).unwrap_or(json!({})),
            "floor.crew" => json!([floor::crew_ids(p, false), floor::crew_ids(p, true)]),
            "floor.ties" => { let t = floor::ties(p, b, n(0)); json!({"linked": t.linked, "handoff": t.handoff, "open": t.open}) }
            "floor.report" => floor::operations_report(p, b)?,
            "floor.review_clearing" => unproved(floor::review_clearing(p, b)?),
            "floor.clear" => { let given = proof(floor::review_clearing(p, b)); json!(floor::clear_handoffs(p, b, &numbers(0), &given)?) }
            "clearing.review" => unproved(clearing::review(p, b)?),
            "clearing.confirm" => { let given = proof(clearing::review(p, b)); json!(clearing::confirm(p, b, &numbers(0), &given, NOW)?) }
            "down.has_team" => json!(hand_down::has_team(p, s(0))),
            "down.review" => hand_down::review(p, b, n(0))?,
            "down.confirm" => count(hand_down::confirm(p, b, n(0), s(1), s(2), NOW))?,
            "teams.report" => team_report::report(p, b)?,
            // The desks on the train.
            "desk" => desk::desk(p, s(0)).map_or(json!({}), |d| json!({"mode": d.mode, "notes": d.notes, "task": d.task, "revision": d.revision})),
            "desk.save" => done(desk::save(p, t, b, s(0), s(1), s(2), n(3), s(4)))?,
            "desk.states" => json!([desk::unreadable(p, s(0)), desk::accessible(p, t, s(0)), desk::destination(p, t, s(0))]),
            "desk.preview_plan" => { let r = desk::preview_plan(p, t, s(0), s(1))?; json!({"ok": true, "destination": s(1), "route": r.route, "riding": r.riding, "proof": r.proof}) }
            "desk.save_plan" => done(desk::save_plan(p, t, s(0), s(1), s(2)))?,
            "desk.task" => desk::task_for(p, b, s(0), n(1)).unwrap_or(json!({})),
            "rail.board" => done(t.board(p, s(0), s(1), args[2].as_f64().unwrap(), None))?,
            // The writing notebook.
            "book.universe" => count(book::create_universe(p, s(0)))?,
            "book.character" => count(book::create_character(p, n(0), s(1)))?,
            "book.draft" => { let (id, revision) = book::save_draft(p, n(0), s(1), s(2), &numbers(3), n(4))?; json!({"ok": true, "id": id, "revision": revision}) }
            "book.preview_canon" => book::preview_canon(p, n(0), n(1))?,
            "book.approve" => json!({"ok": true, "id": n(1), "revision": book::approve_canon(p, n(0), n(1), s(2))?}),
            "book.preview_branch" => { let (world, fingerprint) = book::preview_branch(p, n(0), s(1))?; json!({"ok": true, "world": world, "fingerprint": fingerprint}) }
            "book.branch" => count(book::create_branch(p, n(0), s(1), s(2)))?,
            "book.compare" => book::compare_branch(p, n(0))?,
            "book.preview_return" => book::preview_return(p, n(0), n(1))?,
            "book.return" => json!({"ok": true, "revision": book::return_entry(p, n(0), n(1), s(2))?}),
            "book.universes" => named(book::universes(p), "title"),
            "book.unreadable" => json!(book::unreadable(p)),
            "book.characters" => named(book::characters(p, n(0)), "name"),
            "book.origin" => json!(book::has_origin(p, n(0))),
            "book.entries" => json!(book::entries(p, n(0), n(1))),
            "book.knowledge" => json!(book::knowledge_history(p, n(0), n(1))),
            "book.export" => book::export_canon(p, n(0), n(1)).unwrap_or(json!({})),
            "book.history" => json!(book::history(p, n(0), n(1))),
            // Citations and counted patterns.
            "archive.preview" => { let c = abyssal::preview(p, s(0), s(1), s(2), n(3))?; json!({"ok": true, "note": s(0), "claim": c.claim, "assessment": s(2), "line": n(3), "excerpt": c.excerpt, "fingerprint": c.fingerprint}) }
            "archive.cite" => count(abyssal::save_citation(p, s(0), s(1), s(2), s(3), n(4), NOW))?,
            "archive.citations" => json!(abyssal::citations(p)),
            "archive.report" => abyssal::report(p),
            "archive.unreadable" => json!(abyssal::unreadable(p)),
            "archive.preview_import" => { let (note, fingerprint) = abyssal::preview_import(p, s(0), s(1))?; json!({"ok": true, "note": note, "body": s(1), "fingerprint": fingerprint}) }
            "archive.import" => done(abyssal::save_import(p, s(0), s(1), s(2)))?,
            "archive.find" => { let (rows, more) = abyssal::find_evidence(p, s(0), s(1))?; json!({"ok": true, "matches": found(rows), "more": more}) }
            "archive.find_in_parts" => { let parts: Vec<(&str, i64)> = args[0].as_array().unwrap().iter().map(|f| (gd::text(f, "text"), gd::int(&f["first_line"]))).collect(); abyssal::find_in_parts(&parts, s(1))? }
            "archive.remove" => done(abyssal::remove_citation(p, n(0)))?,
            "signal.latest" => signal::latest(p).unwrap_or(json!({})),
            "signal.unreadable" => json!(signal::unreadable(p)),
            "signal.preview" => json!({"ok": true, "note": s(0), "fingerprint": signal::preview(p, s(0))?, "scope": signal::SCOPE}),
            "signal.run" => json!({"ok": true, "report": signal::run(p, s(0), s(1), NOW)?}),
            "signal.preview_source" => { let (digest, fingerprint) = signal::preview_source(s(0), s(1))?; json!({"ok": true, "label": s(0), "sha256": digest, "fingerprint": fingerprint}) }
            "signal.source" => json!({"ok": true, "report": signal::run_source(p, s(0), s(1), s(2), NOW)?}),
            "signal.preview_set" => json!({"ok": true, "fingerprint": signal::preview_set(&files(0))?}),
            "signal.set" => json!({"ok": true, "report": signal::run_set(p, &files(0), s(1), NOW)?}),
            "text.word" => place(files_in::whole_word_at(s(0), s(1))),
            "text.pattern" => place(files_in::pattern_at(&chars(s(0)), &chars(s(1)), s(2))),
            "text.either" => place(files_in::either_at(&chars(s(0)), &chars(s(1)), &chars(s(2)), yes(3), yes(4), s(5))),
            "text.fault" => json!(files_in::pattern_fault(s(0))),
            "text.typed" => { let (word, other) = files_in::typed_words(s(0), s(1), yes(2))?; json!({"word": word, "other": other}) }
            "text.line" => files_in::found_line(s(0), Sought { word: s(1), as_word: yes(2), as_pattern: yes(3), other: s(4), place: s(5) }),
            "text.words" => {
                let mut ranges: Vec<[u32; 2]> = vec![];
                for c in n(0) as u32..=n(1) as u32 {
                    if !char::from_u32(c).is_some_and(files_in::word_character) { continue; }
                    match ranges.last_mut() { Some(r) if r[1] + 1 == c => r[1] = c, _ => ranges.push([c, c]) }
                }
                json!(ranges)
            }
            "folder.list" => files_in::list_selected_folder(Filled::of(&args[0]).path(), s(1))?.value(),
            "folder.tree" => files_in::list_selected_tree(Filled::of(&args[0]).path())?.value(),
            "folder.read" => files_in::read_listed_source(Filled::of(&args[0]).path(), s(1), s(2))?.value(),
            "folder.search" => files_in::search_selected_tree(Filled::of(&args[0]).path(), Sought { word: s(1), as_word: yes(3), as_pattern: yes(4), other: s(5), place: s(6) }, yes(2))?,
            "folder.every" => files_in::search_listed_file(Filled::of(&args[0]).path(), s(1), s(2), Sought { word: s(3), as_word: yes(4), as_pattern: yes(5), other: s(6), place: s(7) })?,
            "file.parts" => files_in::read_selected_document_parts(&Filled::of(&json!({"long.md": args[0]})).file("long.md"))?,
            "file.read" | "file.source" | "file.document" | "file.bundle" => {
                let at = Filled::of(&json!({s(0): s(1)}));
                let read = match op { "file.read" => files_in::read_selected, "file.source" => files_in::read_selected_source, "file.document" => files_in::read_selected_document, _ => files_in::read_selected_bundle };
                read(&at.file(s(0)))?.value()
            }
            "capture.count" => session_capture::count(s(0).as_bytes(), s(1))?,
            "card.read" => json!({"entries": crew_card::read_selected(&Filled::of(&json!({"crew.json": s(0)})).file("crew.json"))?}),
            "card.local" => json!(crew_card::local_id(s(0))),
            "card.electron" => json!(crew_card::electron_id(s(0))),
            "crew.adopt" => { crew::adopt(p, s(0), s(1))?; json!({"ok": true, "id": s(0)}) },
            "card.preview" => crew_card::preview_export(p, s(0), &format!("{NOW}.000Z"))?,
            "hall.path" => json!(Concourse::new().path((n(0), n(1))).into_iter().map(cell).collect::<Vec<_>>()),
            "hall.read" => json!(Concourse::new().read(s(0), &Atlas::new())),
            "hall.stand" => json!(cell(Concourse::new().stand(s(0)).expect("a sign"))),
            "hall.reach" => json!(Concourse::new().in_reach((n(0), n(1)))),
            "time" => { self.stamp = n(0); Value::Null }
            // The sample checks, their night shift and workflows.
            "guide.holdouts" => json!(guides::holdouts()),
            "guide.links" => json!(guides::links(s(0), gd::map(&args[1]))),
            "guide.stage" => guides::stage(s(0), gd::map(&args[1]), args[2].as_str()).unwrap_or(json!({})),
            "guide.view" => json!({"ok": true, "checks": guides::view(p)?}),
            "guide.run" => count(guides::run(p, b, s(0)))?,
            "guide.choose" => count(guides::choose(p, b, n(0), s(1)))?,
            "guide.clear" => done(guides::clear(p, vec![]))?,
            "night.view" => { let (waiting, ended) = nights::view(p)?; json!({"ok": true, "waiting": waiting, "ended": ended}) }
            "night.schedule" => count(nights::schedule(p, b, s(0), n(1), n(2), self.stamp))?,
            "night.cancel" => json!({"ok": true, "count": nights::cancel(p, n(0))?}),
            "night.cancel_series" => json!({"ok": true, "count": nights::cancel_series(p, n(0))?}),
            "night.tick" => nights::tick(p, b, self.stamp)?.map_or(json!({}), |said| json!({"ok": true, "said": said})),
            "night.cleared" => parts(nights::cleared(p)),
            "flow.fingerprint" => json!(flows::fingerprint(&args[0])),
            "flow.view" => { let (recipes, runs) = flows::view(p)?; json!({"ok": true, "recipes": recipes, "runs": runs}) }
            "flow.save" => { let (id, revision) = flows::save(p, &args[0], args[1].as_f64().map(|v| v as i64))?; json!({"ok": true, "id": id, "revision": revision}) }
            "flow.start" => count(flows::start(p, b, n(0), s(1), s(2)))?,
            "flow.decide" => json!({"ok": true, "decision": flows::decide(p, b, n(0), yes(1))?}),
            "flow.clear" => done(flows::clear(p))?,
            "flow.cleared" => parts(flows::cleared(p)),
            "wait.allowed" => json!(reply_wait::allowed(Some(&args[0]))),
            "wait.choice" => json!(reply_wait::choice(n(0))),
            "ticket.build" => handoff::build(n(0), &args[1], s(2), args[3].as_f64().unwrap(), n(4), n(5)),
            "ticket.fixture" => handoff::build_fixture(n(0), s(1), args[2].as_f64().unwrap()),
            "ticket.check" => json!([handoff::validate(&args[0], args[1].as_f64().unwrap()), handoff::reply_wait(&args[0]), handoff::not_before(&args[0])]),
            "server.lines" => json!(server_room::lines(&args[0])),
            "server.counted" => { let v = server_room::counted(p, b, &NOW[..10]); json!([v["tasks"], v["tokens"], v["input"], v["output"], v["untold"]]) }
            // The colony and its people.
            "colony.view" => well(colony::view(p, &b.tasks(), self.stamp as f64)?),
            "colony.start" => done(colony::start(p, &b.tasks(), self.stamp as f64))?,
            "colony.run" => { let (ticks, dropped) = colony::catch_up(p, &b.tasks(), self.stamp as f64)?; json!({"ok": true, "ticks": ticks, "dropped": dropped}) }
            "colony.job" => done(colony::assign_job(p, &b.tasks(), self.stamp as f64, s(0), s(1)))?,
            "colony.invite" => done(colony::invite(p, &b.tasks(), self.stamp as f64, s(0)))?,
            "colony.see_off" => done(colony::see_off(p, &b.tasks(), self.stamp as f64, s(0)))?,
            "colony.form" => done(colony::form_factions(p, &b.tasks(), self.stamp as f64))?,
            "colony.found" => done(colony::found_faction(p, &b.tasks(), self.stamp as f64, s(0), s(1)))?,
            "colony.join" => done(colony::join_faction(p, &b.tasks(), self.stamp as f64, s(0), s(1)))?,
            "colony.feast" => done(colony::host_feast(p, &b.tasks(), self.stamp as f64, s(0), s(1)))?,
            "life.crew" => well(crew_life::view(p, b, n(0))?),
            "life.choose" => json!({"ok": true, "bonds": crew_life::choose(p, &args[0])?}),
            "life.scene" => crew_life::scene(&args[0], &args[1]),
            "case.act" => { let (row, said) = casebook::act(p, &args[0])?; json!({"ok": true, "row": row, "said": said}) }
            "case.open" => json!(casebook::open(&casebook::row(p).expect("a readable case"))),
            // Wings, what stands in them, and the lab.
            "wing.view" => well(wings::view(p, n(0), n(1))?),
            "wing.hood" => wings::neighborhood(n(0), n(1)).expect("a part of the neighborhood"),
            "wing.chunk" => wings::chunk(n(0), n(1), s(2)).unwrap_or(json!({})),
            "wing.furnish" => json!({"ok": true, "changed": wings::furnish(p, n(0), n(1), s(2))?, "item": s(2)}),
            "wing.block" => { let list: Vec<_> = args[0].as_array().unwrap().iter().map(|q| (gd::int(&q[0]), gd::int(&q[1]))).collect(); json!({"ok": true, "changed": wings::furnish_many(p, &list, s(1))?}) }
            "wing.clear" => json!({"ok": true, "changed": wings::clear(p)?}),
            "wing.undo" => { let (changed, skipped) = wings::undo(p)?; json!({"ok": true, "changed": changed, "skipped": skipped}) }
            "wing.undoable" => json!(wings::undoable(p)),
            "plot.view" => { let (kind, total) = plots::view(p, n(0), n(1))?; json!({"ok": true, "kind": kind, "total": total}) }
            "plot.build" => done(plots::build(p, n(0), n(1), s(2)))?,
            "plot.demolish" => done(plots::demolish(p, n(0), n(1)))?,
            "lab.view" => json!({"ok": true, "programs": research::view(p)?}),
            "lab.evidence" => research::evidence(s(0)),
            "lab.shortcut" => json!(research::shortcut(p, s(0))),
            "lab.run" => done(research::run(p, s(0)))?,
            "lab.keep" => done(research::keep(p, s(0), s(1)))?,
            "lab.discard" => done(research::discard(p, s(0), s(1)))?,
            "lab.roll_back" => done(research::roll_back(p, s(0), s(1)))?,
            other => fail!("unknown step {other}"),
        })
    }
}

/// The 3D edition keeps no profile. Only the ride goes on from one step to the next.
struct Preview(Flight);
impl Subject for Preview {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(Flight::new())) }
    fn call(&mut self, op: &str, args: &[Value]) -> Res<Value> {
        let s = |i: usize| args[i].as_str().unwrap_or_else(|| panic!("{op}: text argument {i}"));
        let told = |f: &Flight| { let w = |n: f32| json!(f64::from(n)); json!([w(f.at[0]), w(f.at[1]), w(f.at[2]), w(f.velocity[0]), w(f.velocity[1]), w(f.velocity[2]), f.stop, f.elapsed, f.airborne, f.assisted, f.finished, f.readout(), f.guidance()]) };
        Ok(sorted(match op {
            "report" => { let r = core_snapshot::from_bytes(s(0).as_bytes())?; json!([core_snapshot::describe(&r, ""), core_snapshot::describe(&r, "10:20:30")]) }
            "crew" => {
                if s(0).len() > 8192 { fail!("This file is larger than the 8 KiB limit."); }
                json!({"entries": traveler::read(s(0).as_bytes())?.iter().map(|e| json!({"id": e.id, "name": e.name, "profession": e.profession})).collect::<Vec<_>>()})
            }
            "kept" => match traveler::kept(args[0].as_str().map(str::as_bytes)) { Card::Nobody => json!({}), Card::Unreadable => json!("unreadable"), Card::Here { id, name } => json!({"id": id, "name": name}) },
            "card" => json!(traveler::card(s(0), s(1))),
            "ride" => { self.0 = Flight::new(); told(&self.0) }
            "fly" => { let axis = std::array::from_fn(|i| args[0][i].as_f64().unwrap() as f32); for _ in 0..args[2].as_f64().unwrap() as usize { self.0.fly(axis, args[1].as_f64().unwrap()); } told(&self.0) }
            "assist" => { self.0.assist(); Value::Null }
            other => fail!("unknown step {other}"),
        }))
    }
}
