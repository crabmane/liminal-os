//! Rules the Godot edition shares with the desktop, held to the same shared answers its own tests read:
//! editions/godot/tests/fixtures/*-parity.json, worked out by the desktop's code. What only the Godot
//! edition says or keeps is asserted by hand; each test names its source under editions/godot/tests.
use liminal_base::{js, json, Value};
use liminal_worlds::{research, wing_buildings as buildings, wings};
use liminal_worlds::{casebook, colony::{self, Colony, Member}, crew_life as life, custom_crew as staff, factions::{self, Faction, Factions}};
use liminal_worlds::{approved_handoff as handoff, gd, guide_check as guides, guide_flow as flow, guide_night as night, profile::Profile, reply_wait, server_room, workbench::Workbench};
use std::path::Path;

/// The fields of a case in the order the shared answers give them.
const CASE: [&str; 7] = ["ticket", "lead_where", "lead_when", "lead_how", "rode", "ending", "shelved"];
const NOW: &str = "2026-12-30T12:00:00";
fn shared(name: &str) -> Value { js::parse(&std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("../../../godot/tests/fixtures/{name}-parity.json"))).unwrap()).unwrap() }
fn rows(v: &Value) -> &[Value] { v.as_array().expect("a list") }
fn s(v: &Value) -> &str { v.as_str().expect("a text") }
fn n(v: &Value) -> i64 { gd::int(v) }
fn no<T>(r: liminal_base::Res<T>) -> String { r.err().expect("a refusal").0 }
/// What was saved, read again after a restart, where every number is a decimal.
fn again(p: &mut Profile) { if let Some(text) = p.saved().map(String::from) { *p = Profile::of(&text); assert_eq!(p.load_error, ""); } }

/// guide_check_smoke.gd
#[test]
fn the_sample_check_agrees_with_the_desktop() {
    let d = shared("guide");
    let listed = |links: &Value| links.as_array().map(|l| l.iter().map(|k| json!([k["line"], k["target"], k["exists"], k["offset"]])).collect::<Vec<_>>());
    assert_eq!(rows(&d["cases"]).len(), 269);
    for row in rows(&d["cases"]) {
        let made = guides::stage(s(&d["texts"][n(&row[0]) as usize]), gd::map(&d["guides"][n(&row[1]) as usize]), d["choices"][n(&row[2]) as usize].as_str());
        let now = made.map(|m| json!([m["status"], listed(&m["before"]), listed(&m["after"]), m["candidates"], m["patch"], m["proposed"]]));
        assert_eq!(json!(now), row[3], "{row}");
    }
    assert_eq!(guides::holdouts().iter().map(|r| json!([r["status"], r["ok"]])).collect::<Vec<_>>(), [json!(["review", true]), json!(["choice", true]), json!(["blocked", true])]);

    let (mut p, mut w) = office();
    assert_eq!(no(guides::run(&mut p, &w, "elsewhere")), "Choose one of the samples.");
    assert_eq!((guides::run(&mut p, &w, "single").unwrap(), guides::run(&mut p, &w, "two").unwrap()), (1, 2));
    assert_eq!(no(guides::choose(&mut p, &w, 1, "docs/getting-started.md")), "That choice does not match this check.");
    assert_eq!(no(guides::choose(&mut p, &w, 2, "docs/start.md")), "That choice does not match this check.");
    assert_eq!(guides::choose(&mut p, &w, 2, "docs/quick-start.md").unwrap(), 3);
    assert_eq!(guides::choose(&mut p, &w, 2, "docs/quick-start.md").unwrap(), 3);
    assert_eq!(no(guides::choose(&mut p, &w, 2, "docs/getting-started.md")), "A different choice was already saved.");
    again(&mut p);
    let seen = guides::view(&p).unwrap();
    assert_eq!((&seen[1]["chosen"], &seen[0]["status"], &seen[1]["status"], &seen[2]["chosen"]), (&json!(3), &json!("review"), &json!("choice"), &Value::Null));
    guides::may_save_patch(&p, 3, s(&seen[0]["patch"])).unwrap();
    assert_eq!(no(guides::may_save_patch(&p, 1, s(&seen[0]["patch"]))), "This patch is not the one of a saved check.");
    w.pause(&mut p, true, NOW).unwrap();
    assert_eq!(no(guides::run(&mut p, &w, "single")), "Dispatch is paused. Resume it on the task board first.");
    w.pause(&mut p, false, NOW).unwrap();
    for _ in 3..12 { guides::run(&mut p, &w, "varied").unwrap(); }
    assert_eq!(no(guides::run(&mut p, &w, "varied")), guides::FULL);
    let good = p.state[guides::SECTION].clone();
    for edit in [|c: &mut Value| c["checks"][1]["id"] = json!(3), |c: &mut Value| c["checks"][2]["parent"] = json!(1), |c: &mut Value| c["checks"][2]["choice"] = json!("docs/start.md"), |c: &mut Value| c["checks"][3]["parent"] = json!(2), |c: &mut Value| c["checks"][0]["sample"] = json!("x"), |c: &mut Value| c["more"] = json!(1)] {
        let mut bad = good.clone();
        edit(&mut bad);
        p.state.insert(guides::SECTION.into(), bad);
        assert!(no(guides::view(&p)).starts_with("The saved guide checks cannot be read") && guides::clear(&mut p, vec![]).is_err());
    }
}
fn office() -> (Profile, Workbench) { let mut p = Profile::new(); let w = Workbench::open(&mut p, true, NOW); (p, w) }

/// guide_flow_smoke.gd
#[test]
fn workflows_agree_with_the_desktop() {
    let d = shared("flow");
    assert_eq!((rows(&d["recipes"]).len(), rows(&d["runs"]).len(), rows(&d["edits"]).len()), (240, 94, 12));
    for row in rows(&d["recipes"]) {
        match flow::normalize(&row[0]) {
            Err(e) => assert_eq!(e.0, row[1].as_str().unwrap_or("accepted"), "{}", row[0]),
            Ok(made) => {
                let order: Vec<&Value> = rows(&made["steps"]).iter().map(|s| &s["id"]).collect();
                assert_eq!(json!([made["name"], order, flow::fingerprint(&made)]), json!(rows(&row[1])[..3]), "{}", row[0]);
                assert_eq!(flow::normalize(&made).unwrap(), made);
            }
        }
    }
    for walk in rows(&d["edits"]) {
        let mut steps = rows(&flow::template()["steps"]).to_vec();
        for row in rows(walk) {
            let what = rows(&row[0]);
            match s(&what[0]) { "add" => { flow::add(&mut steps, s(&what[1])); } "remove" => { flow::remove(&mut steps, s(&what[1])); } _ => { let _ = flow::turn(&mut steps, s(&what[1]), s(&what[2])); } }
            let ticks: Vec<String> = steps.iter().flat_map(|t| flow::choices(&steps, s(&t["id"])).into_iter().map(move |e| format!("{}{} after {e}", if rows(&t["after"]).iter().any(|a| *a == *e) { "*" } else { "" }, s(&t["id"])))).collect();
            let gone: Vec<&str> = steps.iter().map(|t| s(&t["id"])).filter(|id| flow::removable(&steps, id)).collect();
            assert_eq!(json!([steps, ticks, gone]), json!(rows(row)[1..]), "{}", row[0]);
        }
    }
    for row in rows(&d["runs"]) {
        let recipe = flow::normalize(&d["recipes"][n(&row[0]) as usize][0]).unwrap();
        let made = guides::sampled(s(&row[1]), None).unwrap();
        let record = flow::settle(&recipe, &made, n(&row[3]), n(&row[4]), row[2].as_str());
        assert_eq!((record.keys().map(String::as_str).collect::<Vec<_>>(), flow::standing(&recipe, &record)), (rows(&row[6]).iter().map(|x| s(&x[0])).collect(), s(&row[5])), "{row}");
        for step in rows(&row[6]) {
            let came = &record[s(&step[0])];
            assert!(came["status"] == step[1] && (step[2].is_null() || came["reason"] == step[2]) && came.get("markdown").is_none_or(|m| *m == row[7]), "{row}: {came}");
        }
    }

    // What this edition keeps of it.
    let (mut p, mut w) = office();
    assert_eq!(flow::save(&mut p, &flow::template(), None).unwrap(), (1, 1));
    assert_eq!(flow::save(&mut p, &flow::template(), Some(1)).unwrap(), (2, 2));
    assert_eq!(no(flow::save(&mut p, &flow::template(), Some(3))), "Graph version not found.");
    let print = flow::fingerprint(&flow::template());
    assert_eq!(no(flow::start(&mut p, &w, 1, "x", "varied")), "Preview and approve the exact workflow revision first.");
    assert_eq!(no(flow::start(&mut p, &w, 0, &print, "varied")), "Graph version not found.");
    for sample in ["varied", "two", "single"] { flow::start(&mut p, &w, 1, &print, sample).unwrap(); again(&mut p); }
    let stands = |p: &Profile| flow::view(p).unwrap().1.iter().map(|r| s(&r["standing"]).to_owned()).collect::<Vec<_>>();
    assert_eq!(stands(&p), ["waiting", "blocked", "waiting"]);
    w.pause(&mut p, true, NOW).unwrap();
    assert_eq!(no(flow::decide(&mut p, &w, 1, true)), "Dispatch is paused. Resume it on the task board first.");
    assert_eq!(flow::decide(&mut p, &w, 3, false).unwrap(), "declined");
    w.pause(&mut p, false, NOW).unwrap();
    assert_eq!(flow::decide(&mut p, &w, 1, true).unwrap(), "approved");
    assert_eq!((no(flow::decide(&mut p, &w, 1, true)), no(flow::decide(&mut p, &w, 2, true))), ("This review is no longer pending.".into(), "This review is no longer pending.".into()));
    assert_eq!(stands(&p), ["blocked", "blocked", "complete"]);
    let draft = s(&flow::view(&p).unwrap().1[2]["record"]["handoff-draft"]["markdown"]).to_owned();
    assert!(draft.contains("Verified receipt #1") && flow::may_save_draft(&p, 1, "handoff-draft", &draft).is_ok() && flow::may_save_draft(&p, 1, "handoff-draft", "x").is_err());
    // A sample that is no longer the approved one is told as changed.
    let id = flow::start(&mut p, &w, 2, &print, "varied").unwrap();
    p.state[flow::SECTION]["runs"][3]["digest"] = json!("0".repeat(64));
    assert_eq!(flow::decide(&mut p, &w, id, true).unwrap(), "changed");
    // Clearing the checks takes the runs with it, and numbers go on.
    let others = [flow::cleared(&p), night::cleared(&p)].concat();
    guides::clear(&mut p, others).unwrap();
    assert!(flow::view(&p).unwrap().1.is_empty() && flow::view(&p).unwrap().0.len() == 2);
    assert_eq!(flow::start(&mut p, &w, 1, &print, "varied").unwrap(), 5);
    flow::clear(&mut p).unwrap();
    assert_eq!(p.state[flow::SECTION], json!({"last": 5, "recipes": [], "runs": []}));
}

