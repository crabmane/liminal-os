//! What editions/godot-3d/smoke_*.gd and smoke-*.py assert of the rules in `freight`, `core_snapshot`,
//! `preview_note`, `traveler` and `city_gen`, written out by hand, with the city's shared fixtures.
use liminal_base::{json, js, Res, Value};
use liminal_worlds::{city_gen, core_snapshot as report, freight::{Flight, LIMIT, PADS, TOUCHDOWN}, preview_note::Note, traveler::{self, Entry, Kept}};
use std::path::PathBuf;

const TICK: f64 = 1.0 / 60.0;
fn no<T: std::fmt::Debug>(r: Res<T>) -> String { r.expect_err("a refusal").0 }
fn fixture(name: &str) -> Value { js::parse(&std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../../test/fixtures/city").join(name)).unwrap()).unwrap() }
struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self { let p = std::env::temp_dir().join(format!("liminal-preview-{name}-{}", std::process::id())); std::fs::create_dir_all(&p).unwrap(); Self(p) }
    fn put(&self, name: &str, bytes: impl AsRef<[u8]>) -> String { let p = self.0.join(name); std::fs::write(&p, bytes).unwrap(); self.at(name) }
    fn at(&self, name: &str) -> String { self.0.join(name).to_str().unwrap().replace('\\', "/") }
}
impl Drop for Folder { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

// smoke_atrium.gd
#[test] fn a_cargo_ride() {
    let mut f = Flight::new();
    f.fly([0.0, 0.0, -1.0], 0.1);
    assert!(!f.airborne && f.elapsed == 0.0, "moved before lift");
    for _ in 0..60 { f.fly([0.0, 1.0, 0.0], TICK); }
    assert!(f.airborne && f.at[1] > 4.0);
    f.pause();
    let hold = f.clone();
    f.fly([-1.0, 0.0, 0.0], 0.1);
    f.steer([-1.0, 0.0, 0.0], 0.1);
    f.assist();
    assert_eq!((&f, f.guidance()), (&hold, "Paused. Tab to resume.".into()));
    f.pause();
    for _ in 0..300 { f.fly([-1.0, 0.0, 0.0], TICK); }
    for _ in 0..120 { f.fly([0.0, -1.0, 0.0], TICK); }
    assert!(f64::from(f.at[0]) == -LIMIT && f.stop == 1 && f.airborne, "landed off the pad, or left the sky");

    let mut f = Flight::new();
    assert_eq!((f.readout(), f.guidance()), ("ROOFLINE EXPRESS   /   SIMULATION      0 / 4     0.0 s".into(), "MANUAL  Print works · 39.4 m away · height -0.0 m\nLand slowly on amber. White is your shuttle.".into()));
    for leg in 0..4 {
        assert_eq!(f.loaded(), leg < 3);
        f.assist();
        assert!(f.guidance().starts_with("ASSIST"));
        for _ in 0..900 { f.fly([0.0; 3], TICK); if !f.airborne { break; } }
        assert!(f.stop == leg + 2 && !f.airborne && !f.assisted, "the pilot missed pad {leg}");
        let pad = PADS[(leg + 1) % 4];
        assert!((f.at[0] - pad[0]).hypot(f.at[2] - pad[2]) < 4.2 && f.at[1] == TOUCHDOWN as f32);
    }
    assert!(f.finished && f.elapsed > 0.0 && f.readout().contains("4 / 4") && f.guidance() == "Route complete. R to fly again.");
    let over = f.clone();
    f.assist();
    f.fly([0.0, 1.0, 0.0], TICK);
    assert_eq!(f, over);

    // A key takes the shuttle back from the assist.
    let mut f = Flight::new();
    f.assist();
    f.steer([0.0; 3], TICK);
    assert!(f.assisted && f.airborne);
    f.steer([1.0, 0.0, 0.0], TICK);
    assert!(!f.assisted);
}

// smoke-core-snapshot.py
#[test] fn a_report_that_a_runtime_wrote() {
    let tasks = json!({"queued": 1, "running": 0, "waiting": 0, "done": 0, "failed": 0, "cancelled": 0, "other": 0});
    let sum = |edition: &str| json!({"version": 1, "operation": "core_summary", "edition": edition, "available": true, "dispatch_paused": false, "tasks": tasks});
    let trace = json!({"version": 1, "operation": "task_trace", "edition": "electron", "available": true, "state": "queued", "recent": ["queued"]});
    let ask = |v: &Value| report::from_bytes(v.to_string().as_bytes());
    let said = |v: &Value| report::describe(&ask(v).unwrap(), "");
    assert_eq!(said(&sum("godot")), "Godot 2D • imported snapshot (not live)\nDispatch was not paused.\nQueued 1 · Running 0 · Waiting 0\nDone 0 · Failed 0 · Cancelled 0 · Other 0");
    assert_eq!(said(&trace), "Electron • imported snapshot (not live)\nTask state at capture: queued\nRecent: queued");
    assert!(report::describe(&sum("electron"), "10:20").starts_with("Electron • retrieved at 10:20 (manual refresh)\n"));
    assert_eq!(said(&json!({"version": 1, "operation": "core_summary", "edition": "godot", "available": false, "dispatch_paused": null, "tasks": null})), "Godot 2D • imported snapshot (not live)\nSource reported unavailable. No counts or states inferred.");
    let with = |v: &Value, k: &str, x: Value| { let mut v = v.clone(); v[k] = x; v };
    let count = |k: &str, x: Value| { let mut v = sum("electron"); v["tasks"][k] = x; v };
    assert!(said(&with(&trace, "recent", json!([]))).ends_with("Recent: No recorded transitions.") && said(&with(&trace, "recent", json!(["queued", "done"]))).ends_with("queued → done"));
    let s = sum("electron");
    for bad in [with(&s, "version", json!(2)), with(&s, "secret", json!("fake")), count("running", json!(-1)), count("done", json!(0.5)), count("done", json!(true)), count("done", json!(1000000001)), count("more", json!(1)),
        with(&trace, "state", json!("invented")), with(&trace, "recent", json!(vec!["queued"; 17])), with(&trace, "available", json!(false)), with(&s, "available", json!(false)), with(&s, "available", json!(1)), json!({"version": 1}), json!(["not a report"]), with(&s, "edition", json!([])), with(&s, "version", json!(true))] {
        assert_eq!(no(ask(&bad)), report::REFUSED, "{bad}");
    }
    let whole = s.to_string();
    assert_eq!((no(report::from_bytes("x".repeat(5000).as_bytes())), no(report::from_bytes(format!("\u{feff}{whole}").as_bytes())), no(report::from_bytes(format!("{whole}\0").as_bytes()))), ("Report exceeds 4 KiB.".into(), report::REFUSED.into(), report::REFUSED.into()));

    let dir = Folder::new("report");
    let good = dir.put("report.JSON", &whole);
    assert_eq!(report::read_file(&good).unwrap()["tasks"]["queued"], 1.0);
    assert_eq!(std::fs::read_to_string(&good).unwrap(), whole);
    for path in ["report.json".into(), dir.put(".report.json", &whole), dir.put("report.txt", &whole), "user://report.json".into()] { assert_eq!(no(report::read_file(&path)), "Choose a non-hidden local JSON report."); }
    std::fs::create_dir(dir.0.join("folder.json")).unwrap();
    let not_one = "Choose the report itself, not a link or folder.";
    assert_eq!((no(report::read_file(&dir.at("folder.json"))), no(report::read_file(&dir.at("missing.json")))), (not_one.into(), not_one.into()));
    #[cfg(unix)] { std::os::unix::fs::symlink(&good, dir.0.join("link.json")).unwrap(); assert_eq!(no(report::read_file(&dir.at("link.json"))), not_one); }
    assert_eq!(no(report::read_file(&dir.put("large.json", "x".repeat(5000)))), "Report exceeds 4 KiB.");
}

