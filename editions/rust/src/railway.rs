//! What the worlds of the railway keep: one file in the world's own folder, with the exact text and
//! under the limits of a Godot 2D profile (`liminal_worlds::profile`). It is written whole through a
//! temporary file, refused when it is a link, and never written over when it cannot be read. A copy of
//! a Godot profile can be taken in from a typed path: the file is read once, shown, and never written.
//! Not in a backup of the Time Machine yet, whose format names every file it holds; the screen says so.
use crate::{godot, session::Desk};
use liminal_core::reading;
use liminal_base::{fail, files, Fail, Res, Value};
use liminal_worlds::multiverse::{rider_label, Multiverse};
use liminal_worlds::profile::{self, Profile};
use liminal_worlds::workbench::Workbench;
use std::path::{Path, PathBuf};
use std::time::Instant;

pub const FILE: &str = "railway.json";
const LINK: &str = "The file of the railway's worlds is a link or not a plain file, so it was not read and nothing will be written over it.";
const TOO_MUCH: &str = "That could not be saved: the worlds of the railway would no longer fit in their file of 1 MiB.";

/// The moment something happens: the clock in seconds, and milliseconds that no change of the clock moves.
#[derive(Clone, Copy)]
pub struct Now { pub seconds: f64, pub ticks: Option<i64> }
impl Now {
    pub fn whole(&self) -> Option<i64> { (self.seconds >= 0.0).then_some(self.seconds as i64) }
}
/// The file of the open world, as it was last read or written.
struct Held { text: Option<String>, p: Profile, m: Multiverse, /** Why nothing may be written. */ why: Option<String> }
pub struct Rail { held: Option<Held>, began: Instant, /** Who arrived since the window last said so. */ pub news: Vec<String> }
impl Default for Rail { fn default() -> Self { Self { held: None, began: Instant::now(), news: vec![] } } }

fn at(d: &Desk) -> PathBuf { d.stores().folder.join(FILE) }
/// Nothing when there is no such file.
fn on_disk(file: &Path) -> Result<Option<String>, String> {
    match std::fs::symlink_metadata(file) {
        Err(e) if files::missing(&e) => return Ok(None),
        Ok(m) if m.is_file() && files::links(&m) == 1 => {
            if m.len() > profile::MAX_BYTES as u64 {
                return Err("The file of the railway's worlds is larger than 1 MiB, so it was not read and nothing will be written over it.".into());
            }
        }
        _ => return Err(LINK.into()),
    }
    let bytes = reading::snapshot(file, profile::MAX_BYTES as u64).map_err(|_| LINK.to_owned())?
        .ok_or_else(|| LINK.to_owned())?;
    let text = godot::checked_text(&bytes).map_err(|e| e.0)?;
    Ok(Some(text.strip_prefix('\u{feff}').unwrap_or(text).to_owned()))
}
fn held(found: Result<Option<String>, String>) -> Held {
    let (text, mut why) = match found { Ok(t) => (t, None), Err(e) => (None, Some(e)) };
    let p = text.as_deref().map_or_else(Profile::new, Profile::of);
    if !p.load_error.is_empty() { why = Some(p.load_error.clone()); }
    Held { m: Multiverse::new(&p), text, p, why }
}
pub fn now(d: &Desk) -> Now {
    // A clock that stands still, as in a test, has no ticks of its own beside it.
    Now { seconds: d.clock.now() as f64 / 1000.0, ticks: d.clock.ticking().then(|| d.rail.began.elapsed().as_millis() as i64) }
}

/// The time in UTC as the engine writes it.
pub fn utc(d: &Desk) -> String { d.clock.iso().get(..19).unwrap_or("").into() }