/// guide_night_smoke.gd
#[test]
fn a_night_shift_agrees_with_the_desktop() {
    let d = shared("night");
    assert_eq!(rows(&d["cases"]).len(), 80);
    let start = n(&d["start"]);
    for (i, case) in rows(&d["cases"]).iter().enumerate() {
        let (mut p, mut w) = office();
        let mut time = start;
        for step in rows(case).iter().map(|x| rows(x)) {
            time += n(&step[0]);
            let came = match s(&step[1]) {
                "schedule" => night::schedule(&mut p, &w, s(&step[2]), start + n(&step[3]), n(&step[4]), time).map_or_else(|e| e.0, |id| id.to_string()),
                "cancel" => night::cancel(&mut p, n(&step[2])).unwrap().to_string(),
                "cancel series" => night::cancel_series(&mut p, n(&step[2])).unwrap().to_string(),
                "tick" => i64::from(night::tick(&mut p, &w, time).unwrap().is_some_and(|t| t.contains(" ran as check "))).to_string(),
                "pause" => { w.board["paused"] = step[2].clone(); "1".into() }
                other => panic!("{other}"),
            };
            let (waiting, ended) = night::view(&p).unwrap();
            let mut all = [waiting, ended].concat();
            all.sort_by_key(|r| n(&r["id"]));
            let states = all.iter().map(|r| format!("{}{}", &s(&r["state"])[..1], r["check"].as_i64().map_or(String::new(), |c| c.to_string()))).collect::<Vec<_>>().join(" ");
            let want = &step[step.len() - 2];
            assert_eq!((came, states.as_str()), (want.as_str().map_or_else(|| n(want).to_string(), String::from), s(&step[step.len() - 1])), "case {i}, {step:?}");
            again(&mut p);
        }
    }
    // What the desktop does not say: a full list of checks, a changed sample, and a list nobody can read.
    let (mut p, w) = office();
    for _ in 0..12 { guides::run(&mut p, &w, "single").unwrap(); }
    night::schedule(&mut p, &w, "single", start + 60, 2, start).unwrap();
    assert_eq!(night::tick(&mut p, &w, start + 60).unwrap().unwrap(), "Night Shift 1 did not run: Twelve checks were already kept.");
    p.state[night::SECTION]["shifts"][1]["digest"] = json!("A".repeat(64));
    assert_eq!(night::tick(&mut p, &w, start + 86460).unwrap().unwrap(), "Night Shift 2 was blocked.");
    assert_eq!(night::tick(&mut p, &w, start + 86461).unwrap(), None);
    p.state[night::SECTION]["shifts"][1]["series"]["night"] = json!(1);
    assert!(no(night::view(&p)).contains("none will run") && night::tick(&mut p, &w, start).unwrap().is_none() && night::cleared(&p).is_empty());
}

/// model_long_wait_stage.gd: _checks; building_smoke.gd: the Server Room's words
#[test]
fn an_approval_for_later_and_measured_numbers() {
    assert_eq!(reply_wait::choice(1800), "Wait up to 30 minutes for the reply");
    for good in [json!(120), json!(300), json!(600), json!(1800), json!(300.0)] { assert!(reply_wait::allowed(Some(&good))); }
    let wrong = [json!(200), json!(300.5), json!(1801), json!(9999), json!(0), json!(-300), json!("300"), Value::Null, json!(true), json!([300])];
    let now = 1_797_073_200.25;
    let request = json!({"provider": "claude", "model": "a-model", "prompt": "Say hello.", "fingerprint": "b".repeat(64)});
    let make = |delay, wait| handoff::build(1, &request, &"a".repeat(64), now, delay, wait);
    let ticket = make(0, 300);
    assert!(handoff::validate(&ticket, now) && handoff::validate(&make(0, 1800), now) && handoff::validate(&make(300, 120), now) && handoff::validate(&handoff::build_fixture(64, &"c".repeat(64), now), now + 599.0));
    assert_eq!((handoff::reply_wait(&ticket), handoff::reply_wait(&make(0, 120)), handoff::not_before(&make(60, 120))), (300, 120, now + 60.0));
    let with = |key: &str, v: Value| { let mut t = ticket.clone(); t[key] = v; handoff::validate(&t, now) };
    for w in wrong.iter().chain([&json!(120)]) { assert!(!with("wait", w.clone()) && (*w == 120 || !reply_wait::allowed(Some(w))), "{w}"); }
    for (key, v) in [("version", json!(2)), ("version", json!(5)), ("id", json!(0)), ("id", json!(65)), ("id", json!(1.5)), ("at", json!("x")), ("at", json!(-1)), ("expires", json!(now + 601.0)), ("not_before", json!(now + 30.0)), ("provider", json!("other")), ("model", json!("")), ("model", json!("m".repeat(81))), ("prompt", json!("p".repeat(2401))), ("task_proof", json!("A".repeat(64))), ("request_proof", json!("b".repeat(63)))] {
        assert!(!with(key, v.clone()), "{key} {v}");
    }
    assert!(!handoff::validate(&make(45, 120), now) && !handoff::validate(&ticket, now - 1.0) && !handoff::validate(&ticket, now + 600.0) && !handoff::validate(&ticket, f64::NAN));
    let mut bare = ticket.clone();
    bare.as_object_mut().unwrap().shift_remove("wait");
    assert!(!handoff::validate(&bare, now));

    let v = json!({"clock": "10:20:30", "system": "Linux", "machine": "x86_64", "threads": 16, "total": 34359738368i64, "free": 8589934592i64, "open": 125, "static": 52428800, "video": 1048576, "nodes": 70, "tasks": 2, "tokens": true, "day": "2026-12-23", "input": 120, "output": 30, "untold": 0});
    assert_eq!(server_room::lines(&v), ["Measured 10:20:30 on this device.", "This machine · Linux · x86_64 · 16 processor threads", "Memory in use: 24576 of 32768 MB (75%)", "Load average: not measured in this edition.",
        "This app · open for 2 min 5 s · 70 parts on screen or waiting", "Memory the engine holds: 50 MB", "Memory for pictures: 1 MB", "Crew tasks recorded: 2", "Tokens on 2026-12-23 (UTC): 120 in · 30 out"]);
    let but = |edits: &[(&str, Value)]| { let mut v = v.clone(); for (k, x) in edits { v[*k] = x.clone(); } server_room::lines(&v) };
    let none = but(&[("total", json!(-1)), ("free", json!(-1)), ("static", json!(0)), ("video", json!(0)), ("tasks", json!(-1)), ("tokens", json!(false))]);
    assert_eq!([&none[2], &none[5], &none[6], &none[7], &none[8]], ["Memory in use: not reported by this system.", "Memory the engine holds: not reported by this build.", "Memory for pictures: not reported here.", "Crew tasks recorded: the saved task board cannot be read by this build.", "Tokens: the saved usage record cannot be read by this build."]);
    assert!(but(&[("free", json!(-1))])[2] == none[2] && but(&[("free", json!(34359738369i64))])[2] == none[2] && but(&[("untold", json!(3))])[8].ends_with(" · 3 requests without token data"));
    let (p, w) = office();
    assert_eq!(server_room::counted(&p, &w, "2026-12-23"), json!({"tasks": 0, "tokens": true, "day": "2026-12-23", "input": 0, "output": 0, "untold": 0}));
}

