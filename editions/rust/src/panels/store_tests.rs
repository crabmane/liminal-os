//! The Plugin Store, the Server Room and the Relay Tower, worked as their owner would.
use super::{command, intake, market, performance, relay, server};
use super::tests::*;
use super::*;
use super::works_tests::stand_in::StandIn;
use crate::local_models;
use liminal_base::{json, Clock};
use liminal_harness::plugins::catalog_package;
use std::time::{Duration, Instant};

/// Two ids as the Godot edition writes them.
const GODOT: [&str; 2] = ["0a1b2c3d-0000-4000-8000-000000000001", "0a1b2c3d-0000-4000-8000-000000000002"];
fn new() -> Desk { Desk::throwaway(Clock::system()).unwrap() }
struct Folder(std::path::PathBuf);
impl Folder {
    fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-store-{}", liminal_base::ids::uuid())); std::fs::create_dir_all(&at).unwrap(); Self(at) }
    /// A plugin of the catalog as a folder of its own, with its manifest changed.
    fn plugin(&self, id: &str, change: impl Fn(String) -> String) -> String {
        let at = self.0.join(id);
        std::fs::create_dir_all(&at).unwrap();
        for (n, b) in catalog_package(id).unwrap() { std::fs::write(at.join(&n), if n.ends_with(".json") { change(String::from_utf8(b).unwrap()).into_bytes() } else { b }).unwrap(); }
        at.to_string_lossy().into_owned()
    }
}
impl Drop for Folder { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

/// Two plugins and two workers, for a busy world.
pub fn fill(d: &mut Desk) {
    for id in ["text-tally", "night-shift-pack"] { let f = catalog_package(id).unwrap(); market::install(d, id, &liminal_harness::plugins::digest_of(&f)).unwrap(); }
    for name in ["Shed", "Attic"] { d.harness().admit_worker(&json!({ "name": name, "platform": { "os": "linux", "arch": "arm64" } }), "10.0.0.9").unwrap(); }
}
#[test]
fn a_plugin_is_reviewed_before_it_is_installed_then_tried_themed_and_removed() {
    let mut d = new();
    let mut g = Glass::new();
    let seen = words(&g.draw("market", Some(&mut d), vec![]));
    assert!(seen.contains("No plugins yet.") && seen.contains("No plugin that is on offers a theme.") && !seen.contains("Install now"), "{seen}");
    g.press("market", &mut d, "Review and install… Text Tally");
    assert_eq!(d.harness().plugins().unwrap().len(), 0, "a review installs nothing");
    let seen = words(&g.draw("market", Some(&mut d), vec![]));
    assert!(seen.contains("It may:") && seen.contains("Fingerprint "), "{seen}");
    // Another tool was open in between, so the list is read again.
    g.draw("home", Some(&mut d), vec![]);
    assert!(!words(&g.draw("market", Some(&mut d), vec![])).contains("Install now"));
    g.press("market", &mut d, "Review and install… Text Tally");
    g.press("market", &mut d, "Install now: Text Tally");
    assert_eq!(g.say, "Text Tally 1.0.0 installed and on.");
    // Its tool runs beside the window and answers in a later frame.
    let tool = d.harness().plugins().unwrap()[0]["contributes"]["tools"][0]["name"].as_str().unwrap().to_owned();
    g.press("market", &mut d, &format!("Run {tool} of Text Tally"));
    let until = Instant::now() + Duration::from_secs(20);
    loop {
        let seen = words(&g.draw("market", Some(&mut d), vec![]));
        if seen.contains("ms, sandboxed)") { break; }
        assert!(Instant::now() < until && !seen.contains("Not run"), "{seen}");
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(d.harness().db().int("SELECT COUNT(*) n FROM events WHERE type='plugin.run'", &[]).unwrap(), 1);
    // Stop All holds it back, as it does an agent.
    d.pause(true).unwrap();
    assert_eq!(market::begin(&mut d, "text-tally", &tool, "a").err().unwrap().0, "Stop All is on. Resume dispatch first.");
    // The other plugin has a theme.
    let f = catalog_package("night-shift-pack").unwrap();
    let digest = liminal_harness::plugins::digest_of(&f);
    assert_eq!(market::install(&mut d, "night-shift-pack", "0").unwrap_err().0, "This plugin is not the one you reviewed (its contents changed). Review it again before installing.");
    let said = market::install(&mut d, "night-shift-pack", &digest).unwrap();
    assert!(said.ends_with("installed and on."), "{said}");
    let key = d.harness().plugin_themes().unwrap()[0]["key"].as_str().unwrap().to_owned();
    assert!(market::theme(&mut d, &key).unwrap().starts_with("Theme: "));
    assert_eq!(market::theme(&mut d, "").unwrap(), "Default colours.");
    d.touched();
    g.press("market", &mut d, "Turn off Text Tally");
    assert_eq!(g.say, "Text Tally is off.");
    g.press("market", &mut d, "Remove… Text Tally");
    assert_eq!(d.harness().plugins().unwrap().len(), 2);
    g.press("market", &mut d, "Remove Text Tally and its kept versions");
    assert_eq!((g.say.as_str(), d.harness().plugins().unwrap().len()), ("Removed Text Tally.", 1));
}
#[test]
fn a_folder_is_third_party_code_and_what_was_read_is_what_is_installed() {
    let (mut d, room) = (new(), Folder::new());
    let at = room.plugin("text-tally", |t| t.replace("\"Text Tally\"", "\"Lamp Tally\""));
    let missing = room.0.join("absent-lamp");
    for (path, words) in [("tally", "Type the whole path of the folder, from the top folder down to its name."), (missing.to_str().expect("test folder"), "There is no such folder.")] { assert_eq!(market::look(&mut d, path).err().unwrap().0, words); }
    let f = market::look(&mut d, &at).unwrap();
    // The folder changes under the question: the files that were shown are installed.
    std::fs::write(std::path::Path::new(&at).join("liminal-plugin.json"), "{}").unwrap();
    assert_eq!(d.harness().plugins().unwrap().len(), 0);
    assert_eq!(market::install_folder(&mut d, &f).unwrap(), "Lamp Tally 1.0.0 installed and on.");
    assert_eq!(d.harness().plugins().unwrap()[0]["source"], "folder");
    // The city learns of a building and forgets it with its plugin.
    let kinds = |d: &Desk| d.harness().plugin_buildings().unwrap().len();
    let pack = catalog_package("night-shift-pack").unwrap();
    market::install(&mut d, "night-shift-pack", &liminal_harness::plugins::digest_of(&pack)).unwrap();
    let with = kinds(&d);
    market::remove(&mut d, "night-shift-pack", "Night").unwrap();
    assert!(with >= kinds(&d));
}
#[test]
fn a_copy_changes_no_plugin() {
    let saved = crate::profile::tests::Saved::new();
    let copy = crate::profile::Copy::take(&saved.at).unwrap();
    let mut d = Desk::looking(&copy.folder(), Clock::system()).unwrap();
    assert_eq!(market::install(&mut d, "text-tally", "0").unwrap_err().0, crate::session::LOOK_ONLY);
    assert_eq!(market::theme(&mut d, "").unwrap_err().0, crate::session::LOOK_ONLY);
}

#[test]
fn the_server_room_measures_this_computer_and_asks_ollama_only_when_told() {
    let at = StandIn::listen().unwrap();
    let port: u16 = at.here.rsplit_once(':').unwrap().1.parse().unwrap();
    let raw = |v: Value| { let b = v.to_string(); json!({ "raw": format!("HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{b}", b.len()) }) };
    let tags = || raw(json!({ "models": [{ "name": "tide:1b", "model": "tide:1b", "digest": "a".repeat(64), "size": 1_073_741_824_i64, "details": { "format": "gguf", "parameter_size": "1B", "quantization_level": "Q4_K_M" } }] }));
    let show = || raw(json!({ "model_info": {}, "capabilities": ["completion"] }));
    let ps = |list: Value| raw(json!({ "models": list }));
    let held = json!([{ "name": "tide:1b", "size": 2_147_483_648_i64, "size_vram": 1_073_741_824_i64, "context_length": 4096 }]);
    let mut d = new();
    let mut g = Glass::new();
    d.harness().events.append("step.model", json!({ "seq": 1, "provider": "ollama", "model": "tide:1b", "tokensIn": 1200, "tokensOut": 34, "estimated": true, "ms": 1540, "toolCalls": 0 }), liminal_harness::events::About::default()).unwrap();
    d.harness().events.append("step.model", json!({ "seq": 2, "provider": "scripted", "model": "demo", "tokensIn": 9, "tokensOut": 9, "estimated": false, "ms": 9, "toolCalls": 0 }), liminal_harness::events::About::default()).unwrap();
    g.draw("server", Some(&mut d), vec![]);
    g.panels.made.insert("server".into(), Box::new(server::Server::on(port)));
    let seen = words(&g.draw("server", Some(&mut d), vec![]));
    assert!(seen.contains("on this computer. Not a simulation.") && seen.contains("0 tasks recorded · 1,200 tokens in · 34 tokens out (some estimated: a provider did not report usage) · 1.5 s waiting on models") && !seen.contains("tide"), "{seen}");
    if cfg!(target_os = "linux") { assert!(seen.contains("Memory in use: ") && seen.contains(" MB (") && seen.contains("One process · "), "{seen}"); }
    let until = |g: &mut Glass, d: &mut Desk, end: &str| { let by = Instant::now() + Duration::from_secs(20); loop { let t = words(&g.draw("server", Some(d), vec![])); if t.contains(end) { return t; } assert!(Instant::now() < by, "{t}\n{}", g.say); std::thread::sleep(Duration::from_millis(10)); } };
    at.give(&[tags(), show(), ps(json!([]))]);
    g.press("server", &mut d, "Check local models");
    let seen = until(&mut g, &mut d, "1B parameters · Q4_K_M · 1.0 GB on disk");
    assert!(seen.contains("for the weights alone; its layout is not reported.") && !seen.contains("In memory now"), "{seen}");
    if cfg!(any(target_os = "linux", target_os = "macos")) {
        assert!(seen.contains("Disk that holds this app’s data:") && seen.contains("GB free of "), "{seen}");
    } else { assert!(seen.contains("Disk space: not reported."), "{seen}"); }
    // A speed check asks once, says what was measured, and looks again.
    at.give(&[tags(), raw(json!({ "model": "tide:1b", "done": true, "eval_count": 64, "eval_duration": 2_000_000_000_i64, "load_duration": 1_500_000_000_i64 })), ps(held.clone()), tags(), show(), ps(held)]);
    g.press("server", &mut d, "Measure the speed of tide:1b");
    let seen = until(&mut g, &mut d, "In memory now: 2.0 GB, 50% of it in graphics memory, 4,096 tokens of context.");
    assert!(seen.contains("Measured: 32 tokens a second over 64 tokens, after 1.5 s of loading, 50% in graphics memory"), "{seen}");
    // Stopped, nothing is asked of a model.
    d.pause(true).unwrap();
    assert_eq!(local_models::speed(&mut d, "tide:1b", Some(port)).unwrap_err().0, "Dispatch is stopped. Resume it before running a model.");
}
#[test]
fn a_worker_is_refused_for_good_and_the_tower_offers_no_link() {
    let mut d = new();
    command::starter_crew(&mut d).unwrap();
    for _ in 0..2 { d.harness().admit_worker(&json!({ "name": "Shed", "platform": { "os": "linux", "arch": "arm64" } }), "10.0.0.9").unwrap(); }
    d.touched();
    let mut g = Glass::new();
    let seen = words(&g.draw("relay", Some(&mut d), vec![]));
    assert!(seen.contains("Workers (2)") && seen.contains("The link to other computers has not been moved") && seen.contains("Shed · enrolled, not connected here") && !seen.contains("Open the link") && !seen.contains("join code"), "{seen}");
    let id = d.harness().workers().unwrap()[0]["id"].as_str().unwrap().to_owned();
    assert_eq!(relay::forget(&mut d, &id, "Shed").unwrap_err().0, "Revoke the worker before removing it from the list.");
    let named = |t: &str| format!("{t} Shed ({})", &id[..6]);
    g.press("relay", &mut d, &named("Revoke…"));
    assert_eq!(d.harness().workers().unwrap().iter().filter(|w| w["status"] == "active").count(), 2, "it is asked first");
    g.press("relay", &mut d, &named("Revoke"));
    assert_eq!(g.say, "Shed is revoked. Its key no longer works.");
    g.press("relay", &mut d, &named("Remove from the list:"));
    assert_eq!((g.say.as_str(), d.harness().workers().unwrap().len()), ("Shed removed.", 1));
}

#[test]
fn in_safe_mode_nothing_runs_everything_is_read_and_the_start_is_marked() {
    use crate::session::Place;
    let room = Folder::new();
    let place = || Place::at(room.0.join("closing-shift"));
    let mark = || std::fs::read_to_string(room.0.join("closing-shift/start.json")).unwrap();
    let mut d = Desk::started(&place(), Clock::system(), false).unwrap();
    command::starter_crew(&mut d).unwrap();
    command::create_project(&mut d, "Night log").unwrap();
    let pack = catalog_package("text-tally").unwrap();
    market::install(&mut d, "text-tally", &liminal_harness::plugins::digest_of(&pack)).unwrap();
    let tool = d.harness().plugins().unwrap()[0]["contributes"]["tools"][0]["name"].as_str().unwrap().to_owned();
    // A second window is no start, and one that ends early did not finish.
    assert!(Desk::started(&place(), Clock::system(), false).is_err());
    assert_eq!(mark().matches("false").count(), 1);
    drop(d);
    let mut d = Desk::started(&place(), Clock::system(), true).unwrap();
    assert!(crate::safe_start::ask(&room.0.join("closing-shift")));
    crate::health::started_safe(&d);
    const SAFE: &str = "Safe mode is on. Restart the app to run agents.";
    let t = queue(&mut d, "Write the log");
    std::thread::sleep(Duration::from_millis(900));
    assert_eq!(d.harness().task(&t).unwrap().status, "queued", "no agent runs");
    assert_eq!(d.pause(false).unwrap_err().0, SAFE);
    d.pause(true).unwrap();
    assert_eq!(market::begin(&mut d, "text-tally", &tool, "a").err().unwrap().0, SAFE);
    assert_eq!(market::enable(&mut d, "text-tally", false).unwrap_err().0, "Safe mode is on. Restart the app to change plugins.");
    assert_eq!(local_models::speed(&mut d, "tide:1b", None).unwrap_err().0, SAFE);
    d.create_world("Night Annex").unwrap();
    let annex = d.worlds().worlds().iter().find(|w| w.label == "Night Annex").unwrap().id.clone();
    d.enter(&annex).unwrap();
    assert!(d.working().is_none(), "another world is held as well");
    assert!(words(&Glass::new().draw("market", Some(&mut d), vec![])).contains("Plugin Store"));
    assert!(crate::health::state(&d)["history"].to_string().contains("Started in safe mode."));
    d.finish_start();
    drop(d);
    assert!(!crate::safe_start::ask(&room.0.join("closing-shift")) && mark().contains("\"finished\":true"));
}

#[test]
fn a_performance_profile_changes_only_what_differs_and_is_taken_back() {
    let mut d = new();
    let read = |d: &Desk| (liminal_core::display::load(&d.root), liminal_core::city_prefs::load(&d.root), liminal_core::profiles::load_tasks(&d.root).tasks);
    let was = read(&d);
    let (said, back) = performance::put(&mut d, "integrated").unwrap();
    assert_eq!(read(&d).1["preset"], "lite");
    assert!(said.contains("Ultra-lightweight") && !said.contains("PS1") && !said.contains("PS2"), "{said}");
    performance::undo(&mut d, &back.unwrap()).unwrap();
    assert_eq!(read(&d), was);
    let (said, back) = performance::put(&mut d, "raspberry-pi").unwrap();
    assert!(said.starts_with("Raspberry Pi is set. Effects: ") && said.contains("City graphics: Automatic to Ultra-lightweight") && said.contains("Passers-by: on to off") && said.ends_with("Agent tasks at once: 2 to 1."), "{said}");
    assert_eq!(performance::put(&mut d, "raspberry-pi").unwrap(), ("Raspberry Pi is set. Nothing had to change.".into(), None));
    assert!(performance::undo(&mut d, &back.unwrap()).unwrap().starts_with("The last profile change is undone. "));
    assert_eq!(read(&d), was);
    assert!(performance::put(&mut d, "headless").unwrap_err().0.starts_with("Headless has no window settings."));
    assert_eq!(performance::put(&mut d, "best").unwrap_err().0, "Choose a profile from the list.");
    // A file that cannot be written leaves nothing half done.
    std::fs::write(d.root.join("agent-tasks.json"), "{").unwrap();
    assert!(performance::put(&mut d, "raspberry-pi").is_err());
    assert_eq!((read(&d).0, read(&d).1), (was.0, was.1));
    let mut g = Glass::new();
    ALL_OPEN.with(|o| o.set(true));
    let seen = words(&g.draw("settings", Some(&mut d), vec![]));
    ALL_OPEN.with(|o| o.set(false));
    assert!(seen.contains("Use Ultra low power") && !seen.contains("Use Headless"), "{seen}");
}

#[test]
fn a_traveler_is_taken_in_by_an_id_of_the_held_file_and_brings_only_a_name() {
    let (mut d, room) = (new(), Folder::new());
    command::starter_crew(&mut d).unwrap();
    // A crew file of this world is written once, and a second one never over it.
    let out = room.0.join("crew.json").to_string_lossy().into_owned();
    assert_eq!(intake::export(&mut d, &out).unwrap(), "Exported 3 identities. Identity only: no provider, permissions, memory or task history.");
    assert_eq!(intake::export(&mut d, &out).unwrap_err().0, "Choose a new file name; nothing was overwritten.");
    let card: Value = serde_json::from_str(&std::fs::read_to_string(&out).unwrap()).unwrap();
    assert!(card["edition"] == "electron" && card["identities"][0].as_object().unwrap().len() == 3, "{card}");
    // One from the Godot edition: a new traveler, and one whose name is taken.
    let file = room.0.join("godot-crew.json");
    std::fs::write(&file, json!({ "format": "liminal-identity/1", "edition": "godot", "exportedAt": "2026-12-01T10:00:00.000Z", "identities": [{ "id": GODOT[0], "name": "Lumen" }, { "id": GODOT[1], "name": "June" }] }).to_string()).unwrap();
    let missing = room.0.join("absent").join("crew.json");
    for (path, said) in [("crew.json", "Choose a crew file: type its whole path, from the top folder down to its name.".to_owned()), (missing.to_str().expect("test file"), "crew.json was not found.".into())] { assert_eq!(intake::open(&mut d, path).err().unwrap().0, said); }
    let h = intake::open(&mut d, &file.to_string_lossy()).unwrap();
    let all = intake::review(&d, &h).unwrap();
    assert_eq!(intake::found(&h, &all), "godot-crew.json holds 2 travelers. 1 of them can be taken in.");
    assert_eq!(all[1].1.as_deref(), Some("An agent with that name already exists."));
    assert_eq!(intake::take(&mut d, &h, "someone", "Engineer", &command::Choice::default()).unwrap_err().0, "That traveler is not in the chosen crew file.");
    let a = intake::take(&mut d, &h, GODOT[0], "Engineer", &command::Choice::default()).unwrap();
    assert_eq!((a.id.as_str(), a.name.as_str()), (GODOT[0], "Lumen"));
    assert_eq!(intake::review(&d, &h).unwrap()[0].1.as_deref(), Some("This traveler is already on staff here as Lumen."));
    // A profession of a plugin can be given to a new agent.
    let pack = catalog_package("night-shift-pack").unwrap();
    market::install(&mut d, "night-shift-pack", &liminal_harness::plugins::digest_of(&pack)).unwrap();
    let job = d.harness().professions().unwrap().into_iter().find(|p| !p["plugin"].is_null()).unwrap()["name"].as_str().unwrap().to_owned();
    assert_eq!(command::add_agent(&mut d, "Sol", &job, &command::Choice::default()).unwrap().profession, job);
}

#[test]
fn weather_is_asked_only_after_a_place_was_chosen_and_allowed_and_is_forgotten_when_told() {
    let at = StandIn::listen().unwrap();
    let mut d = new();
    d.sky.service = Some(format!("http://{}", at.here));
    let until = |d: &mut Desk, end: &str| { let by = Instant::now() + Duration::from_secs(20); while !d.sky.words.contains(end) { assert!(Instant::now() < by, "{}", d.sky.words); crate::sky::tend(d); std::thread::sleep(Duration::from_millis(10)); } };
    crate::sky::tend(&mut d);
    let mut g = Glass::new();
    assert!(words(&g.draw("settings", Some(&mut d), vec![])).contains("Weather off · device clock"));
    assert!(!d.root.join("weather-location.json").exists() && d.sky.short.is_none());
    for (a, b) in [("", "1"), ("91", "0"), ("29", "x"), ("nan", "0")] { assert_eq!(crate::sky::place(a, b).unwrap_err().0, "Latitude must be between −90 and 90 and longitude between −180 and 180."); }
    let p = crate::sky::place("12.3456", "-45.678").unwrap();
    assert_eq!((p.lat, p.lon), (12.3, -45.7), "only the rounded place is ever shown or sent");
    let now = d.clock.now() / 1000;
    let body = json!({ "current": { "time": now, "weather_code": 61, "temperature_2m": 20.0, "cloud_cover": 90, "precipitation": 1.0, "wind_speed_10m": 10.0, "wind_direction_10m": 270, "is_day": 1 }, "daily": { "sunrise": [now - 7200], "sunset": [now + 7200] } }).to_string();
    at.give(&[json!({ "raw": format!("HTTP/1.1 200 OK\r\ncontent-length: {}\r\n\r\n{body}", body.len()) })]);
    assert_eq!(crate::sky::enable(&mut d, p).unwrap(), "Live weather is on.");
    until(&mut d, "Current model · Rain · 68°F / 20°C · wind 6 mph");
    let a = d.sky.now.unwrap();
    assert_eq!((a.fall, d.sky.light, a.drift.round()), ("rain", Some("day"), 25.0));
    assert!(words(&g.draw("security", Some(&mut d), vec![])).contains("Service: Weather · On"));
    assert!(words(&g.draw("settings", Some(&mut d), vec![])).contains("Using 12.3°, -45.7°"));
    g.press("settings", &mut d, "Disconnect weather and forget the place");
    assert!(d.sky.now.is_none() && !d.root.join("weather-location.json").exists());
    // On the page the place is shown rounded and asked about first.
    assert!(words(&g.draw("settings", Some(&mut d), vec![])).contains("Enable live weather…"));
}
