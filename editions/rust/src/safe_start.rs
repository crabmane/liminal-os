//! Safe mode, the marks that say whether a start finished, and the words for worlds that cannot be
//! opened. Counterpart of `src/desktop/safe-start.js` and `start-failure.js`.
//! Not here: what the original does when a page or the graphics process dies. This edition is one
//! process, so when that dies the window is gone with it, and the marks are what is left.
use liminal_base::{files, js, json, Value};
use liminal_core::multiverse::{Broken, OpenFail};
use std::path::{Path, PathBuf};

pub const FILE: &str = "start.json";
pub const SAFE_WORDS: &str = "Safe mode is on. Restart the app to run agents.";
pub const SAFE_CITY: &str = "Safe mode is on. Restart the app to change the city graphics.";
const LIMIT: u64 = 4096;
const KEEP: usize = 3;
/// How long a window must have been open before its start counts as finished.
pub const FINISHED: std::time::Duration = std::time::Duration::from_secs(15);
pub fn wanted(asked: bool, env: Option<std::ffi::OsString>) -> bool { asked || env.is_some_and(|v| v == "1") }

/// The starts before this one, or nothing where the file cannot be read. A damaged file is left as it is
/// (the health check names it) and counts as no history.
fn read(root: &Path) -> Option<Vec<Value>> {
    let file = root.join(FILE);
    match std::fs::symlink_metadata(&file) {
        Err(e) if files::missing(&e) => return Some(vec![]),
        Ok(m) if m.is_file() && m.len() <= LIMIT => {}
        _ => return None,
    }
    let v = files::read_text(&file, LIMIT).ok().flatten().and_then(|t| js::parse(&t))?;
    let all = v["starts"].as_array().filter(|l| l.iter().all(|s| s["at"].is_number() && s["finished"].is_boolean()))?;
    Some(all[all.len().saturating_sub(KEEP)..].iter().map(|s| json!({ "at": s["at"], "finished": s["finished"] })).collect())
}
/// True when the last two starts both did not finish: the owner is then asked how to start.
pub fn ask(root: &Path) -> bool { read(root).is_some_and(|l| l.len() >= 2 && l[l.len() - 2..].iter().all(|s| s["finished"] == false)) }
/// One start that goes on; never one that found the profile taken by another window.
pub struct Marks { root: PathBuf, before: Option<Vec<Value>>, at: i64 }
impl Marks {
    pub fn begin(root: &Path, now: i64) -> Self { let m = Self { root: root.into(), before: read(root), at: now }; m.save(false); m }
    pub fn finish(self) { self.save(true); }
    fn save(&self, finished: bool) {
        let Some(before) = &self.before else { return };
        let mut all = before.clone();
        all.push(json!({ "at": self.at, "finished": finished }));
        let from = all.len().saturating_sub(KEEP);
        let _ = files::replace(&self.root.join(FILE), &(js::stringify(&json!({ "starts": all[from..] })) + "\n")); // a full disk must not stop the app
    }
}

/// What the owner is told when the saved worlds cannot be opened. Words with a path in them are the
/// system's, so they are left out.
pub fn failure(f: &OpenFail, root: &Path) -> String {
    let (what, missing) = match &f.what { Broken::List => ("the list of worlds (.multiverse/catalogue.json)".to_owned(), false), Broken::World { label, missing } => (if label.is_empty() { "a saved world".into() } else { format!("the world “{label}”") }, *missing) };
    let aside = match (&f.what, missing) {
        (Broken::List, _) => "Or move .multiverse/catalogue.json out of the profile folder and start again: only the first world is then listed, and the other world folders stay in .multiverse.",
        (_, true) => "Its folder is gone from .multiverse. Put the folder back if you moved it.",
        _ => "Or move that world’s damaged database out of its folder and start again: that world then starts empty.",
    };
    let mut all = vec![if missing { format!("The folder of {what} is missing.") } else { format!("Could not open {what}.") }];
    if !f.error.0.contains(['/', '\\']) && !f.error.0.is_empty() { all.push(format!("Reason: {}", js::head(&f.error.0, 200))); }
    all.extend(["Nothing was deleted or reset.".into(), format!("Profile folder: {}", root.display()),
        format!("What you can do: start this app with LIMINAL_NATIVE_PROFILE set to a new folder, open the Time Machine there and bring a backup back as a world. {aside}")]);
    all.join("\n\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::Fail;
    struct Room(PathBuf);
    impl Room { fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-start-{}", liminal_base::ids::uuid())); std::fs::create_dir_all(&at).unwrap(); Self(at) } fn text(&self) -> String { std::fs::read_to_string(self.0.join(FILE)).unwrap() } }
    impl Drop for Room { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }
    #[test]
    fn two_starts_that_did_not_finish_are_asked_about_and_a_finished_one_ends_that() {
        let r = Room::new();
        assert!(!ask(&r.0));
        Marks::begin(&r.0, 1);
        assert!(!ask(&r.0));
        let second = Marks::begin(&r.0, 2);
        assert!(ask(&r.0));
        second.finish();
        assert!(!ask(&r.0));
        assert_eq!(r.text(), "{\"starts\":[{\"at\":1,\"finished\":false},{\"at\":2,\"finished\":true}]}\n");
        for n in 3..6 { Marks::begin(&r.0, n); }
        assert!(ask(&r.0) && !r.text().contains("\"at\":2"), "the last three are kept");
        // What cannot be read is no history, and is not written over.
        for bad in ["{", "{\"starts\":[{\"at\":\"x\",\"finished\":false}]}"] { std::fs::write(r.0.join(FILE), bad).unwrap(); assert!(!ask(&r.0)); Marks::begin(&r.0, 9).finish(); assert_eq!(r.text(), bad); }
        assert!(wanted(true, None) && wanted(false, Some("1".into())) && !wanted(false, Some("0".into())) && !wanted(false, None));
    }
    #[test]
    fn worlds_that_cannot_be_opened_are_told_of_without_a_path_of_the_system() {
        let at = Path::new("/made/up");
        let t = failure(&OpenFail { error: Fail::new("file is not a database"), what: Broken::World { label: "Night Annex".into(), missing: false } }, at);
        assert!(t.starts_with("Could not open the world “Night Annex”.\n\nReason: file is not a database\n\nNothing was deleted or reset.\n\nProfile folder: /made/up\n\n") && t.ends_with("that world then starts empty."), "{t}");
        let t = failure(&OpenFail { error: Fail::new("unable to open database file: /made/up/mall.db"), what: Broken::World { label: String::new(), missing: true } }, at);
        assert!(t.starts_with("The folder of a saved world is missing.\n\nNothing was deleted") && !t.contains("mall.db"), "{t}");
        assert!(failure(&OpenFail { error: Fail::new("bad"), what: Broken::List }, at).contains("only the first world is then listed"));
    }
}