/// Two answers alike but for whole and decimal numbers, as the originals' own tests compare them.
fn alike(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Object(x), Value::Object(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| alike(v, w))),
        (Value::Array(x), Value::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(v, w)| alike(v, w)),
        (Value::Number(x), Value::Number(y)) => (x.as_f64().unwrap() - y.as_f64().unwrap()).abs() < 0.000001,
        _ => a == b,
    }
}

/// factions_smoke.gd: _parity
#[test]
fn a_tick_of_the_colony_agrees_with_the_desktop() {
    for (file, count) in [("factions", 72), ("colony-guests", 48)] {
        let d = shared(file);
        assert_eq!(rows(&d["cases"]).len(), count);
        for (i, case) in rows(&d["cases"]).iter().enumerate() {
            let before = &case["before"];
            let f = |v: &Value| v.as_f64().unwrap();
            let named = |v: &Value| gd::map(v).iter().map(|(k, v)| (k.clone(), s(v).to_owned())).collect::<Vec<_>>();
            let mut c = Colony::fresh();
            c.tick = f(&before["tick"]) as i64;
            c.stock = ["rations", "power", "parts"].map(|k| f(&before["stock"][k]));
            c.crew = gd::map(&before["crew"]).iter().map(|(id, m)| (id.clone(), Member { energy: f(&m["energy"]), mood: f(&m["mood"]), social: f(&m["social"]), duty: s(&m["duty"]).into(), job: s(&m["job"]).into() })).collect();
            c.names = named(d.get("labels").unwrap_or(&Value::Null));
            c.factions = Some(Factions { list: named(&d["names"]).into_iter().map(|(id, name)| Faction { id, name, motto: String::new() }).collect(), members: named(&before["factions"]["members"]), relations: gd::map(&before["factions"]["relations"]).iter().map(|(k, v)| (k.clone(), f(v))).collect() });
            let busy: Vec<String> = rows(&before["busy"]).iter().map(|b| s(b).into()).collect();
            c.step(&busy, Some([0, 1, 2].map(|i| f(&case["drawn"][i]))));
            let crew: liminal_base::Map<String, Value> = c.crew.iter().map(|(id, m)| (id.clone(), json!({"energy": m.energy, "mood": m.mood, "social": m.social, "duty": m.duty}))).collect();
            let after = json!({"tick": c.tick, "stock": {"rations": c.stock[0], "power": c.stock[1], "parts": c.stock[2]}, "relations": c.factions.as_ref().unwrap().value()["relations"], "crew": crew, "events": c.events.iter().map(|e| &e.1).collect::<Vec<_>>()});
            assert!(alike(&after, &case["after"]), "case {i} of {file}:\n{after}\n{}", case["after"]);
        }
    }
}
fn who<'a>(v: &'a Value, id: &str) -> &'a Value { rows(&v["crew"]).iter().find(|r| r["id"] == id).expect("somebody of the crew") }
fn needs(v: &Value, id: &str) -> (f64, f64, f64, String) { let m = who(v, id); let f = |k: &str| m[k].as_f64().unwrap(); (f("energy"), f("mood"), f("social"), s(&m["duty"]).into()) }
fn stock(v: &Value) -> [f64; 3] { ["rations", "power", "parts"].map(|k| v["stock"][k].as_f64().unwrap()) }

/// colony_smoke.gd, whose numbers come from a second model of the same rules
#[test]
fn a_colony_runs_what_is_owed_when_asked() {
    let none: &[Value] = &[];
    let mut p = Profile::new();
    let see = |p: &Profile, now: f64| colony::view(p, &[], now).unwrap();
    let first = see(&p, 5000.0);
    assert_eq!((stock(&first), needs(&first, "moss"), &first["started"]), ([40.0, 40.0, 6.0], (80.0, 60.0, 60.0, "job".into()), &json!(false)));
    assert_eq!((no(colony::catch_up(&mut p, none, 5000.0)), no(colony::assign_job(&mut p, none, 5000.0, "june", "hydroponics"))), (colony::NOT_STARTED.into(), colony::NOT_STARTED.into()));
    assert!(p.saved().is_none());
    p.read_only = true;
    assert!(colony::start(&mut p, none, 5000.0).is_err() && !colony::started(&p));
    p.read_only = false;
    colony::start(&mut p, none, 5000.0).unwrap();
    colony::start(&mut p, none, 6000.0).unwrap();
    assert_eq!(p.state[colony::SECTION]["at"], json!(5000.0));
    assert_eq!(see(&p, 5029.0)["owed"], 0);
    let owed = see(&p, 5367.0);
    assert_eq!((&owed["owed"], &owed["dropped"], &owed["tick"]), (&json!(12), &json!(0), &json!(0)));
    assert_eq!(colony::catch_up(&mut p, none, 5367.0).unwrap(), (12, 0));
    again(&mut p);
    let v = see(&p, 5367.0);
    assert_eq!((stock(&v), needs(&v, "june"), needs(&v, "moss"), &p.state[colony::SECTION]["at"]), ([22.0, 70.0, 18.0], (56.0, 84.0, 36.0, "job".into()), (56.0, 84.0, 36.0, "job".into()), &json!(5360.0)));
    let kept = p.saved().map(String::from);
    assert_eq!((colony::catch_up(&mut p, none, 5367.0).unwrap(), p.saved().map(String::from)), ((0, 0), kept));
    let later = 5360.0 + 500.0 * 30.0 + 3.0;
    assert_eq!((&see(&p, later)["owed"], &see(&p, later)["dropped"]), (&json!(120), &json!(380)));
    assert_eq!(colony::catch_up(&mut p, none, later).unwrap(), (120, 380));
    assert_eq!(&see(&p, 100.0)["behind"], &json!(true));
    assert_eq!(colony::catch_up(&mut p, none, 100.0).unwrap(), (0, 0));
    assert_eq!((&see(&p, 130.0)["owed"], &see(&p, 130.0)["tick"], &see(&p, 130.0)["behind"]), (&json!(1), &json!(132), &json!(false)));

    let mut p = Profile::new();
    colony::start(&mut p, none, 9000.0).unwrap();
    assert_eq!(colony::catch_up(&mut p, none, 12600.0).unwrap(), (120, 0));
    let v = see(&p, 12600.0);
    assert_eq!((stock(&v), needs(&v, "june"), needs(&v, "kit"), needs(&v, "moss")), ([0.0, 190.0, 86.0], (55.0, 15.0, 26.0, "job".into()), (55.0, 15.0, 26.0, "job".into()), (54.0, 41.0, 25.0, "job".into())));
    assert_eq!(rows(&v["events"]).iter().map(|e| format!("{} {}", e["tick"], s(&e["text"]))).collect::<Vec<_>>(), ["25 A pump broke down; spare parts fixed it.", "48 A pump broke down; spare parts fixed it.", "56 A supply drop docked: rations and spare parts.",
        "80 Moss had a burst of inspiration.", "84 Moss had a burst of inspiration.", "105 A power surge tripped the breakers.", "116 A pump broke down; spare parts fixed it."]);

    let mut p = Profile::new();
    colony::start(&mut p, none, 20000.0).unwrap();
    assert!(colony::assign_job(&mut p, none, 20000.0, "june", "farming").is_err() && colony::assign_job(&mut p, none, 20000.0, "ren", "hydroponics").is_err());
    colony::assign_job(&mut p, none, 20000.0, "june", "hydroponics").unwrap();
    colony::catch_up(&mut p, none, 20360.0).unwrap();
    assert_eq!((stock(&see(&p, 20360.0)), needs(&see(&p, 20360.0), "kit")), ([58.0, 70.0, 18.0], (56.0, 72.0, 36.0, "job".into())));
    colony::assign_job(&mut p, none, 20420.0, "june", "auto").unwrap();
    assert_eq!((&see(&p, 20420.0)["tick"], stock(&see(&p, 20420.0))[0]), (&json!(14), 61.0));

    let mut p = Profile::new();
    colony::start(&mut p, none, 30000.0).unwrap();
    let board = [json!({"id": 1.0, "crew": "Kit", "state": "running"}), json!({"id": 2.0, "crew": "June", "state": "queued"}), json!({"id": 3.0, "crew": "Ren", "state": "running"})];
    assert!(who(&colony::view(&p, &board, 30150.0).unwrap(), "kit")["working"] == true);
    colony::catch_up(&mut p, &board, 30150.0).unwrap();
    let v = see(&p, 30150.0);
    assert_eq!((stock(&v), needs(&v, "kit"), needs(&v, "june")), ([32.5, 47.5, 6.0], (65.0, 70.0, 50.0, "work".into()), (70.0, 70.0, 50.0, "job".into())));
    let good = p.state[colony::SECTION].clone();
    let mut broken = vec![json!({"version": 2}), json!({"version": 1})];
    for (k, x) in [("tick", json!(-1.0)), ("tick", json!(1.5)), ("tick", json!("3")), ("at", json!("now")), ("stock", json!({"rations": 1.0})), ("crew", json!({})), ("events", json!({})), ("events", json!([{"tick": 1.0}]))] { let mut c = good.clone(); c[k] = x; broken.push(c); }
    for (k, x) in [("energy", json!(101.0)), ("mood", json!(-1.0)), ("social", json!("high")), ("duty", json!("dancing")), ("job", json!("farming"))] { let mut c = good.clone(); c["crew"]["kit"][k] = x; broken.push(c); }
    let mut extra = good.clone();
    extra["crew"]["ren"] = good["crew"]["kit"].clone();
    let mut heavy = good.clone();
    heavy["stock"]["power"] = json!(1000.0);
    for bad in broken.into_iter().chain([extra, heavy]) {
        p.state.insert(colony::SECTION.into(), bad.clone());
        assert_eq!((no(colony::view(&p, none, 0.0)), no(colony::start(&mut p, none, 0.0)), no(colony::catch_up(&mut p, none, 0.0)), &p.state[colony::SECTION]), (colony::UNREADABLE.into(), colony::UNREADABLE.into(), colony::UNREADABLE.into(), &bad));
    }
}