/// Reads the worlds of the railway. A file that cannot be read shows as empty, and `trouble` says why.
pub fn read<T>(d: &mut Desk, look: impl FnOnce(&Profile, &mut Multiverse, Now) -> T) -> T {
    let now = now(d);
    if d.rail.held.is_none() { let file = at(d); d.rail.held = Some(held(on_disk(&file))); }
    let h = d.rail.held.as_mut().expect("read above");
    look(&h.p, &mut h.m, now)
}
/// Why the file is not shown and not written, if so.
pub fn trouble(d: &mut Desk) -> Option<String> { read(d, |_, _, _| ()); d.rail.held.as_ref()?.why.clone() }
/// Changes them as they are on disk now. What a refusal or a full disk stops leaves everything as it was.
pub fn change<T>(d: &mut Desk, work: impl FnOnce(&mut Profile, &mut Multiverse, Now) -> Res<T>) -> Res<T> {
    d.may()?;
    let (file, now) = (at(d), now(d));
    let disk = on_disk(&file);
    if d.rail.held.as_ref().is_none_or(|h| h.why.is_some() || disk.as_ref().ok() != Some(&h.text)) { d.rail.held = Some(held(disk)); }
    let h = d.rail.held.as_mut().expect("read above");
    if let Some(why) = &h.why { fail!("{why}"); }
    let before = h.p.clone();
    let done = work(&mut h.p, &mut h.m, now);
    let saved = match (&done, h.p.saved()) {
        (Ok(_), Some(t)) if h.text.as_deref() != Some(t) => { let t = t.to_owned(); files::replace(&file, &t).map(|()| h.text = Some(t)) }
        _ => Ok(()),
    };
    if done.is_err() || saved.is_err() { h.p = before; h.m = Multiverse::new(&h.p); }
    saved?;
    done.map_err(|e| if e.0.starts_with("Could not save") { Fail(format!("{} {TOO_MUCH}", e.0)) } else { e })
}
/// The task board that came with a Godot profile, to read. Nothing on it is run from here.
pub fn board(p: &Profile) -> Workbench { Workbench::open(&mut p.clone(), false, "") }

/// Lets every train that is due arrive. Called while the window is open; a ride needs no page of its own.
pub fn tend(d: &mut Desk) {
    if d.look { return; }
    let due = read(d, |p, m, now| m.visitors.keys().cloned().collect::<Vec<_>>().iter().any(|id| m.visitor(p, id).is_some_and(|v| v["ride"].as_object().is_some_and(|r| !r.is_empty())) && m.remaining(p, id, now.seconds, now.ticks) <= 0.0));
    if !due || trouble(d).is_some() { return; }
    let news = change(d, |p, m, now| Ok(m.reconcile(p, now.seconds, now.ticks)?.iter().map(|id| format!("{} arrived at {}.", rider_label(p, id), world_name(m, m.visitors[id]["world"].as_str().unwrap_or("")))).collect::<Vec<_>>()));
    match news { Ok(n) => d.rail.news.extend(n), Err(e) => { d.rail.news.push(e.0); if let Some(h) = &mut d.rail.held { h.why = Some("The arrival of a train could not be saved. Open this world again to try once more.".into()); } } }
    d.touched();
}
pub fn world_name(m: &Multiverse, id: &str) -> String { m.registry.world(id).and_then(|w| w["name"].as_str()).unwrap_or(id).to_owned() }

// A copy of a Godot profile

/// What was read from a typed path: nothing is taken yet.
#[derive(Debug)]
pub struct Found {
    pub from: String, text: String, pub lines: Vec<String>, pub busy: bool,
    // A backup may only be restored into the world where it was reviewed.
    backup: Option<PathBuf>,
}
impl Found { pub fn restoring(&self) -> bool { self.backup.is_some() } }

/// Reads the file once. What is shown, paused and stripped of worker approval, is
/// exactly what the confirmation will install, even if the source changes later.
pub fn look_in(typed: &str) -> Res<Found> {
    let path = Path::new(typed.trim());
    if !path.is_absolute() || path.file_name().is_none_or(|n| n != "colony-v1.json" && n != "profile.json") { fail!("Type the whole path of a file named colony-v1.json or profile.json, from the top folder down."); }
    preview(path, false)
}
fn preview(path: &Path, backup: bool) -> Res<Found> {
    let (p, busy) = godot::colony(path)?;
    let recovery = !backup && path.file_name().is_some_and(|n| n == "profile.json");
    if recovery { liminal_worlds::recovery_check::inspect_profile(&p)?; }
    let text = p.recovery_copy()?;
    let mut lines = facts(&p);
    if recovery { lines.insert(0, "Paused Godot recovery copy — no saved worker approval.".into()); }
    if busy { lines.push("A Godot window is using this profile now, or was cut off while it did. Close the writer and read a fresh copy before importing.".into()); }
    Ok(Found { from: path.display().to_string(), text, lines, busy, backup: backup.then(|| path.to_owned()) })
}

