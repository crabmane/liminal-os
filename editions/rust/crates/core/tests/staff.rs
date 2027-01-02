//! The staff desk against what the original JavaScript answered.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{json, Res, Value};
use liminal_core::{mall::Mall, staff::StaffDesk};
use std::path::PathBuf;

struct Desk(PathBuf, Mall, StaffDesk);
impl Subject for Desk {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone(), Mall::open(&x.dir, x.clock.clone())?, StaffDesk::open(&x.dir, x.clock.clone())?)) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let Self(dir, mall, desk) = self;
        Ok(match op {
            "claim" => Value::Object(mall.claim(a[0].as_str().unwrap_or(""))?),
            "run" => { let r = mall.run(a[0].as_str().unwrap_or(""), true, None, None)?; json!({"id": r["id"], "project": r["project"], "status": r["status"]}) }
            "create" => desk.create(mall, &a[0], &a[1])?.into(),
            "assign" => desk.assign(mall, &a[0], &a[1])?.into(),
            "transition" => desk.transition(mall, &a[0], &a[1])?.into(),
            "attachTrace" => {
                let mut chosen = a[2].as_object().cloned().unwrap_or_default();
                if let Some(file) = chosen.shift_remove("file") { chosen.insert("pickedPath".into(), dir.join(file.as_str().unwrap_or("")).to_string_lossy().into()); }
                desk.attach_trace(mall, &a[0], &a[1], &chosen.into())?
            }
            "summary" => desk.summary(mall, &a[0])?,
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_desk_answers_as_recorded() { assert_eq!(run::<Desk>(include_str!("../../../cases/staff.json")), 10); }

#[cfg(target_os = "linux")]
mod tools {
    use super::*;
    use liminal_core::staff::{version_answer, Search};
    use std::os::unix::fs::{symlink, PermissionsExt};
    struct Tools(PathBuf);
    impl Subject for Tools {
        fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
        fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
            let text = |i: usize| a[i].as_str().unwrap_or("");
            let search = || Search { path: a[0].as_str().map(|p| p.replace('~', &self.0.to_string_lossy())), platform: text(1).into() };
            Ok(match op {
                "file" => {
                    let file = self.0.join(text(0));
                    let bytes: Vec<u8> = (0..text(1).len()).step_by(2).map(|i| u8::from_str_radix(&text(1)[i..i + 2], 16).expect("hex")).collect();
                    std::fs::create_dir_all(file.parent().expect("folder"))?;
                    std::fs::write(&file, bytes)?;
                    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(a[2].as_u64().expect("mode") as u32))?;
                    Value::Null
                }
                "symlink" => { symlink(self.0.join(text(0)), self.0.join(text(1)))?; Value::Null }
                "link" => { std::fs::hard_link(self.0.join(text(0)), self.0.join(text(1)))?; Value::Null }
                "import" => liminal_core::session_import::import(&self.0.join(text(0)).to_string_lossy().into(), &true.into(), &"codex".into())?,
                "find" => search().find(text(2), a[3] == true).map(|p| p.to_string_lossy().into_owned()).into(),
                "discover" => search().discover(),
                "diagnose" => { search().version_program(text(2), a[3] == true)?; version_answer(text(2), text(4).as_bytes(), a[5].as_u64().unwrap_or(0) as usize, a[6].as_i64().map(|c| c as i32)) }
                _ => panic!("no call {op}"),
            })
        }
    }
    #[test] fn tools_are_found_as_recorded() { assert_eq!(run::<Tools>(include_str!("../../../cases/staff-tools.json")), 6); }
}