/// colony_smoke.gd: _real_tasks, _talks
#[test]
fn a_colony_hears_of_each_task_and_reply_once() {
    let row = |id: i64, who: &str, state: &str, after: i64| json!({"id": id as f64, "title": format!("Task {id}"), "crew": who, "state": state, "after": after as f64});
    let mood = |p: &Profile, id: &str| needs(&colony::view(p, &[], 1000.0).unwrap(), id).1;
    let mut p = Profile::new();
    let mut board = vec![row(1, "June", "done", 0), row(2, "Kit", "queued", 0)];
    colony::start(&mut p, &board, 1000.0).unwrap();
    assert_eq!((&p.state[colony::HEARD], mood(&p, "june")), (&json!({"tasks": [1]}), 60.0));
    colony::form_factions(&mut p, &board, 1000.0).unwrap();
    board = vec![row(1, "June", "done", 0), row(2, "Kit", "done", 1), row(3, "Moss", "failed", 0), row(4, "Moss", "cancelled", 0), row(5, "Nova", "done", 0), row(6, "June", "running", 0)];
    colony::catch_up(&mut p, &board, 1000.0).unwrap();
    assert_eq!((mood(&p, "kit"), mood(&p, "moss"), mood(&p, "june")), (80.0, 52.0, 60.0));
    assert_eq!(p.state[colony::SECTION]["events"], json!([{"tick": 0, "text": "Kit finished a real task: Task 2"}, {"tick": 0, "text": "Moss hit a block in a real task: Task 3"}]));
    assert_eq!((&p.state[colony::HEARD], &p.state[factions::SECTION]["relations"]), (&json!({"tasks": [1, 2, 3, 4, 5]}), &json!({"choir|lantern": -4.0, "choir|tidewater": 0.0, "lantern|tidewater": 10.0})));
    let kept = p.saved().map(String::from);
    colony::catch_up(&mut p, &board, 1000.0).unwrap();
    again(&mut p);
    colony::catch_up(&mut p, &board, 1000.0).unwrap();
    assert_eq!(p.saved().map(String::from).or(kept.clone()), kept);
    board.extend([row(7, "Kit", "done", 0), row(8, "Kit", "done", 0)]);
    colony::assign_job(&mut p, &board, 1000.0, "kit", "workshop").unwrap();
    assert_eq!(mood(&p, "kit"), 100.0);
    for bad in [json!([]), json!({"tasks": []}), json!({"tasks": [1.5]}), json!({"tasks": ["1"]}), json!({"tasks": [0]}), json!({"tasks": [1], "more": 1}), json!({"other": [1]}), json!({"talks": {}}), json!({"talks": []}), json!({"talks": {"nova": "2026"}}), json!({"talks": {"june": 1}}), json!({"talks": {"june": ""}}), json!({"talks": {"june": "2026"}, "more": {"a": 1}})] {
        p.state.insert(colony::HEARD.into(), bad.clone());
        assert_eq!((no(colony::view(&p, &board, 0.0)), no(colony::catch_up(&mut p, &board, 0.0))), (colony::UNREADABLE.into(), colony::UNREADABLE.into()), "{bad}");
    }

    let turn = |second: i64| json!({"prompt": "secret words", "answer": "more of them", "model": "local:test", "provider": "ollama", "at": format!("2026-12-23T10:00:{second:02}")});
    let mut p = Profile::new();
    p.set_value("crew_chat", "June", json!([turn(1)])).unwrap();
    colony::start(&mut p, &[], 1000.0).unwrap();
    assert_eq!(p.state[colony::HEARD], json!({"talks": {"june": turn(1)["at"]}}));
    p.set_value("crew_chat", "June", json!([turn(1), turn(2)])).unwrap();
    p.set_value("crew_chat", "Kit", json!([turn(3), turn(4)])).unwrap();
    colony::catch_up(&mut p, &[], 1000.0).unwrap();
    let v = colony::view(&p, &[], 1000.0).unwrap();
    let (june, kit, moss) = (needs(&v, "june"), needs(&v, "kit"), needs(&v, "moss"));
    assert_eq!((june.2, june.1, kit.2, kit.1, moss.2), (75.0, 62.0, 90.0, 64.0, 60.0));
    assert!(p.state[colony::HEARD] == json!({"talks": {"june": turn(2)["at"], "kit": turn(4)["at"]}}) && !p.state[colony::SECTION].to_string().contains("secret"));
    // The last one heard of may have made room for others, and the clock may have been set back since.
    p.set_value("crew_chat", "June", json!([turn(9), turn(1)])).unwrap();
    colony::catch_up(&mut p, &[], 1000.0).unwrap();
    let june = needs(&colony::view(&p, &[], 1000.0).unwrap(), "june");
    assert_eq!((june.2, june.1), (100.0, 66.0));
    p.state["crew_chat"]["Kit"] = json!("other");
    colony::catch_up(&mut p, &[], 1000.0).unwrap();
    assert_eq!(needs(&colony::view(&p, &[], 1000.0).unwrap(), "kit").2, 90.0);
}