/// Look only for backups created by this import, inside the active world. Never
/// silently fall back to an older file when the most recent one cannot be read.
pub fn previous(d: &Desk) -> Res<Found> {
    let mut latest: Option<(i64, PathBuf)> = None;
    for entry in std::fs::read_dir(&d.stores().folder)? {
        let entry = entry?;
        let name = entry.file_name();
        let Some(n) = name.to_str().and_then(|n| n.strip_prefix("railway-until-")).and_then(|n| n.strip_suffix(".json")) else { continue };
        let Ok(stamp) = n.parse::<i64>() else { continue };
        if n == stamp.to_string() && latest.as_ref().is_none_or(|(t, _)| stamp > *t) { latest = Some((stamp, entry.path())); }
    }
    let (_, file) = latest.ok_or_else(|| Fail::new("This world has no previous railway profile to restore."))?;
    preview(&file, true)
}
/// What a profile holds, counted.
fn facts(p: &Profile) -> Vec<String> {
    let m = Multiverse::new(p);
    let several = |n: usize, one: &str, many: &str| format!("{n} {}", if n == 1 { one } else { many });
    let mut out = vec![
        format!("{} of the train network{}", several(m.visitors.len(), "traveler", "travelers"), if m.unreadable { ", in a format this build cannot read" } else { "" }),
        several(p.section("notes").len(), "Archive note", "Archive notes"),
        several(liminal_worlds::poolnet::history(p).len(), "ended POOLNET session", "ended POOLNET sessions"),
        several(liminal_worlds::crossroads::universes(p).len(), "CROSSROADS universe", "CROSSROADS universes"),
        several(liminal_worlds::world_packages::installed(p).len(), "community package", "community packages"),
        several(liminal_worlds::abyssal::citations(p).len(), "ABYSSAL citation", "ABYSSAL citations"),
        format!("{}, to read only: none is run here", several(board(p).board["tasks"].as_array().map_or(0, Vec::len), "task on its board", "tasks on its board")),
    ];
    let fresh = Profile::new();
    let more = p.state.iter().filter(|(k, v)| !fresh.state.contains_key(*k) && v.as_object().is_none_or(|o| !o.is_empty())).map(|(k, _)| k.as_str()).collect::<Vec<_>>();
    if !more.is_empty() { out.push(format!("Kept as they are: {}", more.join(", "))); }
    out
}
/// Whether this world keeps something of the railway already.
pub fn used(d: &Desk) -> bool { std::fs::symlink_metadata(at(d)).is_ok() }
/// Save and check the old bytes *before* switching files. Moving the active file out
/// of the way first would leave the world empty on a failed save or an interrupted import.
fn install(file: &Path, text: &str, aside: bool, stamp: i64, replace: impl FnOnce(&Path, &str) -> Res<()>) -> Res<String> {
    use std::io::Write;
    let current = || reading::snapshot(file, profile::MAX_BYTES as u64);
    let before = current()?;
    let mut kept = String::new();
    if let Some(bytes) = &before {
        if !aside { fail!("This world already keeps worlds of the railway, so the copy was not taken. Nothing was changed."); }
        let name = format!("railway-until-{stamp}.json");
        let old = file.with_file_name(&name);
        let mut how = std::fs::OpenOptions::new();
        how.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut how, 0o600);
        let mut output = how.open(&old).map_err(|_| Fail::new("Could not create a new railway backup. Nothing was replaced."))?;
        let saved = output.write_all(bytes).and_then(|_| output.sync_all());
        drop(output);
        if let Err(error) = saved {
            let _ = std::fs::remove_file(&old);
            return Err(error.into());
        }
        if reading::snapshot(&old, profile::MAX_BYTES as u64)? != before {
            fail!("Could not verify the railway backup. Nothing was replaced.");
        }
        kept = format!(" What was here is kept beside it as {name}.");
    }
    if current()? != before { fail!("The railway profile changed during the import. Read it again."); }
    replace(file, text)?;
    Ok(kept)
}

/// Takes only the reviewed in-memory payload. An approved replacement also makes
/// a fresh backup when restoring, so the user can undo that operation too.
pub fn take(d: &mut Desk, found: &Found, aside: bool) -> Res<String> {
    d.may()?;
    let file = at(d);
    if found.backup.as_ref().is_some_and(|p| p.parent() != file.parent()) { fail!("Review this world's own backup first."); }
    if found.busy || godot::busy(Path::new(&found.from)) { fail!("Close the Godot writer and read a fresh copy."); }
    let kept = install(&file, &found.text, aside, d.clock.now(), files::replace)?;
    d.rail = Rail::default();
    d.touched();
    let action = if found.restoring() { "The previous railway profile was restored." } else { "The copy was taken in. The Godot profile itself was only read." };
    Ok(format!("{action} Its approval for a worker did not come with it, and its task board is paused.{kept}"))
}
/// Check an explicitly chosen, bounded JSON copy with the same reader as the import.
/// No record content or stable identity is returned, and a busy source is refused.
pub fn check_recovery(typed: &str) -> Res<Value> {
    let (p, busy) = godot::colony(Path::new(typed.trim()))?;
    if busy { fail!("Close the Godot writer and check a fresh copy."); }
    liminal_worlds::recovery_check::inspect_profile(&p)
}

