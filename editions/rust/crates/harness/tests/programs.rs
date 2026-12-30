//! Programs of this computer that the app asks once: git for the proof of a repair, and the graphics driver's own.
use liminal_base::replay::{run, Stage, Subject};
use liminal_base::{js, json, Fail, Res, Value};
use liminal_harness::{graphics, worktree};
use std::path::PathBuf;

fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
struct Cards(PathBuf);
impl Subject for Cards {
    fn open(x: &Stage) -> Res<Self> { Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let amd = || graphics::amd_cards(&self.0.join("drm"));
        Ok(match op {
            "amd" => amd().into(),
            "smi" => graphics::read_smi(text(&a[0])).into(),
            "path" => json!(graphics::smi_path(text(&a[0]), text(a.get(1).unwrap_or(&Value::Null))).map(|p| p.to_string_lossy().into_owned())),
            "args" => json!(graphics::SMI_ARGS),
            "cards" => { let listed: Vec<u32> = a[1].as_array().into_iter().flatten().filter_map(js::safe_int).map(|n| n as u32).collect(); graphics::merged(a[0].as_str().map(graphics::read_smi).unwrap_or_default(), amd(), &listed).into() }
            _ => panic!("no call {op}"),
        })
    }
}
#[test] fn the_graphics_cards_answer_as_recorded() { assert_eq!(run::<Cards>(include_str!("../../../cases/harness-graphics.json")), 3); }

struct Tree(PathBuf);
impl Subject for Tree {
    fn open(x: &Stage) -> Res<Self> { std::fs::create_dir_all(x.dir.join("tmp"))?; Ok(Self(x.dir.clone())) }
    fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
        let temp = self.0.join("tmp");
        let path = if op == "without" { temp.clone().into_os_string() } else { std::env::var_os("PATH").unwrap_or_default() };
        let keep = std::iter::once(("PATH".into(), path)).chain(["SystemRoot", "PATHEXT"].iter().filter_map(|k| Some(((*k).into(), std::env::var_os(k)?)))).collect();
        let got = worktree::stage_in(&a[0], &temp, keep).map_err(|e| Fail(e.0.replace(&*self.0.to_string_lossy(), "<profile>")))?;
        Ok(json!([got, std::fs::read_dir(&temp)?.map(|e| Ok(e?.file_name().to_string_lossy().into_owned())).collect::<Res<Vec<_>>>()?]))
    }
}
#[test] fn the_proof_of_a_repair_answers_as_recorded() { assert_eq!(run::<Tree>(include_str!("../../../cases/harness-worktree.json")), 2); }

/// A stand-in for a driver's program, which says how it was started.
#[cfg(unix)]
#[test]
fn the_drivers_program_gets_fixed_arguments_and_none_of_the_apps_own_settings() {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("liminal-smi-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("folder");
    let put = |name: &str, body: &str| { let p = dir.join(name); std::fs::write(&p, format!("#!/bin/sh\n{body}\n")).expect("written"); std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o700)).expect("may run"); p };
    let good = put("good", r#"echo "$# $1, 5, 1, 2"; [ -z "$(env | grep '^CARGO')" ] && echo "clean, 1, 1, 1""#);
    let cards = graphics::ask_smi(&good);
    assert!(std::env::vars().any(|(k, _)| k.starts_with("CARGO")), "the test itself is started with some");
    assert_eq!(cards, graphics::read_smi(&format!("2 {}, 5, 1, 2\nclean, 1, 1, 1", graphics::SMI_ARGS[0])));
    assert_eq!(cards.len(), 2);
    for (name, body) in [("failed", "echo 'A, 5, 1, 2'; exit 3"), ("much", "head -c 70000 /dev/zero"), ("slow", "exec sleep 60")] { assert!(graphics::ask_smi(&put(name, body)).is_empty(), "{name}"); }
    assert!(graphics::ask_smi(&dir.join("none")).is_empty());
    std::fs::remove_dir_all(&dir).expect("gone");
}