/// factions_smoke.gd: _store, _unreadable, _guests
#[test]
fn factions_and_guests_are_kept_beside_the_colony() {
    let none: &[Value] = &[];
    let mut p = Profile::new();
    assert_eq!(no(colony::form_factions(&mut p, none, 1000.0)), colony::NOT_STARTED);
    colony::start(&mut p, none, 1000.0).unwrap();
    assert_eq!((no(colony::found_faction(&mut p, none, 1000.0, "ember", "")), no(colony::join_faction(&mut p, none, 1000.0, "june", "choir")), no(colony::host_feast(&mut p, none, 1000.0, "choir", "lantern"))), (colony::NOT_FORMED.into(), colony::NOT_FORMED.into(), colony::NOT_FORMED.into()));
    colony::form_factions(&mut p, none, 1030.0).unwrap();
    assert_eq!(no(colony::form_factions(&mut p, none, 1030.0)), "The factions are formed already.");
    let see = |p: &Profile| colony::view(p, &[], 1060.0).unwrap();
    let before = see(&p);
    assert_eq!((&before["tick"], gd::map(&p.state[colony::SECTION]).len(), gd::map(&p.state[factions::SECTION]).len()), (&json!(1), 6, 4));
    colony::catch_up(&mut p, none, 1060.0).unwrap();
    let moved: Vec<Value> = ["june", "kit", "moss"].iter().map(|id| json!(needs(&see(&p), id).1 - needs(&before, id).1)).collect();
    assert!(alike(&json!(moved), &json!([0.9, 0.0, 0.1])), "{moved:?}");
    let (now, w) = (1060.0, none);
    assert!(colony::join_faction(&mut p, w, now, "kit", "nowhere").is_err() && colony::join_faction(&mut p, w, now, "ada", "choir").is_err());
    colony::join_faction(&mut p, w, now, "kit", "tidewater").unwrap();
    assert_eq!(see(&p)["factions"]["members"], json!({"june": "choir", "kit": "tidewater", "moss": "tidewater"}));
    assert!(colony::host_feast(&mut p, w, now, "choir", "choir").is_err() && colony::host_feast(&mut p, w, now, "choir", "nowhere").is_err());
    let left = stock(&see(&p))[0];
    colony::host_feast(&mut p, w, now, "lantern", "choir").unwrap();
    assert_eq!((stock(&see(&p))[0], &see(&p)["factions"]["relations"]["choir|lantern"], rows(&see(&p)["events"]).last().map(|e| s(&e["text"]).to_owned())), (left - 10.0, &json!(5.0), Some("You hosted a truce feast for Static Choir and Lantern Guild.".into())));
    while stock(&see(&p))[0] >= 10.0 { colony::host_feast(&mut p, w, now, "lantern", "choir").unwrap(); }
    assert_eq!(no(colony::host_feast(&mut p, w, now, "lantern", "choir")), "A truce feast needs 10 rations.");
    for (name, motto) in [("", ""), ("  ", ""), (&*"x".repeat(41), ""), ("static choir", ""), ("two\nlines", ""), ("unseen\u{200b}", ""), ("ember", &*"m".repeat(81))] { assert!(colony::found_faction(&mut p, w, now, name, motto).is_err(), "{name:?}"); }
    for name in ["ember ", "glow ", "dusk "] { colony::found_faction(&mut p, w, now, name, "").unwrap(); }
    assert_eq!(no(colony::found_faction(&mut p, w, now, "late", "")), "A colony holds up to 6 factions.");
    let shown = see(&p);
    assert_eq!((rows(&shown["factions"]["list"]).len(), gd::map(&shown["factions"]["relations"]).len()), (6, 15));
    again(&mut p);
    assert!(alike(&see(&p), &shown));
    p.read_only = true;
    assert!(colony::join_faction(&mut p, w, now, "kit", "choir").is_err() && alike(&see(&p), &shown));

    let good = Factions::fresh().value();
    let crew = ["june", "kit", "moss"];
    assert_eq!((Factions::read(&good, &crew), Factions::read(&json!({}), &crew)), (Some(Some(Factions { members: ["june", "kit", "moss"].map(|m| (m.into(), Factions::fresh().of(m).into())).to_vec(), relations: ["lantern|tidewater", "choir|lantern", "choir|tidewater"].map(|k| (k.into(), Factions::fresh().relation(k).unwrap())).to_vec(), ..Factions::fresh() })), Some(None)));
    let edits: [(&str, Value); 14] = [("/version", json!(2)), ("/list", json!([])), ("/list/0/id", json!("other")), ("/list/0/id", json!("f-1234567z")), ("/list/1/id", json!("lantern")), ("/list/1/name", json!("static CHOIR")), ("/list/1/name", json!(" x")), ("/list/1/motto", json!(4)),
        ("/members/june", json!("nowhere")), ("/members", json!({"kit": "lantern", "moss": "choir"})), ("/relations/choir|lantern", json!(101.0)), ("/relations/choir|lantern", json!("1")), ("/relations", json!({"choir|lantern": 0.0})), ("/list/1", json!({"id": "tidewater", "name": "T"}))];
    for (at, v) in edits { let mut bad = good.clone(); *bad.pointer_mut(at).unwrap() = v; assert_eq!(Factions::read(&bad, &crew), None, "{at}"); }
    let mut more = good.clone();
    more["relations"]["lantern|choir"] = json!(0.0);
    assert!(Factions::read(&more, &crew).is_none() && Factions::read(&json!([]), &crew).is_none());
    let mut p = Profile::new();
    p.state.insert(factions::SECTION.into(), good);
    assert_eq!((no(colony::view(&p, w, now)), no(colony::start(&mut p, w, now))), (colony::UNREADABLE.into(), colony::UNREADABLE.into()));

    // Travelers on staff as guests.
    let mut p = Profile::new();
    let ada = staff::hire(&mut p, "Ada", "Kit").unwrap();
    let bo = staff::create(&mut p, "Bo").unwrap();
    assert!(colony::invite(&mut p, w, 5000.0, &ada).is_err());
    colony::start(&mut p, w, 5000.0).unwrap();
    assert_eq!(rows(&colony::view(&p, w, 5000.0).unwrap()["waiting"]).iter().map(|r| s(&r["name"])).collect::<Vec<_>>(), ["Ada", "Bo"]);
    colony::invite(&mut p, w, 5000.0, &ada).unwrap();
    colony::form_factions(&mut p, w, 5000.0).unwrap();
    colony::invite(&mut p, w, 5000.0, &bo).unwrap();
    assert_eq!((&p.state[colony::SECTION]["version"], &p.state[factions::SECTION]["members"]), (&json!(2), &json!({"june": "choir", "kit": "lantern", "moss": "tidewater", ada.clone(): "lantern", bo.clone(): "tidewater"})));
    let nobody = format!("crew-{}", "0".repeat(32));
    for id in [&ada, "june", &nobody, ""] { assert_eq!(no(colony::invite(&mut p, w, 5000.0, id)), colony::NO_GUEST); }
    for id in ["june", &nobody, ""] { assert_eq!(no(colony::see_off(&mut p, w, 5000.0, id)), colony::NOBODY); }
    colony::assign_job(&mut p, w, 5000.0, &ada, "generator").unwrap();
    colony::join_faction(&mut p, w, 5000.0, &ada, "choir").unwrap();
    again(&mut p);
    assert_eq!(colony::catch_up(&mut p, w, 5060.0).unwrap(), (2, 0));
    let v = colony::view(&p, w, 5060.0).unwrap();
    assert_eq!((rows(&v["crew"]).iter().map(|r| s(&r["name"])).collect::<Vec<_>>(), &v["crew"][3]["energy"], &v["crew"][3]["role"]), (vec!["June", "Kit", "Moss", "Ada", "Bo"], &json!(76.0), &json!("Traveler")));
    // Whoever leaves the staff leaves the colony, and is forgotten there with the next change.
    for m in p.state["custom_crew"]["members"].as_array_mut().unwrap() { if m["id"] == *ada { m["active"] = json!(false); } }
    assert_eq!(rows(&colony::view(&p, w, 5060.0).unwrap()["crew"]).len(), 4);
    colony::see_off(&mut p, w, 5060.0, &bo).unwrap();
    assert_eq!((&p.state[colony::SECTION]["version"], gd::map(&p.state[colony::SECTION]["crew"]).len(), gd::map(&p.state[factions::SECTION]["members"]).len()), (&json!(1), 3, 3));
    colony::invite(&mut p, w, 5060.0, &bo).unwrap();
    let good = p.state[colony::SECTION].clone();
    for edit in [|d: &mut Value, _: &str| d["version"] = json!(1), |d: &mut Value, _: &str| d["version"] = json!(3), |d: &mut Value, _: &str| { d["crew"].as_object_mut().unwrap().shift_remove("kit"); }, |d: &mut Value, bo: &str| d["crew"]["nova"] = d["crew"][bo].clone(), |d: &mut Value, bo: &str| { d["crew"][bo].as_object_mut().unwrap().shift_remove("mood"); }] {
        let mut bad = good.clone();
        edit(&mut bad, &bo);
        p.state.insert(colony::SECTION.into(), bad);
        assert_eq!(no(colony::view(&p, w, 5060.0)), colony::UNREADABLE);
    }
    p.state.insert(colony::SECTION.into(), good);
    p.state.insert("custom_crew".into(), json!({"version": 9}));
    assert_eq!(no(colony::view(&p, w, 5060.0)), colony::UNREADABLE);
}

