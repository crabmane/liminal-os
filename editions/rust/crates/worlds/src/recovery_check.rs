//! recovery_check.gd: whether one chosen file is a paused recovery copy. It is only read: nothing is
//! restored, nothing in it runs and no private record is shown.
use crate::{profile::Profile, workbench::Workbench};
use liminal_base::{fail, json, Res, Value};
use std::path::Path;

/// How many notes and tasks the copy holds, and how many of them wait or were running.
pub fn inspect(file: &Path) -> Res<Value> {
    if !file.is_absolute() || !file.extension().is_some_and(|e| e.eq_ignore_ascii_case("json")) || !file.is_file() { fail!("Choose an existing local recovery JSON file."); }
    if file.is_symlink() { fail!("This is a link to another file. Choose the file itself."); }
    inspect_profile(&Profile::read(file))
}

/// The same count-only check for a profile already read through the caller's selected-file boundary.
pub fn inspect_profile(profile: &Profile) -> Res<Value> {
    let mut candidate = profile.clone();
    candidate.read_only = true;
    if !candidate.load_error.is_empty() { fail!("The file is unreadable, too large, or incompatible with this profile reader."); }
    if candidate.section("workbench").get("paused") != Some(&json!(true)) || !candidate.section("worker_handoff").is_empty() { fail!("This is not a paused recovery copy without a saved worker approval."); }
    let board = Workbench::open(&mut candidate, false, "");
    if board.unreadable { fail!("The recovery copy's Workbench records could not be read."); }
    let count = |state: &str| board.tasks().iter().filter(|t| t["state"] == state).count();
    Ok(json!({"version": 1, "ok": true, "notes": candidate.section("notes").len(), "tasks": board.tasks().len(), "queued": count("queued"), "interrupted_on_reopen": count("running")}))
}