// smoke.gd and smoke_atrium.gd
#[test] fn the_note_is_saved_only_when_asked() {
    let mut n = Note::open(None);
    assert!(n.editable() && n.text.is_empty() && !n.draft() && n.status() == "No unsaved changes.");
    n.text = "Offline test notebook.".into();
    assert!(n.draft() && n.status() == "Unsaved draft. Kept until you quit.");
    assert_eq!(n.save().unwrap(), "Offline test notebook.");
    assert!(!n.draft());
    n.text = "x".repeat(8193);
    assert_eq!(no(n.save().map(String::from)), "Note exceeds 8 KiB. Nothing saved.");
    assert!(n.draft());
    n.text = "é".repeat(4096);
    assert_eq!(n.save().unwrap().len(), 8192);
    assert_eq!(Note::open(Some(b"\xef\xbb\xbfRevised")).text, "Revised");
    let mut n = Note::open(Some(&[b'x'; 8193]));
    n.text = "anything".into();
    assert!(!n.editable() && !n.draft());
    assert_eq!(no(n.save().map(String::from)), "Cannot read the note. Saving disabled.");
    assert!(Note::open(Some(&[b'x'; 8192])).editable());
}

// smoke-traveler.py
const ADA: &str = "0a1b2c3d-1111-4222-8333-0123456789ab";
const BO: &str = "ffffffff-1111-4222-8333-0123456789ab";
fn crew() -> Value { json!({"format": "liminal-identity/1", "edition": "electron", "exportedAt": "2026-12-30T12:00:00.000Z", "identities": [{"id": ADA, "name": "Ada", "profession": "Cartographer"}, {"id": BO, "name": "Bo Li", "profession": "Engineer"}]}) }
#[test] fn who_a_crew_file_names() {
    let dir = Folder::new("crew");
    let text = crew().to_string();
    let path = dir.put("crew.json", &text);
    let named: Vec<String> = traveler::read_file(&path).unwrap().iter().map(Entry::listed).collect();
    assert_eq!(named, ["Ada (Cartographer)", "Bo Li (Engineer)"]);

    let hidden = "Choose one non-hidden file.";
    let not_text = "Choose a nonempty UTF-8 text file.";
    let of_file = |p: &str| no(traveler::read_file(p));
    assert_eq!(of_file(&dir.put("crew.txt", &text)), "Choose a crew file (.json).");
    assert_eq!((of_file(&dir.put(".crew.json", &text)), of_file("files/crew.json")), (hidden.into(), hidden.into()));
    assert_eq!(of_file(&dir.at("missing.json")), "This file could not be opened.");
    #[cfg(unix)] { std::os::unix::fs::symlink(&path, dir.0.join("link.json")).unwrap(); assert_eq!(of_file(&dir.at("link.json")), "This is a link to another file. Choose the file itself."); }
    assert_eq!(of_file(&dir.put("large.json", format!("{text}{}", " ".repeat(8193 - text.len())))), "This file is larger than the 8 KiB limit.");
    let latin: Vec<u8> = text.replace("Ada", "Ad\u{e9}").chars().map(|c| c as u8).collect();
    for bytes in [format!("{text}\0").into_bytes(), text.replace("Ada", "A\0a").into_bytes(), latin, b" \n".to_vec(), format!("\u{feff}{text}").into_bytes()] { assert_eq!(no(traveler::read(&bytes)), not_text); }

    let changed = |edit: &dyn Fn(&mut Value)| { let mut v = crew(); edit(&mut v); traveler::read(v.to_string().as_bytes()) };
    let row = |k: &str, x: Value| changed(&|v| v["identities"][0][k] = x.clone());
    let of = |k: &str, x: Value| changed(&|v| v[k] = x.clone());
    let many = |n: usize| json!((0..n).map(|i| json!({"id": format!("{i:08x}-0000-4000-8000-000000000000"), "name": "é".repeat(32), "profession": "C".repeat(40)})).collect::<Vec<_>>());
    for r in [traveler::read(b"Ada, Bo Li"), traveler::read(b"[]"), of("format", json!("liminal-identity/2")), of("format", json!(1)), of("edition", json!("browser")), of("permissions", json!({})), of("exportedAt", json!("yesterday, some time ago")), of("identities", json!({"0": {}})),
        changed(&|v| { v.as_object_mut().unwrap().remove("exportedAt"); })] { assert_eq!(no(r), traveler::REFUSED); }
    assert_eq!((no(of("identities", json!([]))), no(of("identities", many(17)))), ("This crew file names nobody.".into(), "This crew file names more than 16 identities.".into()));
    assert_eq!(of("identities", many(16)).unwrap().len(), 16);
    for r in [of("identities", json!(["Ada"])), row("provider", json!("ollama")), row("name", json!(7)), row("id", json!(7)), row("profession", json!(7)), of("edition", json!("godot")), changed(&|v| { v["identities"][0].as_object_mut().unwrap().remove("profession"); })] { assert_eq!(no(r), "This crew file contains an invalid entry."); }
    for id in [format!("A{}", &ADA[1..]), format!("crew-{}", ADA.replace('-', "")), format!("{}-", ADA.replacen('-', "", 1)), format!("{ADA}0"), ADA[..35].into(), format!("g{}", &ADA[1..]), BO.into()] { assert_eq!(no(row("id", json!(id))), "This crew file contains an identity whose ID cannot be used here."); }
    for name in ["", "Ada\nJune", "Ada\u{7f}June", "Ada\u{2028}June", "Ada\u{202e}June", "Ada\u{2066}June", " Ada", &"A".repeat(65), &"é".repeat(33)] { assert_eq!(no(row("name", json!(name))), "This crew file contains a name this edition cannot hold: one line, up to 64 UTF-8 bytes."); }
    for p in ["C".repeat(41).as_str(), "Lead\nJune", ""] { assert_eq!(no(row("profession", json!(p))), "This crew file contains a profession this edition cannot show."); }
    let flat = json!({"format": "liminal-identity/1", "edition": "godot", "exportedAt": "2026-12-30T12:00:00.000Z", "identities": [{"id": ADA, "name": "Wrén O'Dell"}]});
    assert_eq!(traveler::read(flat.to_string().as_bytes()).unwrap()[0].listed(), "Wrén O'Dell");
}
#[test] fn one_traveler_is_signed_in() {
    let entry = |id: &str, name: &str| Entry { id: id.into(), name: name.into(), profession: String::new() };
    let nobody = traveler::kept(None);
    assert_eq!((nobody.words(), nobody.visitor(), nobody.offer(&entry(ADA, "Ada"))), ("Nobody is signed in. Choose a crew file written by the Electron or the 2D edition.".into(), String::new(), (format!("Sign in Ada?\nID {ADA}"), true)));
    let card = traveler::card(BO, "Bo Li").unwrap();
    assert_eq!(card, format!("{{\n  \"format\": \"liminal-3d-traveler/1\",\n  \"id\": \"{BO}\",\n  \"name\": \"Bo Li\"\n}}"));
    let here = traveler::kept(Some(card.as_bytes()));
    assert_eq!((here.words(), here.visitor()), (format!("Bo Li is signed in.\nID {BO}"), "Visitor: Bo Li".into()));
    assert_eq!(here.offer(&entry(BO, "Bo Li")), (format!("Bo Li is signed in already.\nID {BO}"), false));
    assert_eq!(here.offer(&entry(BO, "Bo")), (format!("Signed in here as Bo Li. Signing in changes the name to Bo.\nID {BO}"), true));
    assert_eq!(here.offer(&entry(ADA, "Ada")), (format!("Sign in Ada? This takes the place of Bo Li.\nID {ADA}"), true));
    assert!(traveler::card("ada", "Ada").is_none() && traveler::card(ADA, " Ada").is_none());

    let good = js::parse(&card).unwrap();
    let with = |k: &str, x: Value| { let mut v = good.clone(); v[k] = x; v.to_string().into_bytes() };
    for bytes in [vec![], b"{".to_vec(), b"[]".to_vec(), [b"\xff".as_slice(), card.as_bytes()].concat(), format!("{card}{}", " ".repeat(1024)).into_bytes(), with("format", json!("liminal-3d-traveler/2")), with("id", json!(BO.to_uppercase())), with("id", json!(7)), with("name", json!("Ada\nJune")), with("name", json!(7)), with("world", json!("mall")),
        json!({"format": good["format"], "id": BO}).to_string().into_bytes()] {
        let k = traveler::kept(Some(&bytes));
        assert_eq!((&k, k.words(), k.offer(&entry(ADA, "Ada")).1), (&Kept::Unreadable, "Cannot read the traveler card kept here. Signing in and out is off.".into(), false));
    }
}

