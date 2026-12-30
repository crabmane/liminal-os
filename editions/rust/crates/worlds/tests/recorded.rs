//! Replays what the real classes answered in the real engine, recorded by godot-cases/record_*.gd.
//! The engine is not in this repository: a group whose file was not recorded yet is skipped and says so.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, json, Fail, Res, Value};
use liminal_worlds::multiverse::{self, Multiverse};
use liminal_worlds::{atlas::Atlas, classes, community_layout as layout, custom_crew as crew, exact_text as exact, gd, profile::{Kept, Profile}, world_bundle as bundle, world_packages as packages, world_registry::Registry};

fn replay(group: &str) {
    let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("../../cases/godot-{group}.json"));
    match std::fs::read_to_string(&file) {
        Ok(text) => assert!(run::<Godot>(&text) > 0, "no cases"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => eprintln!("SKIPPED: cases/godot-{group}.json is not recorded yet; godot-cases/record_{group}.gd writes it."),
        Err(e) => panic!("{e}"),
    }
}
#[test] fn engine_as_recorded() { replay("engine"); }
#[test] fn profile_as_recorded() { replay("profile"); }
#[test] fn crew_as_recorded() { replay("crew"); }
#[test] fn transit_as_recorded() { replay("transit"); }
#[test] fn packages_as_recorded() { replay("packages"); }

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
