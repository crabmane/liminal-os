//! The owner's room as it is saved, against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, Res, Value};
use liminal_core::{home_store::HomeStore, layout::LayoutStore};
use std::rc::Rc;

struct Home(HomeStore);
impl Subject for Home {
    fn open(x: &Stage) -> Res<Self> { HomeStore::open(Rc::new(LayoutStore::open(&x.dir)?), x.clock.clone()).map(Self) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let h = &self.0;
        Ok(js::stringify(&match op {
            "state" => h.state()?,
            "change" => h.change(&a[0])?,
            "idea" => h.idea(&a[0])?,
            "undo" => h.undo()?,
            "redo" => h.redo()?,
            "startOver" => h.start_over()?,
            "setDesk" => h.set_desk(&a[0])?,
            "pictures" => h.pictures()?.into(),
            "notes" => h.notes()?.into(),
            "savePicture" => h.save_picture(&a[0])?,
            "removePicture" => h.remove_picture(&a[0])?,
            "saveNote" => h.save_note(&a[0])?,
            "removeNote" => h.remove_note(&a[0])?,
            "keepTalk" => h.keep_talk(&a[0], &a[1], &a[2])?.into(),
            "talks" => h.talks(&a[0])?.into(),
            "forgetTalks" => { h.forget_talks(&a[0])?; Value::Array(Vec::new()) }
            _ => panic!("no call {op}"),
        }).into())
    }
}
#[test] fn the_home_answers_as_recorded() { assert_eq!(run::<Home>(include_str!("../../../cases/home-store.json")), 13); }

/// The original quotes its JavaScript engine for text that is no JSON at all, so this one sentence is not recorded.
#[test]
fn a_room_that_is_no_json_is_refused_and_kept() {
    let dir = std::env::temp_dir().join(format!("liminal-home-{}", liminal_base::ids::uuid()));
    let layout = Rc::new(LayoutStore::open(&dir).expect("opened"));
    let home = HomeStore::open(layout.clone(), liminal_base::Clock::fixed(0)).expect("opened");
    layout.db().exec("UPDATE home_steps SET room='{\"name\":'").expect("damaged");
    let want = "Your saved room could not be read (it is not valid JSON). It was left unchanged. \"Start over\" makes a new room; the unreadable one stays in the history.";
    assert_eq!(home.state().expect_err("refused").0, want);
    assert_eq!(home.start_over().expect("a new room")["room"]["things"], Value::Array(Vec::new()));
    assert_eq!(home.undo().expect_err("passed by").0, "No earlier room can be read.");
    assert_eq!(layout.db().value("SELECT room FROM home_steps WHERE id=1", &[]).expect("kept"), "{\"name\":");
    drop((home, layout));
    std::fs::remove_dir_all(&dir).expect("removed");
}
