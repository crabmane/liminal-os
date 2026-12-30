//! What the worlds of the railway keep: one file in the world's own folder, with the exact text and
//! under the limits of a Godot 2D profile (`liminal_worlds::profile`). It is written whole through a
//! temporary file, refused when it is a link, and never written over when it cannot be read. A copy of
//! a Godot profile can be taken in from a typed path: the file is read once, shown, and never written.
//! Not in a backup of the Time Machine yet, whose format names every file it holds; the screen says so.
use crate::session::Desk;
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
            if m.len() > profile::MAX_BYTES as u64 { return Err("The file of the railway's worlds is larger than 1 MiB, so it was not read and nothing will be written over it.".into()); }
        }
        _ => return Err(LINK.into()),
    }
    if liminal_core::reading::private_file_present(file).ok() != Some(true) { return Err(LINK.into()); }
    match liminal_core::reading::private_snapshot(file, profile::MAX_BYTES as u64) {
        Ok(Some(bytes)) => String::from_utf8(bytes).map(|t| Some(t.strip_prefix('\u{feff}').map(str::to_owned).unwrap_or(t))).map_err(|_| "The file of the railway's worlds could not be read, so nothing will be written over it.".into()),
        _ => Err("The file of the railway's worlds could not be read, so nothing will be written over it.".into()),
    }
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
pub struct Found { pub from: String, text: String, pub lines: Vec<String> }
/// Checks a selected recovery JSON without adopting it or displaying its private contents.
pub fn check_recovery(typed: &str) -> Res<Value> {
    let path = Path::new(typed.trim());
    if !path.is_absolute() || !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("json")) {
        fail!("Choose an existing local recovery JSON file.");
    }
    let bytes = liminal_core::reading::private_snapshot(path, profile::MAX_BYTES as u64)?
        .ok_or_else(|| Fail::new("Choose an existing local recovery JSON file."))?;
    let text = std::str::from_utf8(&bytes).map_err(|_| Fail::new("The file is unreadable, too large, or incompatible with this profile reader."))?;
    liminal_worlds::recovery_check::inspect_profile(&Profile::of(text))
}
/// Reads the file once. Only the file itself: no link, no folder, no more than a profile may hold.
pub fn look_in(typed: &str) -> Res<Found> {
    let path = Path::new(typed.trim());
    let recovery = path.file_name().is_some_and(|n| n == "profile.json");
    if !path.is_absolute() || (!recovery && path.file_name().is_none_or(|n| n != "colony-v1.json")) { fail!("Type the whole path of a file named colony-v1.json, from the top folder down."); }
    let meta = std::fs::symlink_metadata(path).map_err(|_| Fail::new("There is no such file."))?;
    if !meta.is_file() { fail!("That is a link or a folder, not the profile file itself, so it was not read."); }
    if meta.len() > profile::MAX_BYTES as u64 { fail!("Local profile is too large."); }
    let bytes = liminal_core::reading::private_snapshot(path, profile::MAX_BYTES as u64)?
        .ok_or_else(|| Fail::new("There is no such file."))?;
    let text = std::str::from_utf8(&bytes).map_err(|_| Fail::new("Local profile is not valid UTF-8. It was not taken."))?;
    let p = Profile::of(text);
    if !p.load_error.is_empty() { fail!("{}", p.load_error.replace(" The app will not write it.", " It was not taken.")); }
    // Godot's Save Recovery Copy names the file profile.json. Accept that name only
    // for a genuinely paused, readable board without any saved one-use authority.
    if recovery {
        liminal_worlds::recovery_check::inspect_profile(&p)?;
    }
    // The copy with its one-use approval taken out and its board paused, as that edition makes one.
    let text = p.recovery_copy()?;
    let mut lines = facts(&p);
    if recovery { lines.insert(0, "Paused Godot recovery copy — no saved worker approval.".into()); }
    if profile::occupied(path) { lines.push("A Godot window is using this profile now, or was cut off while it did. What it saves later is not in this copy.".into()); }
    Ok(Found { from: path.display().to_string(), text, lines })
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
/// Takes what was shown. What is here already is only set aside when the person said so.
pub fn take(d: &mut Desk, found: &Found, aside: bool) -> Res<String> {
    take_with(d, found, aside, files::replace)
}
/// Keep the old bytes at their live path until the new file is completely written.
fn take_with(d: &mut Desk, found: &Found, aside: bool, replace: impl FnOnce(&Path, &str) -> Res<()>) -> Res<String> {
    use std::io::Write;
    d.may()?;
    let file = at(d);
    let mut kept = String::new();
    if used(d) && !aside { fail!("This world already keeps worlds of the railway, so the copy was not taken. Nothing was changed."); }
    let before = liminal_core::reading::private_snapshot(&file, profile::MAX_BYTES as u64)?;
    if let Some(bytes) = &before {
        if !aside { fail!("This world already keeps worlds of the railway, so the copy was not taken. Nothing was changed."); }
        let old = file.with_file_name(format!("railway-until-{}.json", d.clock.now()));
        let mut how = std::fs::OpenOptions::new();
        how.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut how, 0o600);
        let mut backup = match how.open(&old) {
            Ok(f) => f,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => fail!("Something was set aside this very moment. Try again."),
            Err(e) => return Err(e.into()),
        };
        // A failed copy cannot remove or modify the original. Try to remove a partial backup before reporting failure.
        let wrote = backup.write_all(bytes).and_then(|()| backup.sync_all());
        drop(backup);
        if let Err(e) = wrote { let _ = std::fs::remove_file(&old); return Err(e.into()); }
        kept = format!(" What was here is kept beside it as {}.", old.file_name().unwrap_or_default().to_string_lossy());
    }
    if liminal_core::reading::private_snapshot(&file, profile::MAX_BYTES as u64)? != before {
        fail!("The railway file changed while the copy was prepared. Nothing was replaced.");
    }
    if let Err(e) = replace(&file, &found.text) {
        fail!("The new railway copy could not be saved: {e}.{kept}");
    }
    d.rail.held = None;
    d.touched();
    Ok(format!("The copy was taken in. The Godot profile itself was only read. Its approval for a worker did not come with it, and its task board is paused.{kept}"))
}
/// Save just the railway profile in a newly created folder named by the owner.
/// A Godot recovery file is paused, has no one-use worker authority, and may contain private notes.
pub fn export_recovery(d: &Desk, folder: &str) -> Res<String> {
    d.may()?;
    let text = on_disk(&at(d)).map_err(Fail::new)?.ok_or_else(|| Fail::new("This world has no saved railway file to export."))?;
    let p = Profile::of(&text);
    let copy = p.recovery_copy()?;
    liminal_worlds::recovery_check::inspect_profile(&Profile::of(&copy))?;
    let to = crate::session::new_outside(&d.root, folder)?;
    match std::fs::symlink_metadata(&to) {
        Ok(_) => fail!("Choose a new folder; nothing was overwritten."),
        Err(e) if files::missing(&e) => {}
        Err(e) => return Err(e.into()),
    }
    files::make_private_dir(&to)?;
    // The new folder contains only this file; the existing writer uses a synced temporary.
    files::replace(&to.join("profile.json"), &copy)?;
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
        assert_eq!(look_in("colony-v1.json").unwrap_err().0, "Type the whole path of a file named colony-v1.json, from the top folder down.");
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
    fn a_godot_recovery_copy_can_be_previewed_and_adopted_without_changing_the_source() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let from = std::env::temp_dir().join(format!("liminal-godot-recovery-{}", liminal_base::ids::uuid()));
        std::fs::create_dir(&from).unwrap();
        let file = from.join("profile.json");
        let mut p = Profile::new();
        p.set_value("notes", "arrival", json!("Keep my note")).unwrap();
        p.set_value("worker_handoff", "", json!({"task":1})).unwrap();
        let recovery = p.recovery_copy().unwrap();
        std::fs::write(&file, &recovery).unwrap();
        let found = look_in(&file.display().to_string()).unwrap();
        assert!(found.lines[0].contains("Paused Godot recovery copy"));
        assert!(!used(&d));
        take(&mut d, &found, false).unwrap();
        read(&mut d, |p, _, _| {
            assert_eq!(p.section("notes")["arrival"], "Keep my note");
            assert_eq!(p.section("workbench")["paused"], true);
            assert!(p.section("worker_handoff").is_empty());
        });
        assert_eq!(std::fs::read_to_string(&file).unwrap(), recovery);
        // Same filename is not enough: an active or granted profile must not pass as a recovery.
        std::fs::write(&file, p.saved().unwrap()).unwrap();
        assert!(look_in(&file.display().to_string()).is_err());
        let mut granted = Profile::of(&recovery);
        granted.set_value("worker_handoff", "", json!({"task":1})).unwrap();
        std::fs::write(&file, granted.saved().unwrap()).unwrap();
        assert!(look_in(&file.display().to_string()).unwrap_err().0.contains("worker approval"));
        let mut active = Profile::of(&recovery);
        active.set_value("workbench", "paused", json!(false)).unwrap();
        std::fs::write(&file, active.saved().unwrap()).unwrap();
        assert!(look_in(&file.display().to_string()).unwrap_err().0.contains("paused recovery copy"));
        std::fs::write(&file, b"{\"version\":1,\"notes\":{\"bad\":\"\xff\"}}").unwrap();
        assert!(look_in(&file.display().to_string()).unwrap_err().0.contains("UTF-8"));
        std::fs::remove_dir_all(from).unwrap();
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn a_hardlinked_godot_profile_is_not_previewed() {
        let from = std::env::temp_dir().join(format!("liminal-godot-link-{}", liminal_base::ids::uuid()));
        std::fs::create_dir(&from).unwrap();
        let outside = from.join("outside.json");
        let chosen = from.join("colony-v1.json");
        let recovery = Profile::new().recovery_copy().unwrap();
        std::fs::write(&outside, &recovery).unwrap();
        std::fs::hard_link(&outside, &chosen).unwrap();
        assert!(look_in(&chosen.display().to_string()).is_err());
        assert_eq!(std::fs::read_to_string(&outside).unwrap(), recovery);
        std::fs::remove_dir_all(from).unwrap();
    }

    #[test]
    fn a_failed_railway_adoption_keeps_the_live_file_and_its_backup() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let original = b"{broken historical bytes";
        let file = at(&d);
        std::fs::write(&file, original).unwrap();
        let found = Found { from: "fixture".into(), text: Profile::new().recovery_copy().unwrap(), lines: vec![] };
        let reason = take_with(&mut d, &found, true, |_, _| fail!("Injected write failure")).unwrap_err().0;
        assert!(reason.contains("Injected write failure") && reason.contains("kept beside it"));
        assert_eq!(std::fs::read(&file).unwrap(), original);
        assert_eq!(std::fs::read(file.with_file_name("railway-until-1800000000000.json")).unwrap(), original);
        assert!(take(&mut d, &found, true).unwrap_err().0.starts_with("Something was set aside"));
        assert_eq!(std::fs::read(&file).unwrap(), original);
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn a_hardlinked_live_railway_file_cannot_be_read_or_replaced_by_adoption() {
        let mut d = Desk::throwaway(Clock::fixed(1_800_000_000_000)).unwrap();
        let file = at(&d);
        let sentinel = d.root.join("outside-railway.json");
        let text = Profile::new().recovery_copy().unwrap();
        std::fs::write(&sentinel, &text).unwrap();
        std::fs::hard_link(&sentinel, &file).unwrap();
        assert_eq!(trouble(&mut d).as_deref(), Some(LINK));
        let found = Found { from: "fixture".into(), text, lines: vec![] };
        assert!(take(&mut d, &found, true).is_err());
        assert!(!file.with_file_name("railway-until-1800000000000.json").exists());
        assert_eq!(std::fs::read_to_string(&sentinel).unwrap(), found.text);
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