// smoke_city.gd
#[test] fn a_layout_from_the_desktop() {
    let shared = fixture("contract.json");
    let layouts = &shared["layouts"];
    let read = city_gen::read_layout(layouts["text"].as_str().unwrap()).unwrap();
    let edits = read.drawn().unwrap();
    assert_eq!((read.seed.as_str(), read.name.as_str(), js::pretty(&edits.json(), 1)), (layouts["layout"]["seed"].as_str().unwrap(), layouts["layout"]["name"].as_str().unwrap(), js::pretty(&liminal_city::schema::parse_layout(layouts["text"].as_str().unwrap()).unwrap().edits.json(), 1)));
    let sizes = |k: &str| layouts["layout"]["edits"][k].as_array().map(Vec::len).or_else(|| layouts["layout"]["edits"][k].as_object().map(|m| m.len())).unwrap_or(0);
    assert_eq!((read.skipped, read.skipped[0]), (["models", "posts", "homes", "wear"].map(sizes), 1));
    for bad in layouts["refused"].as_array().unwrap() { assert!(city_gen::read_layout(bad["text"].as_str().unwrap()).is_err(), "a layout with {} was accepted", bad["why"]); }
    assert_eq!(no(city_gen::read_layout(&"x".repeat(600 * 1024))), "A city layout file is at most 512 KB.");
}
#[test] fn why_a_layout_is_refused() {
    let base = || json!({"format": "liminal-city/1", "seed": "rain", "name": "A town", "edits": {}});
    let with = |k: &str, x: Value| { let mut v = base(); v["edits"][k] = x; city_gen::read_layout(&v.to_string()) };
    let top = |k: &str, x: Value| { let mut v = base(); v[k] = x; city_gen::read_layout(&v.to_string()) };
    let bare = top("name", json!("x")).unwrap();
    assert_eq!((bare.skipped, &bare.edits["theme"], bare.drawn().unwrap()), ([0; 4], &json!("standard"), Default::default()));
    let mut unnamed = base();
    unnamed.as_object_mut().unwrap().remove("name");
    assert_eq!(city_gen::read_layout(&unnamed.to_string()).unwrap().name, "City layout");
    assert_eq!((no(city_gen::read_layout("[]")), no(top("more", json!(1))), no(top("format", json!("liminal-city/2")))), ("That file is not a city layout.".into(), "The layout has a field this edition does not know.".into(), "This is not a liminal-city/1 layout.".into()));
    assert_eq!((no(top("seed", json!("../x"))), no(top("name", json!(" x"))), no(top("edits", json!({"cars": []})))), ("The layout's seed is not a seed.".into(), "The layout's name cannot be shown.".into(), "The layout's changes have a field this edition does not know.".into()));

    let id = "u_00000000-0000-4000-8000-0000000000a1";
    let b = |k: &str, x: Value| { let mut b = json!({"id": id, "name": "Mine", "type": "vacant", "style": "brutalist", "floors": 3, "x": 0, "z": 0, "w": 10, "d": 10}); if k != "-" { b[k] = x; } with("buildings", json!([b])) };
    assert!(b("-", Value::Null).is_ok() && b("type", json!("plugin:x")).is_ok() && b("app", Value::Null).is_ok());
    for (k, x, why) in [("id", json!("g_0_0_1"), "A placed building has no proper id."), ("name", json!("a\nb"), "A placed building has a bad value: a name."), ("style", json!("x"), "A placed building has a bad value: a style."), ("floors", json!(61), "A placed building has a bad value: a number of floors."), ("tint", json!(4), "A placed building has a bad value: a tint."),
        ("room", json!("x"), "A placed building has a bad value: a room."), ("app", json!("x"), "A placed building has a bad value: an app."), ("type", json!("x"), "A placed building has an unknown type."), ("w", json!(53), "A placed building stands where no building can."), ("rot", json!(4), "A placed building stands where no building can."), ("x", json!(262145), "A placed building stands where no building can."), ("roomKey", json!("x"), "A placed building has a room key that is not one."), ("more", json!(1), "A placed building has a field this edition does not know.")] {
        assert_eq!(no(b(k, x)), why);
    }
    for (k, x, why) in [("buildings", Value::Null, "Too many placed buildings."), ("overrides", json!({"x": {}}), "A changed building is not valid."), ("removed", json!(["x"]), "A removed building has no proper id."), ("removed", json!(vec!["g_0_0_1"; 2049]), "Too many removed buildings."),
        ("districts", json!({"mall": {"name": "x"}}), "A named district is not valid."), ("districts", json!({"outer_4_4": {"name": "x", "color": "red"}}), "A district colour is not a colour."), ("districts", json!({"outer_4_4": {"name": "x", "zone": "x"}}), "A district has zoning this edition does not know."),
        ("blocks", json!({"1": {}}), "A changed block is not valid."), ("blocks", json!({"1,1": {"pattern": "x"}}), "A block has a plan this edition does not know."), ("blocks", json!({"1,1": {"street": "x"}}), "A block's street has a kind this edition does not know."),
        ("props", json!([{"id": "x"}]), "A street part is not valid."), ("props", json!([{"id": "k_00000000", "part": "desk"}]), "A street part is not one that stands in a street."), ("props", json!([{"id": "k_00000000", "part": "bench", "x": 0.5, "z": 0}]), "A street part stands where none can."),
        ("theme", json!("x"), "The layout has a theme this edition does not know."), ("models", json!({}), "The layout lists too many models or workplaces."), ("homes", json!([]), "The layout lists too many homes or outfits."), ("posts", json!({"a b": "g_0_0_1"}), "An agent's workplace or home is not valid."),
        ("wear", json!({"a": {}}), "An agent's clothing is not valid."), ("wear", json!({"a": {"top": 8}}), "An agent's clothing has a top that is not one."), ("wear", json!({"a": {"bottom": 6}}), "An agent's clothing has trousers that are not one."), ("wear", json!({"a": {"hat": "crown"}}), "An agent's clothing has a hat that is not one."),
        ("rooms", json!({"g_0_0_1": {}}), "A furnished room is not valid."), ("rooms", json!({"g_0_0_1": {"added": [{"id": "x"}]}}), "A piece of furniture is not valid."), ("rooms", json!({"g_0_0_1": {"added": [{"id": "f_00000000", "part": "bus"}]}}), "A piece of furniture is not one that stands in a room."),
        ("rooms", json!({"g_0_0_1": {"added": [{"id": "f_00000000", "part": "desk", "x": 1.25, "z": 1}]}}), "A piece of furniture stands where none can."), ("rooms", json!({"g_0_0_1": {"removed": ["desk"]}}), "A piece taken out of a room is not named properly.")] {
        assert_eq!(no(with(k, x)), why);
    }
    // What only this edition lets pass: an empty change, and one id twice.
    let loose = with("overrides", json!({"g_0_0_1": {}})).unwrap();
    assert!(loose.drawn().is_err());
}
#[test] fn a_room_that_cannot_be_used_stays_as_it_was() {
    let (shared, furniture) = (fixture("contract.json"), fixture("furniture.json"));
    let id = furniture["id"].as_str().unwrap();
    let whole = &shared["layouts"]["layout"];
    let read = |edit: &Value| { let mut v = whole.clone(); v["edits"]["rooms"][id] = edit.clone(); let l = city_gen::read_layout(&v.to_string()).unwrap(); assert_eq!(js::pretty(&l.edits["rooms"][id], 0), js::pretty(edit, 0)); (l.drawn().unwrap(), l.seed) };
    let cases = furniture["cases"].as_array().unwrap();
    let (edits, seed) = read(&cases[0]["edit"]);
    let office = liminal_city::generate::block_of(&seed, 1, -1, Some(&edits)).buildings.into_iter().find(|b| b.id == id).expect("the furnished building");
    let plain = liminal_city::interior::interior(&office).unwrap();
    let digest = liminal_city::interior::room_digest;
    let mut refused = vec![];
    for c in cases {
        let (room, why) = city_gen::room_for(&office, &read(&c["edit"]).0).unwrap();
        if c["refusal"].is_string() { assert_eq!(digest(&room), digest(&plain), "{}", c["name"]); refused.push(why.expect("a refusal")); }
        else { assert_eq!((why, digest(&room)), (None, c["digest"].as_i64().unwrap()), "{}", c["name"]); }
    }
    let (overlaps, entrance, route) = ("Furniture overlaps a wall or another piece.", "Furniture blocks the entrance.", "Furniture blocks a route to a door, terminal or seat.");
    assert_eq!(refused, [overlaps, overlaps, overlaps, entrance, route, route]);
}