/// Export only the saved railway record, with dispatch paused and worker authority stripped.
/// The destination must be a new directory outside the active native profile.
pub fn export_recovery(d: &Desk, folder: &str) -> Res<String> {
    use std::io::Write;
    d.may()?;
    let text = on_disk(&at(d)).map_err(Fail::new)?.ok_or_else(|| Fail::new("This world has no saved railway file to export."))?;
    let copy = Profile::of(&text).recovery_copy()?;
    liminal_worlds::recovery_check::inspect_profile(&Profile::of(&copy))?;
    let to = crate::session::new_outside(&d.root, folder)?;
    match std::fs::symlink_metadata(&to) {
        Ok(_) => fail!("Choose a new folder; nothing was overwritten."),
        Err(e) if files::missing(&e) => {}
        Err(e) => return Err(e.into()),
    }
    files::make_private_dir(&to)?;
    let file = to.join("profile.json");
    // Hold the exclusive new file until it is synced; do not reopen an attacker-controlled name
    // for writing. Failure can leave an incomplete new file, never a successful receipt.
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    { use std::os::unix::fs::OpenOptionsExt; opts.mode(0o600); }
    let mut out = opts.open(&file)?;
    out.write_all(copy.as_bytes())?;
    out.sync_all()?;
    drop(out);
    if reading::snapshot(&file, profile::MAX_BYTES as u64)?.as_deref() != Some(copy.as_bytes()) {
        fail!("The new recovery file could not be verified. Leave it aside and choose another new folder.");
    }
    Ok("Saved profile.json as a paused Godot recovery copy. The railway file itself is unchanged; no worker approval, desktop databases or project files were exported.".into())
}

