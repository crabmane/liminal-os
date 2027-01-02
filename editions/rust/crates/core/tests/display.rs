//! Comfort and display choices against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Res, Value};
use liminal_core::display;
use std::path::PathBuf;

struct Choices(PathBuf);
impl Subject for Choices {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let yes = a.last() == Some(&Value::Bool(true));
        let standard = display::defaults();
        Ok(match op {
            "about" => json!({"file": display::FILE, "choices": display::choices(), "cues": display::CUES, "defaults": standard, "ids": display::DESKTOP_APP_IDS.as_slice()}),
            "normalize" => display::normalize(a.first().unwrap_or(&Value::Null), a.get(1).unwrap_or(&standard)),
            "merge" => display::merge(&a[0], &a[1], yes),
            "forSession" => display::for_session(&a[0], yes),
            "load" => display::load(&self.0),
            "save" => display::save(&self.0, &a[0])?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn display_answers_as_recorded() { assert_eq!(run::<Choices>(include_str!("../../../cases/display.json")), 8); }

#[cfg(unix)]
#[test]
fn saved_choices_are_private() {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("liminal-display-{}", liminal_base::ids::uuid()));
    display::save(&dir, &Value::Null).expect("saved");
    let mode = std::fs::metadata(dir.join(display::FILE)).expect("file").permissions().mode() & 0o777;
    std::fs::remove_dir_all(&dir).expect("removed");
    assert_eq!(mode, 0o600);
}