/// crew_life_smoke.gd
#[test]
fn the_story_around_the_crew_agrees_with_the_desktop() {
    let d = shared("crew-life");
    assert_eq!((gd::map(&d["doing"]).len(), rows(&d["scenes"]).len(), rows(&d["walks"]).len(), rows(&d["full"]).len()), (7, 56, 10, 64));
    for (name, hours) in gd::map(&d["doing"]) { for hour in 0..24 { assert_eq!(life::doing(name, hour), s(&hours[hour as usize]), "{name} at {hour}"); } }
    let one = |id: &Value| rows(&d["crew"]).iter().find(|c| c["id"] == *id).unwrap();
    for case in rows(&d["scenes"]) { assert_eq!(life::scene(one(&case[0]), one(&case[1])), case[2], "{} and {}", case[0], case[1]); }
    let short = |bonds: &[Value]| json!(bonds.iter().map(|r| json!([r["a"], r["b"], r["scene"], r["decoration"], r["bench"]])).collect::<Vec<_>>());
    for walk in rows(&d["walks"]) {
        let (mut bonds, mut want) = (vec![], json!([]));
        for step in rows(walk) {
            let came = life::act(&bonds, &step[0]);
            assert_eq!(json!(came.as_ref().err().map(|e| &e.0)), step[1], "{}", step[0]);
            if !step[2].is_null() { want = step[2].clone(); }
            if let Ok(next) = came { bonds = next; }
            assert_eq!(short(&bonds), want);
        }
    }
    let mut many = vec![];
    for step in rows(&d["full"]) { let came = life::act(&many, &step[0]); assert_eq!(json!(came.as_ref().err().map(|e| &e.0)), step[1]); if let Ok(next) = came { many = next; } assert_eq!(many.len() as i64, n(&step[2])); }

    let (mut p, mut w) = office();
    let now = life::view(&p, &w, 9).unwrap();
    assert_eq!((rows(&now["crew"]).iter().map(|r| s(&r["name"])).collect::<Vec<_>>(), &now["unknown"], p.state.contains_key(life::SECTION)), (vec!["June", "Kit", "Moss"], &json!(0), false));
    for wrong in [json!({"do": "offer", "a": "june", "b": "nobody"}), json!({"do": "offer", "a": "june"}), json!({"do": "offer", "a": "june", "b": 4}), json!({"do": "offer", "a": "june", "b": "june"})] { assert_eq!(no(life::choose(&mut p, &wrong)), life::NOBODY); }
    assert_eq!(no(life::choose(&mut p, &json!({"do": "choose", "a": "june", "b": "kit", "part": "scene", "to": "watched"}))), life::NOTHING);
    life::choose(&mut p, &json!({"do": "offer", "a": "moss", "b": "june"})).unwrap();
    life::choose(&mut p, &json!({"do": "choose", "a": "june", "b": "moss", "part": "bench", "to": "held"})).unwrap();
    let now = life::view(&p, &w, 23).unwrap();
    assert_eq!((&now["bonds"][0]["names"], &now["bonds"][0]["bench"], &now["bonds"][0]["story"]["title"]), (&json!("June and Moss"), &json!("held"), &json!("Night flowers on the sill")));
    p.read_only = true;
    assert!(life::choose(&mut p, &json!({"do": "forget", "a": "june", "b": "moss"})).is_err() && rows(&life::view(&p, &w, 9).unwrap()["bonds"]).len() == 1);
    p.read_only = false;
    let task = w.add(&mut p, "Check the sample", "fixture", "Kit", "", 0, &json!({}), NOW).unwrap();
    let now = life::view(&p, &w, 9).unwrap();
    assert!(!now["crew"][1]["job"].is_null() && now["crew"][0]["job"].is_null());
    w.cancel(&mut p, task, NOW).unwrap();
    assert!(life::view(&p, &w, 9).unwrap()["crew"][1]["job"].is_null());
    let wren = staff::hire(&mut p, "Wren", "June").unwrap();
    life::choose(&mut p, &json!({"do": "offer", "a": wren, "b": "june"})).unwrap();
    let now = life::view(&p, &w, 9).unwrap();
    assert_eq!((&now["crew"][3]["doing"], rows(&now["bonds"]).len()), (&json!("At home, having breakfast"), 2));
    let revision = s(&staff::members(&p)[0]["revision"]).to_owned();
    let fired = staff::employment_change(&p, &wren, &revision).unwrap();
    p.set_values(fired).unwrap();
    let now = life::view(&p, &w, 9).unwrap();
    assert_eq!((rows(&now["bonds"]).len(), &now["unknown"], rows(&now["crew"]).len()), (1, &json!(1), 3));
    assert_eq!(no(life::choose(&mut p, &json!({"do": "offer", "a": wren, "b": "kit"}))), life::NOBODY);
    life::choose(&mut p, &json!({"do": "forget", "a": wren, "b": "june"})).unwrap();
    let good = p.state[life::SECTION].clone();
    for edit in [|v: &mut Value| v["more"] = json!(1), |v: &mut Value| v["bonds"] = json!({}), |v: &mut Value| { v["bonds"][0].as_object_mut().unwrap().shift_remove("bench"); }, |v: &mut Value| v["bonds"][0]["scene"] = json!("placed"), |v: &mut Value| v["bonds"][0]["a"] = json!("zed"), |v: &mut Value| v["bonds"][0]["b"] = json!(3), |v: &mut Value| { let r = v["bonds"][0].clone(); v["bonds"].as_array_mut().unwrap().push(r); }, |v: &mut Value| v["bonds"][0]["more"] = json!(1)] {
        let mut bad = good.clone();
        edit(&mut bad);
        p.state.insert(life::SECTION.into(), bad);
        assert_eq!((no(life::view(&p, &w, 9)), no(life::choose(&mut p, &json!({"do": "offer", "a": "june", "b": "kit"})))), (life::UNREADABLE.into(), life::UNREADABLE.into()));
    }
}

/// casebook_smoke.gd
#[test]
fn the_missing_platform_agrees_with_the_desktop() {
    let d = shared("casebook");
    assert_eq!((rows(&d["states"]).len(), rows(&d["inputs"]).len()), (130, 36));
    let row = |listed: &Value| casebook::read(&Value::Object(CASE.iter().enumerate().map(|(i, k)| ((*k).to_owned(), listed[i].clone())).collect())).expect("a state");
    let said = |i: &Value| &d["said"][n(i) as usize];
    for state in rows(&d["states"]) {
        let now = row(&state["row"]);
        let shown: Vec<Value> = casebook::open(&now).iter().map(|m| json!([m["at"], m["lead"], m["label"], m["prompt"], m["options"].as_array().map(|o| o.iter().map(|o| o["id"].clone()).collect::<Vec<_>>())])).collect();
        let want: Vec<Value> = rows(&state["now"]).iter().map(|m| json!([m[0], m[1], said(&m[2]), said(&m[3]), m[4]])).collect();
        assert_eq!(shown, want, "{}", state["row"]);
        for (input, gives) in rows(&d["inputs"]).iter().zip(rows(&state["gives"])) {
            let (next, told) = casebook::step(&now, input).unwrap_or_else(|e| (now.clone(), e.0));
            assert!(told == s(said(&gives[0])) && next == row(&d["states"][n(&gives[1]) as usize]["row"]), "{}, {input}: {told}", state["row"]);
        }
    }
    let start = casebook::untouched();
    assert_eq!(casebook::read(&start), Some(start.clone()));
    for (k, v) in [("ticket", json!("lost")), ("lead_where", json!(5)), ("lead_when", json!(-1)), ("lead_how", json!(1.5)), ("lead_how", json!("1")), ("rode", json!(2)), ("rode", json!(true)), ("ending", json!("fire")), ("ending", json!(3)), ("shelved", Value::Null), ("more", json!(1))] {
        let mut bad = start.clone();
        bad[k] = v;
        assert_eq!(casebook::read(&bad), None, "{k}");
    }
    let mut p = Profile::new();
    assert_eq!(casebook::row(&p), Some(start));
    assert!(casebook::act(&mut p, &json!({"do": "act", "at": "nexus"})).is_err() && casebook::act(&mut p, &json!({"do": "reopen"})).is_ok() && !p.state.contains_key(casebook::SECTION));
    casebook::act(&mut p, &json!({"do": "act", "at": "hypernet"})).unwrap();
    again(&mut p);
    assert_eq!(casebook::row(&p).unwrap()["ticket"], "taken");
    assert_eq!(casebook::scene().len(), 6);
}