/// What of a row the panels show.
pub fn text<'a>(v: &'a Value, k: &str) -> &'a str { v[k].as_str().unwrap_or("") }

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::{json, Clock};
    use liminal_worlds::poolnet;

    #[test]
    fn a_ride_is_saved_in_the_worlds_own_file_and_arrives_after_twelve_seconds() {
        let clock = Clock::fixed(1_800_000_000_000);
        let mut d = Desk::throwaway(clock.clone()).unwrap();
        assert!(!used(&d));
        read(&mut d, |_, m, _| assert_eq!(m.visitors["you"]["world"], "mall"));
        assert!(!used(&d), "looking writes nothing");
        change(&mut d, |p, m, now| m.board(p, "you", "eternal-transit", now.seconds, now.ticks)).unwrap();
        let text = std::fs::read_to_string(at(&d)).unwrap();
        assert_eq!(Profile::of(&text).saved(), Some(text.as_str()));
        clock.set(1_800_000_011_900);
        tend(&mut d);
        assert!(d.rail.news.is_empty());
        clock.set(1_800_000_012_000);
        tend(&mut d);
        assert_eq!(d.rail.news, ["You arrived at ETERNAL TRANSIT."]);
        // Another run of the program finds the traveler where the train left them.
        d.rail = Rail::default();
        read(&mut d, |_, m, _| assert_eq!(m.visitors["you"]["world"], "eternal-transit"));
        // What was changed on disk meanwhile is what the next change starts from.
        std::fs::write(at(&d), text.replace("\"mall\"", "\"mall\"")).unwrap();
        change(&mut d, |p, m, now| m.board(p, "june", "eternal-transit", now.seconds, now.ticks)).unwrap();
        assert!(std::fs::read_to_string(at(&d)).unwrap().contains("june"));
    }
    #[test]
    fn a_file_that_cannot_be_read_is_never_written_over() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        for (bad, why) in [("{", "Local profile is not valid JSON"), ("{\"version\":2}", "Local profile is invalid or uses an unsupported version"), (&" ".repeat(profile::MAX_BYTES + 1), "The file of the railway's worlds is larger than 1 MiB")] {
            std::fs::write(at(&d), bad).unwrap();
            d.rail = Rail::default();
            assert!(trouble(&mut d).unwrap().starts_with(why), "{:?}", trouble(&mut d));
            assert!(change(&mut d, |p, _, now| poolnet::start(p, 25, now.whole())).unwrap_err().0.starts_with(why));
            assert_eq!(std::fs::read_to_string(at(&d)).unwrap(), bad);
        }
        #[cfg(unix)] {
            let other = d.root.join("elsewhere.json");
            std::fs::write(&other, "{\"version\":1.0}").unwrap();
            std::fs::remove_file(at(&d)).unwrap();
            std::os::unix::fs::symlink(&other, at(&d)).unwrap();
            assert_eq!(change(&mut d, |p, _, now| poolnet::start(p, 25, now.whole())).unwrap_err().0, LINK);
            assert_eq!(std::fs::read_to_string(&other).unwrap(), "{\"version\":1.0}");
        }
    }
    #[test]
    fn a_refused_change_leaves_the_file_and_what_is_shown_alone() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        change(&mut d, |p, _, now| poolnet::start(p, 25, now.whole())).unwrap();
        let before = std::fs::read(at(&d)).unwrap();
        assert_eq!(change(&mut d, |p, _, now| poolnet::start(p, 5, now.whole())).unwrap_err().0, "Finish or stop the current focus session first.");
        assert_eq!(std::fs::read(at(&d)).unwrap(), before);
        assert!(change(&mut d, |p, _, _| { p.set_value("notes", "x", json!("y".repeat(profile::MAX_BYTES))).map_err(|_| Fail::new("Could not save the note.")) }).unwrap_err().0.ends_with(TOO_MUCH));
        assert_eq!(std::fs::read(at(&d)).unwrap(), before);
        assert!(read(&mut d, |p, _, _| p.section("notes").is_empty()));
    }
    #[test]
    fn a_godot_profile_is_read_once_shown_and_never_written() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let from = std::env::temp_dir().join(format!("liminal-godot-{}", liminal_base::ids::uuid()));
        std::fs::create_dir_all(&from).unwrap();
        let file = from.join("colony-v1.json");
        let mut theirs = Profile::new();
        poolnet::start(&mut theirs, 25, Some(1_800_000_000)).unwrap();
        poolnet::stop(&mut theirs, Some(1_800_000_060)).unwrap();
        theirs.set_value("worker_handoff", "", json!({"task": 1})).unwrap();
        theirs.set_value("from_later", "", json!({"kept": true})).unwrap();
        std::fs::write(&file, theirs.saved().unwrap()).unwrap();
        assert_eq!(look_in("colony-v1.json").unwrap_err().0, "Type the whole path of a file named colony-v1.json or profile.json, from the top folder down.");
        assert_eq!(look_in(&from.join("none/colony-v1.json").display().to_string()).unwrap_err().0, "There is no such file.");
        let found = look_in(&file.display().to_string()).unwrap();
        assert!(found.lines.contains(&"1 ended POOLNET session".to_owned()) && found.lines.contains(&"Kept as they are: from_later".to_owned()), "{:?}", found.lines);
        assert!(!used(&d), "nothing is taken by looking");
        // What the file holds after it was read is not what is taken.
        let was = std::fs::read(&file).unwrap();
        std::fs::write(&file, "{").unwrap();
        take(&mut d, &found, false).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), b"{");
        std::fs::write(&file, &was).unwrap();
        read(&mut d, |p, _, _| { assert_eq!(poolnet::history(p).len(), 1); assert!(p.section("worker_handoff").is_empty()); assert_eq!(p.section("workbench")["paused"], true); assert_eq!(p.section("from_later")["kept"], true); });
        assert!(take(&mut d, &found, false).unwrap_err().0.starts_with("This world already keeps worlds of the railway"));
        assert!(take(&mut d, &found, true).unwrap().ends_with("is kept beside it as railway-until-1800000000000.json."));
        assert!(d.stores().folder.join("railway-until-1800000000000.json").is_file());
        std::fs::create_dir(from.join("colony-v1.json.writer")).unwrap();
        assert!(look_in(&file.display().to_string()).unwrap().lines.last().unwrap().starts_with("A Godot window is using this profile now"));
        assert_eq!(std::fs::read(&file).unwrap(), was);
        std::fs::remove_dir_all(from).unwrap();
    }
    #[test]
    fn a_failed_switch_and_an_existing_backup_leave_the_active_bytes_alone() {
        let d = Desk::throwaway(Clock::system()).unwrap();
        let file = at(&d);
        let original = b"\xef\xbb\xbf{\"version\":1}\n";
        std::fs::write(&file, original).unwrap();
        let backup = file.with_file_name("railway-until-99.json");
        let error = install(&file, "new", true, 99, |_, _| {
            assert_eq!(std::fs::read(&backup).unwrap(), original);
            assert_eq!(std::fs::read(&file).unwrap(), original);
            fail!("Simulated failure before replacement.")
        }).unwrap_err();
        assert!(error.0.starts_with("Simulated"));
        assert_eq!(std::fs::read(&file).unwrap(), original);
        assert!(install(&file, "new", true, 99, files::replace).is_err());
        assert_eq!(std::fs::read(&file).unwrap(), original);
        assert_eq!(std::fs::read(&backup).unwrap(), original);
    }

    #[test]
    fn a_reviewed_backup_can_be_restored_and_the_restore_can_be_undone() {
        let clock = Clock::fixed(1_800_000_000_000);
        let mut d = Desk::throwaway(clock.clone()).unwrap();
        let file = at(&d);
        let old = file.with_file_name("railway-until-10.json");
        assert!(previous(&d).is_err());
        std::fs::write(file.with_file_name("railway-until-9.json"), "bad").unwrap();
        std::fs::write(file.with_file_name("railway-until-new.json"), "bad").unwrap();
        std::fs::write(&old, r#"{"version":1,"notes":{"where":"before"},"worker_handoff":{"task":4}}"#).unwrap();
        std::fs::write(&file, r#"{"version":1,"notes":{"where":"now"}}"#).unwrap();
        let found = previous(&d).unwrap();
        assert!(found.restoring());
        let mut other = Desk::throwaway(clock.clone()).unwrap();
        assert!(take(&mut other, &found, true).is_err());
        assert!(!used(&other));
        assert!(take(&mut d, &found, false).is_err());
        assert_eq!(read(&mut d, |p, _, _| p.section("notes")["where"].clone()), "now");
        take(&mut d, &found, true).unwrap();
        read(&mut d, |p, _, _| {
            assert_eq!(p.section("notes")["where"], "before");
            assert!(p.section("worker_handoff").is_empty());
            assert_eq!(p.section("workbench")["paused"], true);
        });
        clock.set(1_800_000_000_001);
        let undo = previous(&d).unwrap();
        take(&mut d, &undo, true).unwrap();
        assert_eq!(read(&mut d, |p, _, _| p.section("notes")["where"].clone()), "now");
    }

    #[test]
    fn imports_reject_aliases_and_busy_profiles_without_touching_the_world() {
        let mut d = Desk::throwaway(Clock::system()).unwrap();
        let dir = d.stores().folder.clone();
        let file = dir.join("colony-v1.json");
        let source = dir.join("source.json");
        let lease = profile::lease_of(&file);
        let name = file.to_str().unwrap();
        std::fs::write(&source, r#"{"version":1}"#).unwrap();
        std::fs::hard_link(&source, &file).unwrap();
        assert!(look_in(name).is_err());
        std::fs::remove_file(&file).unwrap();
        #[cfg(unix)] {
            std::os::unix::fs::symlink(&source, &file).unwrap();
            assert!(look_in(name).is_err());
            std::fs::remove_file(&file).unwrap();
        }
        std::fs::copy(&source, &file).unwrap();
        let idle = look_in(name).unwrap();
        std::fs::create_dir(&lease).unwrap();
        assert!(take(&mut d, &idle, false).is_err());
        let busy = look_in(name).unwrap();
        std::fs::remove_dir(&lease).unwrap();
        assert!(take(&mut d, &busy, false).is_err());
        assert!(!used(&d));
        std::fs::hard_link(&source, at(&d)).unwrap();
        assert!(take(&mut d, &idle, true).is_err());
        assert_eq!(std::fs::read(&source).unwrap(), std::fs::read(&file).unwrap());
    }

    #[test]
    fn the_worlds_come_with_a_copy_and_count_as_work_of_ones_own() {
        let mut theirs = Desk::throwaway(Clock::system()).unwrap();
        change(&mut theirs, |p, _, now| poolnet::start(p, 25, now.whole())).unwrap();
        let from = theirs.stores().folder.clone();
        let dir = std::env::temp_dir().join(format!("liminal-rail-{}", liminal_base::ids::uuid()));
        let (copy, place) = (dir.join("copy"), crate::session::Place::at(dir.join("own")));
        std::fs::create_dir_all(&copy).unwrap();
        liminal_core::reading::copy(&from, &copy).unwrap();
        let mut looking = Desk::looking(&copy, Clock::system()).unwrap();
        assert!(read(&mut looking, |p, _, now| poolnet::current(p, now.whole()).is_some()));
        assert_eq!(change(&mut looking, |p, _, now| poolnet::stop(p, now.whole())).unwrap_err().0, crate::session::LOOK_ONLY);
        drop(looking);
        drop(crate::session::bring_in(&copy, &place, &Clock::system()).unwrap());
        assert_eq!(std::fs::read(dir.join("own").join(FILE)).unwrap(), std::fs::read(from.join(FILE)).unwrap());
        assert!(crate::session::bring_in(&copy, &place, &Clock::system()).err().unwrap().0.starts_with("Your native profile already holds work of its own"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_railway_recovery_export_round_trips_into_another_world_without_overwriting() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let mut other = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let parent = std::env::temp_dir().join(format!("liminal-rail-export-{}", liminal_base::ids::uuid()));
        std::fs::create_dir(&parent).unwrap();
        let folder = parent.join("recovery");
        let path = folder.to_string_lossy();
        assert!(export_recovery(&d, &path).unwrap_err().0.contains("no saved railway file"));
        assert!(!folder.exists());
        change(&mut d, |p, _, _| {
            p.set_value("notes", "arrival", json!("A saved note")).unwrap();
            p.set_value("worker_handoff", "", json!({"task":1})).unwrap();
            Ok(())
        }).unwrap();
        let original = std::fs::read(at(&d)).unwrap();
        assert!(export_recovery(&d, &d.root.join("inside").to_string_lossy()).is_err());
        assert!(!d.root.join("inside").exists());
        assert!(export_recovery(&d, &path).unwrap().starts_with("Saved profile.json"));
        let file = folder.join("profile.json");
        let copied = std::fs::read(&file).unwrap();
        assert!(export_recovery(&d, &path).unwrap_err().0.contains("new folder"));
        assert_eq!(std::fs::read(&file).unwrap(), copied);
        assert_eq!(std::fs::read(at(&d)).unwrap(), original);
        let reviewed = look_in(&file.to_string_lossy()).unwrap();
        assert!(reviewed.lines[0].contains("Paused Godot recovery copy"));
        assert_eq!(check_recovery(&file.to_string_lossy()).unwrap()["notes"], 1);
        take(&mut other, &reviewed, false).unwrap();
        read(&mut other, |p, _, _| {
            assert_eq!(p.section("notes")["arrival"], "A saved note");
            assert_eq!(p.section("workbench")["paused"], true);
            assert!(p.section("worker_handoff").is_empty());
        });
        d.look = true;
        assert_eq!(export_recovery(&d, &parent.join("look-only").to_string_lossy()).unwrap_err().0, crate::session::LOOK_ONLY);
        assert!(!parent.join("look-only").exists());
        std::fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn a_recorded_godot_recovery_copy_can_pass_through_two_native_worlds() {
        // record_profile.gd writes this with the actual Godot Profile.save_recovery_copy.
        // The separate Godot CI job regenerates the recording and compares every byte.
        let recording: Value = serde_json::from_str(include_str!("../cases/godot-profile.json")).unwrap();
        let case = recording["cases"].as_array().unwrap().iter()
            .find(|c| c["name"] == "a new profile").unwrap();
        let original = case["steps"].as_array().unwrap().iter()
            .filter(|step| step["op"] == "recovery")
            .filter_map(|step| step["want"].as_str()).nth(1).unwrap();
        let expected = Profile::of(original);
        assert_eq!(expected.section("notes").len(), 2);
        assert_eq!(expected.section("notes")["First"], "One line.");
        assert_eq!(expected.section("bays")["E:0"], "Freight");
        assert_eq!(expected.section("a_new_section")["kept"], json!([1.0, 2.5, null, true]));
        assert!(expected.section("worker_handoff").is_empty());
        assert_eq!(expected.section("workbench")["paused"], true);
        let canonical = expected.recovery_copy().unwrap();
        let parent = std::env::temp_dir().join(format!("liminal-recorded-recovery-{}", liminal_base::ids::uuid()));
        std::fs::create_dir(&parent).unwrap();
        let source = parent.join("profile.json");
        std::fs::write(&source, original).unwrap();
        let mut first = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let mut second = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let reviewed = look_in(&source.to_string_lossy()).unwrap();
        assert_eq!(check_recovery(&source.to_string_lossy()).unwrap(),
            json!({"version":1,"ok":true,"notes":2,"tasks":0,"queued":0,"interrupted_on_reopen":0}));
        assert!(!used(&first));
        take(&mut first, &reviewed, false).unwrap();
        let native = std::fs::read(at(&first)).unwrap();
        assert_eq!(native, canonical.as_bytes());
        let destination = parent.join("export");
        export_recovery(&first, &destination.to_string_lossy()).unwrap();
        let exported = destination.join("profile.json");
        let bytes = std::fs::read(&exported).unwrap();
        // Reloading the Godot JSON can normalize numerical spelling; compare the entire
        // canonical recovery state and all its fields, not just notes or a count.
        let exported_profile = Profile::of(std::str::from_utf8(&bytes).unwrap());
        assert_eq!(exported_profile.state, Profile::of(&canonical).state);
        assert_eq!(bytes, canonical.as_bytes());
        take(&mut second, &look_in(&exported.to_string_lossy()).unwrap(), false).unwrap();
        assert_eq!(std::fs::read(at(&second)).unwrap(), native);
        assert_eq!(std::fs::read(at(&first)).unwrap(), native);
        assert_eq!(std::fs::read(&source).unwrap(), original.as_bytes());
        assert_eq!(std::fs::read(&exported).unwrap(), bytes);
        assert_eq!(check_recovery(&exported.to_string_lossy()).unwrap(),
            json!({"version":1,"ok":true,"notes":2,"tasks":0,"queued":0,"interrupted_on_reopen":0}));
        std::fs::remove_dir_all(parent).unwrap();
    }

    #[test]
    fn checking_a_renamed_recovery_file_reports_only_counts_and_never_adopts_it() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let parent = std::env::temp_dir().join(format!("liminal-rail-check-{}", liminal_base::ids::uuid()));
        std::fs::create_dir(&parent).unwrap();
        let file = parent.join("renamed.JSON");
        let path = file.to_string_lossy();
        let mut p = Profile::new();
        p.set_value("notes", "Private journal", json!("Never show my text")).unwrap();
        let task = |id: f64, state: &str| json!({"id":id, "title":"Private title", "recipe":"fixture", "crew":"June", "note":"", "after":0.0, "state":state, "result":{}});
        p.set_value("workbench", "", json!({"next":3.0, "paused":true, "tasks":[task(1.0,"queued"),task(2.0,"running")], "events":[]})).unwrap();
        let text = p.recovery_copy().unwrap();
        std::fs::write(&file, &text).unwrap();
        assert_eq!(check_recovery(&path).unwrap(), json!({"version":1,"ok":true,"notes":1,"tasks":2,"queued":1,"interrupted_on_reopen":1}));
        assert_eq!(std::fs::read_to_string(&file).unwrap(), text);
        assert!(!used(&d));
        read(&mut d, |p, _, _| assert!(p.section("notes").is_empty()));
        assert!(!used(&d));
        // A check is not an import: the explicit import retains its recognized names.
        assert!(look_in(&path).is_err());
        let lease = profile::lease_of(&file);
        std::fs::create_dir(&lease).unwrap();
        assert!(check_recovery(&path).unwrap_err().0.contains("Close the Godot writer"));
        std::fs::remove_dir(&lease).unwrap();
        let named = parent.join("profile.json");
        let mut active = Profile::of(&text);
        let mut board = Value::Object(active.section("workbench").clone());
        board["paused"] = json!(false);
        active.set_value("workbench", "", board).unwrap();
        std::fs::write(&named, active.saved().unwrap()).unwrap();
        assert!(look_in(&named.to_string_lossy()).unwrap_err().0.contains("paused recovery copy"));
        assert!(check_recovery(&named.to_string_lossy()).is_err());
        #[cfg(any(unix, windows))] {
            let alias = parent.join("alias.json");
            std::fs::hard_link(&file, &alias).unwrap();
            assert!(check_recovery(&alias.to_string_lossy()).is_err());
            std::fs::remove_file(alias).unwrap();
        }
        std::fs::write(&file, b"{\"version\":1,\"notes\":{\"bad\":\"\xff\"}}").unwrap();
        assert!(check_recovery(&path).is_err());
        assert!(!used(&d));
        std::fs::remove_dir_all(parent).unwrap();
    }

}
