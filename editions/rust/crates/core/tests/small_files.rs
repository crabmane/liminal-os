//! Stores of one small file or none, against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{Fail, Res, Value};
use liminal_core::{budget_envelope::Envelope, city_prefs as prefs};
use std::path::PathBuf;

struct Budget(Option<Envelope>);
impl Subject for Budget {
    fn open(_: &Stage) -> Res<Self> { Ok(Self(None)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let v = |i: usize| a.get(i).unwrap_or(&Value::Null);
        match op {
            "create" => { self.0 = Some(Envelope::new(v(0))?); return Ok(self.0.as_ref().map_or(Value::Null, Envelope::json)); }
            "fromJSON" => { self.0 = Some(Envelope::from_json(v(0), &v(1)["now"])?); return Ok(self.0.as_ref().map_or(Value::Null, Envelope::json)); }
            _ => {}
        }
        let e = self.0.as_mut().ok_or_else(|| Fail::new("no envelope"))?;
        match op { "authorize" => e.authorize(v(0)), "record" => e.record(v(0)), "receipt" => e.receipt(a.first()), "costPerOutcome" => e.cost_per_outcome(v(0)), "toJSON" => Ok(e.json()), _ => panic!("no call {op}") }
    }
}
struct Prefs(PathBuf);
impl Subject for Prefs {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let text = |i: usize| a[i].as_str().unwrap_or("");
        Ok(match op {
            "load" => prefs::load_legacy(&self.0),
            "save" => prefs::save_legacy(&self.0, &a[0])?,
            "merge" => prefs::merge_legacy(&prefs::load_legacy(&self.0), &a[0])?,
            "validKeys" => prefs::valid_keys(&a[0])?.into(),
            "keyOf" => prefs::key_of(text(0)).into(),
            "keyLabel" => prefs::key_label(text(0)).into(),
            "actionFor" => prefs::action_for(&a[0], text(1)).into(),
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn envelopes_answer_as_recorded() { assert_eq!(run::<Budget>(include_str!("../../../cases/budget-envelope.json")), 6); }
#[test] fn view_choices_answer_as_recorded() { assert_eq!(run::<Prefs>(include_str!("../../../cases/city-prefs.json")), 4); }

#[test]
fn native_presets_refuse_retired_choices_and_read_old_files_as_auto() {
    use liminal_base::{ids, json};
    let dir = std::env::temp_dir().join(format!("liminal-native-presets-{}", ids::uuid()));
    std::fs::create_dir(&dir).unwrap();
    assert_eq!(prefs::PRESETS, ["auto", "cine", "modern", "lite", "flat"]);
    for retired in ["ps1", "ps2"] {
        let raw = json!({"made":2, "preset":retired, "fov":80}).to_string();
        std::fs::write(dir.join(prefs::FILE), &raw).unwrap();
        assert_eq!(prefs::load_legacy(&dir)["preset"], retired);
        let current = prefs::load(&dir);
        assert_eq!(current["preset"], "auto");
        assert_eq!(current["fov"], 80);
        assert_eq!(std::fs::read_to_string(dir.join(prefs::FILE)).unwrap(), raw, "opening doesn't rewrite old data");
        assert!(prefs::merge(&current, &json!({"preset":retired})).is_err());
        assert_eq!(prefs::save(&dir, &json!({"preset":retired, "fov":80})).unwrap()["preset"], "auto");
        assert_eq!(prefs::load_legacy(&dir)["preset"], "auto", "native save cannot persist a retired value");
    }
    std::fs::remove_dir_all(&dir).unwrap();
}
