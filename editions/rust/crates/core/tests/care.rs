//! What the app says of itself and of the computer, against what the original JavaScript answered:
//! profiles, health, memory, models, patrols, readings, chosen files, the opening and Crew Quarters.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{fail, js, json, Res, Value};
use liminal_core::anomaly_patrol::{observe, Patrol};
use liminal_core::colony::Colony;
use liminal_core::crew_life::{pair_key, CrewActions, CrewLife, Records};
use liminal_core::leak_watch::{LeakWatch, Sample};
use liminal_core::telemetry::{machine_telemetry, Readings};
use liminal_core::{cinematic, health, hold, model_fit, profiles};
use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;

struct Profiles(PathBuf);
impl Subject for Profiles {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "words" => {
                let named = |l: &[(&str, &str)]| Value::Object(l.iter().map(|(k, v)| ((*k).to_owned(), (*v).into())).collect());
                let all: Vec<Value> = profiles::LEGACY_PROFILES.iter().map(profiles::Profile::json).collect();
                json!([all, named(&profiles::LABELS), Value::Object(profiles::LEGACY_VALUE_LABELS.iter().map(|(k, l)| ((*k).to_owned(), named(l))).collect())])
            }
            "load" => { let t = profiles::load_tasks(&self.0); json!({"tasks": t.tasks, "damaged": t.damaged}) }
            "save" => { profiles::save_tasks(&self.0, &a[0])?; Value::Null }
            "profileOf" => profiles::profile_of_legacy(&a[0]["display"], &a[0]["city"], &a[0]["tasks"]).into(),
            "recommend" => profiles::recommend(&a[0]),
            _ => panic!("no call {op}"),
        })
    }
}
struct Health(LeakWatch);
fn sample(s: &Sample) -> Value { json!({"at": s.at, "appMB": js::num(s.app_mb), "processes": s.processes, "openHandles": s.open_handles}) }
impl Subject for Health {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(LeakWatch::default())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "words" => json!([health::STATES, Value::Object(health::LABELS.iter().map(|(k, v)| ((*k).to_owned(), (*v).into())).collect())]),
            "hold" => { let h = hold::hold_of(a[0]["safe"] == true, a[0]["stopped"] == true); json!({"kind": h.kind, "words": h.words}) }
            "examine" => health::examine(&a[0], a[1].as_i64().expect("time")),
            "one" => {
                let r = health::examine(&a[0], a[1].as_i64().expect("time"));
                let id = a[0].as_object().and_then(|m| m.keys().next()).expect("one check");
                json!([r["overall"], r["checks"].as_array().expect("checks").iter().find(|c| c["id"] == id.as_str())])
            }
            "fill" => {
                for i in 0..a[0].as_i64().expect("count") { self.0.add(Sample { at: i, app_mb: a[1].as_f64().expect("from") + i as f64 * a[2].as_f64().expect("by"), processes: Some(3), open_handles: Some(i as u32) }); }
                self.0.samples().count().into()
            }
            "verdict" => self.0.verdict(),
            "ends" => json!([self.0.samples().next().map(sample), self.0.samples().last().map(sample)]),
            _ => panic!("no call {op}"),
        })
    }
}
struct Pure;
impl Subject for Pure {
    fn open(_: &Stage) -> Res<Self> { Ok(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "layoutOf" => model_fit::layout_of(&a[0]),
            "fitModel" => model_fit::fit_model(&a[0], &a[1], a.get(2).and_then(Value::as_array).map_or(&[], Vec::as_slice)),
            "measure" => {
                let r = &a[0];
                let list: Vec<f64> = r["load"].as_array().expect("load").iter().filter_map(Value::as_f64).collect();
                let os = Readings { platform: js::string(r.get("platform")), arch: js::string(r.get("arch")), cpus: r["cpus"].as_u64().map(|n| n as usize), total: r["total"].as_f64(), free: r["free"].as_f64(), load: list.try_into().ok(), uptime: r["uptime"].as_f64() };
                machine_telemetry(&os, a[1].as_array().expect("metrics"), &a[2], a[3].as_i64().expect("time"))
            }
            _ => panic!("no call {op}"),
        })
    }
}
struct Opening(PathBuf);
impl Subject for Opening {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "load" => cinematic::load(&self.0),
            "save" => cinematic::save(&self.0, &a[0])?,
            "normalize" => match a.get(1) { Some(base) => cinematic::normalize_over(&a[0], base), None => cinematic::normalize(&a[0]) },
            "merge" => cinematic::merge(&a[0], &a[1]),
            _ => panic!("no call {op}"),
        })
    }
}
struct Rounds(Patrol);
impl Subject for Rounds {
    fn open(_: &Stage) -> Res<Self> { Patrol::new(&json!({})).map(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        Ok(match op {
            "create" => { self.0 = Patrol::new(&a[0])?; self.0.required_streak.into() }
            "observe" => observe(&a[0], &a[1])?.into(),
            "round" => self.0.round(&a[0])?,
            "state" => self.0.state(),
            "history" => self.0.history().to_vec().into(),
            "reset" => self.0.reset(),
            _ => panic!("no call {op}"),
        })
    }
}
/// The harness as far as Crew Quarters asks it, as in the recorded case.
#[derive(Default)]
struct Kept(RefCell<Vec<Value>>);
fn key(x: &Value) -> String { pair_key(x["a"].as_str().unwrap_or(""), x["b"].as_str().unwrap_or("")) }
impl Records for Kept {
    fn given(&self) -> Res<Value> {
        let agent = |id: &str, name: &str| json!({"id": id, "name": name, "profession": "Engineer", "state": "idle", "scripted": true});
        Ok(json!({"agents": [agent("a1", "June"), agent("a2", "Moss"), agent("a3", "Kit")], "tasks": [{"agentId": "a1", "status": "done", "title": "up to 200"}], "pairings": self.0.borrow().clone(),
            "reviews": [{"a": "a1", "b": "a2", "author": {"name": "June"}, "reviewer": {"name": "Moss"}, "work": {"title": "Shelve"}, "via": "a hand-off", "count": 1}]}))
    }
    fn pairings(&self) -> Res<Vec<Value>> { Ok(self.0.borrow().clone()) }
    fn save_pairing(&self, x: &Value) -> Res<()> {
        if key(x) != "a1|a2" { fail!("The harness refuses this pairing."); }
        let mut kept = self.0.borrow_mut();
        if kept.is_empty() { kept.push(json!({"key": "a1|a2", "a": "a1", "b": "a2"})); }
        Ok(())
    }
    fn remove_pairing(&self, x: &Value) -> Res<()> {
        let mut kept = self.0.borrow_mut();
        let Some(at) = kept.iter().position(|p| p["key"] == key(x)) else { fail!("That pairing is not saved.") };
        kept.remove(at);
        Ok(())
    }
}
struct Quarters(Kept, CrewLife);
impl Subject for Quarters {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(Kept::default(), CrewLife::open(Rc::new(Colony::open(&x.dir, x.clock.clone())?), x.clock.clone())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let desk = CrewActions { records: &self.0, life: &self.1 };
        match op { "crewQuarters" => desk.quarters(), "crewPair" => desk.pair(&a[0]), "crewUnpair" => desk.unpair(&a[0]), "crewOffer" => desk.offer(&a[0]), "crewStory" => desk.story(&a[0]), "crewForget" => desk.forget(&a[0]), _ => panic!("no call {op}") }
    }
}
#[cfg(unix)]
mod chosen {
    use super::*;
    use liminal_core::chosen_file::read_chosen;
    struct Files(PathBuf);
    impl Subject for Files {
        fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
        fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
            let at = |i: usize| self.0.join(a[i].as_str().expect("name"));
            Ok(match op {
                "link" => { std::os::unix::fs::symlink(at(0), at(1))?; Value::Null }
                "pipe" => { assert!(std::process::Command::new("mkfifo").arg(at(0)).status()?.success()); Value::Null }
                "read" => read_chosen(&at(0), a[1].as_u64().expect("limit")).map(|b| js::to_base64(&b)).into(),
                _ => panic!("no call {op}"),
            })
        }
    }
    #[test] fn chosen_files_are_read_as_recorded() { assert_eq!(run::<Files>(include_str!("../../../cases/chosen-file.json")), 1); }
}
#[test] fn profiles_answer_as_recorded() { assert_eq!(run::<Profiles>(include_str!("../../../cases/profiles.json")), 4); }
#[test] fn health_answers_as_recorded() { assert_eq!(run::<Health>(include_str!("../../../cases/health.json")), 20); }
#[test] fn models_fit_as_recorded() { assert_eq!(run::<Pure>(include_str!("../../../cases/model-fit.json")), 3); }
#[test] fn readings_show_as_recorded() { assert_eq!(run::<Pure>(include_str!("../../../cases/telemetry.json")), 1); }
#[test] fn the_opening_is_kept_as_recorded() { assert_eq!(run::<Opening>(include_str!("../../../cases/cinematic.json")), 3); }
#[test] fn patrols_answer_as_recorded() { assert_eq!(run::<Rounds>(include_str!("../../../cases/anomaly-patrol.json")), 4); }
#[test] fn crew_quarters_answer_as_recorded() { assert_eq!(run::<Quarters>(include_str!("../../../cases/crew-actions.json")), 2); }

#[test]
fn native_profiles_never_offer_or_set_retired_presets() {
    let mut seen = Vec::new();
    for profile in &profiles::PROFILES {
        let v = profile.json();
        if profile.id == "headless" { assert!(v.get("city").is_none()); continue; }
        let preset = v["city"]["preset"].as_str().unwrap();
        assert!(liminal_core::city_prefs::PRESETS.contains(&preset));
        assert!(!profile.line.contains("PS1") && !profile.line.contains("PS2"));
        assert_eq!(profiles::profile_of(&v["display"], &v["city"], &v["tasks"]), profile.id);
        if profile.id == "integrated" { assert_eq!(preset, "lite"); }
        seen.push(profile.id);
    }
    assert_eq!(seen.len(), 7);
    let labels = profiles::VALUE_LABELS.iter().find(|(k, _)| *k == "preset").unwrap().1;
    assert_eq!(labels.len(), liminal_core::city_prefs::PRESETS.len());
    assert!(labels.iter().all(|(k, label)| liminal_core::city_prefs::PRESETS.contains(k) && !label.contains("PS1") && !label.contains("PS2")));
}