/// wings_smoke.gd
#[test]
fn generated_wings_and_their_nooks() {
    let d = shared("wings");
    assert!(rows(&d["wings"]).len() >= 40);
    for w in rows(&d["wings"]) { let deck = wings::chunk(n(&w["cx"]), n(&w["cy"]), s(&w["seed"])).unwrap(); assert_eq!((&deck["rows"], &deck["district"]), (&w["rows"], &w["district"]), "{w}"); }
    let here = |x, y| wings::chunk(x, y, wings::SEED);
    for (x, y) in [(0, 0), (1, 0), (-3, 7), (4096, 4096), (4096, -4096)] {
        let deck = here(x, y).unwrap();
        let open = rows(&deck["rows"]).iter().map(|r| s(r).matches('1').count()).sum::<usize>();
        assert!(deck["rows"][3] == "1111111" && deck["rows"][0] == "0001000" && deck["open"] == open && (13..=33).contains(&open));
    }
    assert_eq!((&here(1, 0).unwrap()["name"], &here(1, 0).unwrap()["theme"]["wall"]), (&json!("Server Annex"), &json!("#24364a")));
    assert!(here(4097, 0).is_none() && here(0, -4097).is_none() && here(i64::MAX, 0).is_none());
    for seed in ["", "a\"b", "caf\u{e9}", &"x".repeat(81)] { assert!(wings::chunk(1, 0, seed).is_none()); }
    assert!(wings::chunk(1, 0, &"x".repeat(80)).is_some());
    assert!([(0, 0), (0, -1), (-1, 1), (4096, -4096), (-4096, 4096)].iter().all(|(x, y)| wings::exists(*x, *y)) && ![(-1, 0), (-1, -1), (4097, 0), (0, 4097)].iter().any(|(x, y)| wings::exists(*x, *y)));
    assert!(wings::in_hood(-2, 1) && wings::in_hood(-1, 2) && !wings::in_hood(0, 1) && !wings::in_hood(-3, 1) && !wings::in_hood(-1, 3));

    let mut p = Profile::new();
    let hub = wings::view(&p, 0, 0).unwrap();
    assert_eq!((&hub["walks"], &hub["item"], &hub["hub"]), (&json!(["north", "east", "south"]), &json!("empty"), &json!(true)));
    let hood = wings::view(&p, -1, 1).unwrap();
    assert!(hood["hood"] == true && hood.get("rows").is_none() && hood["walks"] == json!(["east", "south", "west"]));
    assert_eq!(no(wings::view(&p, -1, 0)), wings::NO_WING);
    for (x, y, item, said) in [(1, 0, "couch", wings::NOT_LISTED), (0, 0, "plant", wings::HUB), (-1, 0, "plant", wings::NO_WING), (4097, 0, "plant", wings::NO_WING), (-1, 1, "plant", wings::HOOD)] { assert_eq!(no(wings::furnish(&mut p, x, y, item)), said); }
    assert!(!wings::furnish(&mut p, 1, 0, "empty").unwrap() && p.saved().is_none());
    p.read_only = true;
    assert!(wings::furnish(&mut p, 1, 0, "plant").is_err() && wings::view(&p, 1, 0).unwrap()["item"] == "empty");
    p.read_only = false;
    assert!(wings::furnish(&mut p, 1, 0, "plant").unwrap());
    again(&mut p);
    assert!(wings::view(&p, 1, 0).unwrap()["item"] == "plant" && !wings::furnish(&mut p, 1, 0, "plant").unwrap() && wings::furnish(&mut p, 1, 0, "lamp").unwrap() && wings::furnish(&mut p, -3, 7, "terminal").unwrap());
    assert_eq!(p.state[wings::SECTION]["seeds"], json!({"after-hours": {"1,0": "lamp", "-3,7": "terminal"}}));
    assert!(wings::furnish(&mut p, 1, 0, "empty").unwrap() && wings::furnish(&mut p, -3, 7, "empty").unwrap() && p.state[wings::SECTION]["seeds"] == json!({}));
    // At most 256 furnished nooks in the world, counting seeds this build does not draw.
    let many = |from: i64, to: i64, y: i64| Value::Object((from..to).map(|x| (format!("{x},{y}"), json!("sofa"))).collect());
    p.set_value(wings::SECTION, "", json!({"version": 1, "seeds": {"rain": many(1, 256, 0), "after-hours": {"1,0": "plant"}}})).unwrap();
    assert_eq!((&wings::view(&p, 2, 0).unwrap()["total"], no(wings::furnish(&mut p, 2, 0, "sofa"))), (&json!(256), wings::FULL.into()));
    assert!(wings::furnish(&mut p, 1, 0, "lamp").unwrap() && wings::furnish(&mut p, 1, 0, "empty").unwrap() && wings::furnish(&mut p, 2, 0, "sofa").unwrap());
    let nook = |k: &str, v: Value| json!({"version": 1, "seeds": {"after-hours": {k: v}}});
    let mut broken = vec![json!({"version": 2, "seeds": {}}), json!({"version": 1}), json!({"version": 1, "seeds": []}), json!({"version": 1, "seeds": {}, "undo": {}}), json!({"version": "1", "seeds": {}}), json!({"version": 1, "seeds": {"after-hours": {}}}), json!({"version": 1, "seeds": {"after-hours": []}}),
        json!({"version": 1, "seeds": {"a\"b": {"1,0": "plant"}}}), json!({"version": 1, "seeds": {"": {"1,0": "plant"}}}), json!({"version": 1, "seeds": {"rain": many(0, 257, 1)}})];
    broken.extend(["0,0", "-1,0", "-1,1", "01,0", "1, 0", "1,0,0", "1", "east", "4097,0", "+1,0", "1.0,0"].map(|k| nook(k, json!("plant"))));
    broken.extend([json!("empty"), json!("couch"), json!(""), json!(3.0), Value::Null, json!({"item": "plant"})].map(|v| nook("1,0", v)));
    for bad in broken { p.state.insert(wings::SECTION.into(), bad.clone()); assert_eq!((no(wings::view(&p, 1, 0)), no(wings::furnish(&mut p, 1, 0, "lamp")), &p.state[wings::SECTION]), (wings::UNREADABLE.into(), wings::UNREADABLE.into(), &bad)); }

    // Whole blocks of nooks, step by step, as the desktop's own store changes them.
    let d = shared("bulk");
    assert!(rows(&d["walks"]).len() == 3 && rows(&d["walks"][2]).len() == 21);
    for walk in rows(&d["walks"]) {
        let mut p = Profile::new();
        for (i, step) in rows(walk).iter().enumerate() {
            let at = |v: &Value| (n(&v[0]), n(&v[1]));
            let came = match s(&step[0]) {
                "set" => wings::furnish(&mut p, at(&step[1]).0, at(&step[1]).1, s(&step[2])).map(|_| (None, None)),
                "many" => wings::furnish_many(&mut p, &rows(&step[1]).iter().map(at).collect::<Vec<_>>(), s(&step[2])).map(|c| (Some(c), None)),
                "clear" => wings::clear(&mut p).map(|c| (Some(c), None)),
                _ => wings::undo(&mut p).map(|(c, n)| (Some(c), Some(n))),
            };
            assert_eq!(json!(came.as_ref().err().map(|e| &e.0)), step[3], "step {i}");
            if !step[4].is_null() {
                let (changes, skipped) = came.unwrap();
                let mut list: Vec<Value> = changes.unwrap().iter().map(|(k, v)| json!([k, v[1]])).collect();
                list.sort_by(|a, b| s(&a[0]).cmp(s(&b[0])));
                assert_eq!((json!(list), json!(skipped)), (step[4].clone(), step[5].clone()), "step {i}");
            }
            let now = wings::view(&p, 1, 0).unwrap();
            assert_eq!(json!([now["furnished"], now["total"], wings::undoable(&p)]), step[6], "step {i}");
        }
    }
    assert_eq!((wings::around(1, 1, 1), wings::around(4096, 4096, 1).len()), (vec![(1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (0, 2), (1, 2), (2, 2)], 4));
    let mut p = Profile::new();
    wings::furnish_many(&mut p, &[(1, 0), (2, 0)], "plant").unwrap();
    again(&mut p);
    assert_eq!(wings::undoable(&p), 2);
    for bad in [json!({"seed": "after-hours"}), json!({"seed": "rain", "nooks": {"1,0": ["empty", "plant"]}}), json!({"seed": "after-hours", "nooks": {}}), json!({"seed": "after-hours", "nooks": {"0,0": ["empty", "plant"]}}), json!({"seed": "after-hours", "nooks": {"1,0": ["plant", "plant"]}}), json!({"seed": "after-hours", "nooks": {"1,0": ["empty"]}}), json!({"seed": "after-hours", "nooks": {"1,0": "plant"}}), json!([])] {
        p.state.insert(wings::BULK.into(), bad);
        assert_eq!((no(wings::undo(&mut p)), no(wings::clear(&mut p)), wings::undoable(&p)), (wings::UNREADABLE.into(), wings::UNREADABLE.into(), 0));
    }
    p.state.insert(wings::BULK.into(), json!({}));
    assert_eq!((no(wings::undo(&mut p)), wings::clear(&mut p).unwrap().len(), wings::undoable(&p)), (wings::NO_UNDO.into(), 2, 2));

    // The four parts of the Crew Neighborhood put together are the plan of this edition's own file.
    let plan = js::parse(&std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../godot/data/neighborhood.json")).unwrap()).unwrap();
    let part = |x, y| wings::neighborhood(x, y).unwrap();
    let mut homes = vec![];
    for cy in [1, 2] { for y in 0..7 { assert_eq!(format!("{}{}", s(&part(-2, cy)["rows"][y]), s(&part(-1, cy)["rows"][y])), s(&plan["plan"][(cy as usize - 1) * 7 + y])); } for x in [-2, -1] { homes.extend(rows(&part(x, cy)["homes"]).iter().map(n)); } }
    homes.sort();
    assert_eq!((homes, &part(-2, 1)["homes"]), ((0..12).collect(), &json!([0, 1, 4])));
    assert_eq!((&part(-2, 1)["places"], &part(-1, 1)["places"]), (&json!(["Night Owl Café", "Garden plot (hydroponics job)", "Fountain"]), &json!(["Garden plot (hydroponics job)", "Library (archive job)", "Workshop (workshop job)", "Power shed (generator job)", "Fountain"])));
    for (k, v) in gd::map(&plan["theme"]) { assert_eq!(&part(-2, 1)["theme"][k], v); }
}

/// building_smoke.gd: _parity, _store
#[test]
fn one_building_stands_in_a_wing() {
    let d = shared("building");
    assert_eq!((rows(&d["steps"]).len(), gd::map(&d["wings"]).len()), (288, 64));
    assert_eq!((Value::Object(buildings::KINDS.iter().map(|k| (k.0.into(), json!(k.1))).collect()), json!(buildings::ELSEWHERE)), (d["labels"].clone(), d["elsewhere"].clone()));
    let mut p = Profile::new();
    for step in rows(&d["steps"]) {
        let (x, y) = (n(&step[1]), n(&step[2]));
        let came = if step[0] == "build" { buildings::build(&mut p, x, y, s(&step[3])) } else { buildings::demolish(&mut p, x, y) };
        assert_eq!((json!(came.err().map(|e| e.0)), buildings::view(&p, x, y).unwrap().1 as i64), (step[4].clone(), n(&step[5])), "{step}");
    }
    assert_eq!(p.state[buildings::SECTION], json!({"seed": d["seed"], "wings": d["wings"]}));
    let mut p = Profile::new();
    assert!(buildings::build(&mut p, 0, 0, "commons").is_err() && buildings::demolish(&mut p, 1, 0).is_err() && !p.state.contains_key(buildings::SECTION));
    buildings::build(&mut p, 1, 0, "server_room").unwrap();
    again(&mut p);
    assert_eq!(buildings::view(&p, 1, 0).unwrap(), ("server_room".into(), 1));
    p.read_only = true;
    assert!(buildings::demolish(&mut p, 1, 0).is_err() && buildings::view(&p, 1, 0).unwrap().1 == 1);
    p.read_only = false;
    let good = p.state[buildings::SECTION].clone();
    for (k, v) in [("more", json!(1)), ("seed", json!("moonbean")), ("seed", json!(1)), ("wings", json!([])), ("wings", json!({"1,0": "project_lab"})), ("wings", json!({"1,0": 3})), ("wings", json!({"0,0": "commons"})), ("wings", json!({"-1,1": "commons"})), ("wings", json!({"01,0": "commons"})), ("wings", Value::Object((2..67).map(|x| (format!("{x},0"), json!("commons"))).collect()))] {
        let mut bad = good.clone();
        bad[k] = v;
        p.state.insert(buildings::SECTION.into(), bad);
        assert_eq!((no(buildings::view(&p, 1, 0)), no(buildings::build(&mut p, 3, 0, "commons")), no(buildings::demolish(&mut p, 1, 0))), (buildings::UNREADABLE.into(), buildings::UNREADABLE.into(), buildings::UNREADABLE.into()));
    }
}

/// research_smoke.gd: _evidence, _store
#[test]
fn the_research_lab_finds_what_the_desktop_finds() {
    let d = shared("research");
    let mut p = Profile::new();
    let programs = research::view(&p).unwrap();
    assert_eq!(programs.iter().map(|x| s(&x["id"])).collect::<Vec<_>>(), gd::map(&d["programs"]).keys().collect::<Vec<_>>());
    for x in &programs {
        let mut found = research::evidence(s(&x["id"]));
        found["title"] = x["title"].clone();
        found["artifact"] = x["artifact"].clone();
        assert_eq!(found, d["programs"][s(&x["id"])], "{}", x["id"]);
    }
    let of = |p: &Profile, id: &str| research::view(p).unwrap().into_iter().find(|x| x["id"] == id).unwrap();
    assert!(research::run(&mut p, "weather").is_err() && research::keep(&mut p, "crew", "").is_err() && research::discard(&mut p, "crew", "").is_err() && research::roll_back(&mut p, "crew", "").is_err() && p.saved().is_none());
    research::run(&mut p, "crew").unwrap();
    let first = s(&of(&p, "crew")["report"]["id"]).to_owned();
    research::run(&mut p, "crew").unwrap();
    let second = s(&of(&p, "crew")["report"]["id"]).to_owned();
    assert_eq!(no(research::keep(&mut p, "crew", &first)), research::CHANGED);
    research::keep(&mut p, "crew", &second).unwrap();
    research::run(&mut p, "crew").unwrap();
    let third = s(&of(&p, "crew")["report"]["id"]).to_owned();
    assert!(of(&p, "crew")["kept"]["id"] == *second && research::roll_back(&mut p, "crew", &third).is_err() && research::discard(&mut p, "crew", &second).is_err());
    research::discard(&mut p, "crew", &third).unwrap();
    again(&mut p);
    let now = of(&p, "crew");
    assert_eq!((&now["report"], &now["kept"]["id"], &now["kept"]["variant_passed"]), (&json!({}), &json!(second), &json!(5)));
    research::roll_back(&mut p, "crew", &second).unwrap();
    assert_eq!(p.state[research::SECTION], json!({}));
    research::run(&mut p, "transit").unwrap();
    assert_eq!(research::shortcut(&p, "botanical"), "");
    let made = s(&of(&p, "transit")["report"]["id"]).to_owned();
    research::keep(&mut p, "transit", &made).unwrap();
    assert_eq!(["botanical", "hypernet", "mall"].map(|x| research::shortcut(&p, x)), ["hypernet", "botanical", ""]);
    let good = json!({"id": "0123456789abcdef", "version": 1});
    for wrong in [json!([]), json!({"weather": {"kept": good}}), json!({"crew": {}}), json!({"crew": []}), json!({"crew": {"kept": good, "also": good}}), json!({"crew": {"kept": {"id": "0123456789abcdef"}}}), json!({"crew": {"kept": {"id": "0123456789abcdef", "version": 2}}}), json!({"crew": {"kept": {"id": "short", "version": 1}}}), json!({"crew": {"kept": {"id": "0123456789abcdeg", "version": 1}}}), json!({"crew": {"kept": {"id": 7, "version": 1}}})] {
        p.state.insert(research::SECTION.into(), wrong);
        assert_eq!((no(research::view(&p)), no(research::run(&mut p, "crew"))), (research::UNREADABLE.into(), research::UNREADABLE.into()));
    }
}
