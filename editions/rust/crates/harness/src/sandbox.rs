//! Checks in a sandbox, on Linux, with bubblewrap. Rust counterpart of `src/harness/sandbox.js`.
//!
//! Inside it a check has no network, sees the system's programs read-only, the project folder and an
//! empty home, and nothing else of the owner's files. .git is read-only there: the app runs Git in
//! that folder later, outside the box. The owner turns it on per world. While it is on, a check that
//! cannot be boxed does not run.
use crate::index::Harness;
use liminal_base::{fail, files, Fail, Res};
use std::collections::{BTreeSet, HashSet};
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const KEY: &str = "checks.sandbox";
const BWRAP: [&str; 3] = ["/usr/bin/bwrap", "/bin/bwrap", "/usr/local/bin/bwrap"]; // fixed: never the PATH a project could shape
const HOME: &str = "/tmp/home";
pub const NOT_HERE: &str = "There is no sandbox for checks on this system.";
const LOOK_MAX: usize = 500_000;

impl Harness {
    pub fn sandbox_on(&self) -> Res<bool> { Ok(self.db().value("SELECT value FROM settings WHERE key=?", &[KEY.into()])? == "on") }
    pub fn set_sandbox(&self, on: bool) -> Res<()> { self.run("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", &[KEY.into(), if on { "on" } else { "off" }.into()]) }
    /// What an approval says about where a check runs.
    pub(crate) fn sandbox_words(&self) -> Res<&'static str> { Ok(if self.sandbox_on()? { "runs in a sandbox with no network, where .git is read-only" } else { "runs as you, not in a sandbox" }) }
}

/// Where a folder sits under home, or nothing when it is outside it.
fn under(home: &Path, dir: &Path) -> Option<Vec<String>> { dir.strip_prefix(home).ok().map(|p| p.iter().map(|x| x.to_string_lossy().into_owned()).collect()) }
/// Too broad to show a check: home or above it, a dot-folder such as ~/.cargo, or ~/.local/share.
fn broad(dir: &Path, home: &Path) -> bool {
    home.starts_with(dir) || under(home, dir).is_some_and(|p| p[0].starts_with('.') && (p.len() == 1 || p.len() == 2 && ["share", "lib", "state"].contains(&p[1].as_str())))
}
/// The package under node_modules that a file belongs to.
fn package(file: &Path) -> Option<PathBuf> {
    let all: Vec<_> = file.components().collect();
    let part = |i: usize| all.get(i).map(|c| c.as_os_str().to_string_lossy().into_owned());
    (1..all.len()).rev().filter(|i| part(*i).as_deref() == Some("node_modules")).find_map(|i| {
        let end = if part(i + 1).is_some_and(|s| s.len() > 1 && s.starts_with('@')) && all.len() > i + 3 { i + 2 } else { i + 1 };
        (all.len() > end + 1).then(|| all[..=end].iter().collect())
    })
}
/// The folders a program needs beside /usr. Its install folder is taken whole (node's lib beside its
/// bin). Under home that is only done for a folder that is plainly one install, never ~/.local or the
/// like: then just the bin folder, and the package the program belongs to.
fn program_binds(program: &Path, home: &Path) -> Vec<PathBuf> {
    let real = files::real(program).unwrap_or_else(|_| program.into());
    let homes: Vec<PathBuf> = std::iter::once(home.to_owned()).chain(files::real(home)).collect();
    let mut out: Vec<PathBuf> = Vec::new();
    for file in [program, &real] {
        if file.starts_with("/usr") { continue; }
        let bin = file.parent().unwrap_or(file);
        let mut dir = if bin.file_name().is_some_and(|n| n == "bin") { bin.parent().unwrap_or(bin) } else { bin };
        let wide = |d: &Path| homes.iter().any(|h| broad(d, h));
        // A folder right in home is taken for one install only when its name carries a version.
        let bare = homes.iter().any(|h| under(h, dir).is_some_and(|p| p.len() == 1 && !p[0].contains(|c: char| c.is_ascii_digit())));
        if dir != bin && (wide(dir) || bare) { dir = bin; }
        let mut add = |p: PathBuf| if !out.contains(&p) { out.push(p); };
        add(if wide(dir) { file.into() } else { dir.into() });
        if let Some(p) = package(file).filter(|_| homes.iter().any(|h| file.starts_with(h))) { add(p); }
    }
    out
}

#[derive(Clone, PartialEq)]
struct Entry { id: (u64, u64), link: bool }
#[cfg(unix)]
fn identity(m: &fs::Metadata) -> (u64, u64) { use std::os::unix::fs::MetadataExt; (m.dev(), m.ino()) }
#[cfg(not(unix))]
fn identity(_: &fs::Metadata) -> (u64, u64) { (0, 0) }
/// Every .git below the project folder, with its identity, so a swapped one counts as new; and
/// whether the whole folder could be looked through.
fn git_entries(root: &Path) -> (Vec<(PathBuf, Entry)>, bool) {
    let (mut found, mut todo, mut seen) = (Vec::new(), vec![root.to_owned()], 0);
    while let Some(dir) = todo.pop() {
        let list = fs::read_dir(&dir).or_else(|e| {
            #[cfg(unix)]
            if e.kind() == std::io::ErrorKind::PermissionDenied { fs::set_permissions(&dir, std::os::unix::fs::PermissionsExt::from_mode(0o700))?; return fs::read_dir(&dir); }
            Err(e)
        });
        for e in list.into_iter().flatten().flatten() {
            seen += 1;
            if seen > LOOK_MAX { return (found, false); }
            if e.file_name() == ".git" { if let Ok(m) = fs::symlink_metadata(e.path()) { found.push((e.path(), Entry { id: identity(&m), link: m.file_type().is_symlink() })); } }
            else if e.file_type().is_ok_and(|t| t.is_dir()) { todo.push(e.path()); }
        }
    }
    (found, true)
}
/// The renamed folder keeps itself out of the project's commits. A link the check left there is
/// removed, not followed. Where this fails it only shows as new files.
fn hide(dir: &Path) {
    if !fs::symlink_metadata(dir).is_ok_and(|m| m.is_dir()) { return; }
    let file = dir.join(".gitignore");
    let _ = if fs::symlink_metadata(&file).is_ok_and(|m| m.is_dir()) { fs::remove_dir_all(&file) } else { fs::remove_file(&file) };
    if let Ok(mut f) = fs::OpenOptions::new().write(true).create_new(true).open(&file) { let _ = std::io::Write::write_all(&mut f, b"*\n"); }
}
/// The empty file that holds the name .git while a boxed check runs.
pub(crate) fn placeholder(file: &Path) -> bool { fs::symlink_metadata(file).is_ok_and(|m| m.is_file() && m.len() == 0) }

/// Around one boxed check. Before: every .git there is gets mounted read-only, and where the project
/// has none an empty file holds the name so that none can be made. After: a .git the check made deeper
/// down is renamed, so that nothing later trusts it; one that was only moved keeps its name.
pub(crate) struct Guard { root: PathBuf, before: Vec<(PathBuf, Entry)>, pub keep: Vec<PathBuf> }
impl Guard {
    pub fn new(root: &Path) -> Res<Self> {
        let own = root.join(".git");
        let mut new = fs::OpenOptions::new();
        new.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut new, 0o444);
        if let Err(e) = new.open(&own) { if e.kind() != std::io::ErrorKind::AlreadyExists { return Err(e.into()); } }
        if fs::symlink_metadata(&own)?.file_type().is_symlink() { fail!("The check did not run. The project's .git is a link, which the sandbox cannot protect."); }
        let (before, all) = git_entries(root);
        if !all { fail!("The check did not run. The project folder is too large to look through for .git folders."); }
        let keep = before.iter().filter(|(_, e)| !e.link).map(|(p, _)| p.clone()).collect();
        Ok(Self { root: root.into(), before, keep })
    }
    /// `alone` says no other check still needs the file that holds the name.
    pub fn after(&self, alone: bool) -> String {
        let (own, mut notes) = (self.root.join(".git"), Vec::new());
        if alone && placeholder(&own) { let _ = fs::remove_file(&own); }
        let (now, all) = git_entries(&self.root);
        if !all { notes.push("The project folder is now too large to look through for new .git folders.".to_owned()); }
        // A link is left out: it is not mounted, so the number it frees could be taken by a new folder.
        let known: HashSet<_> = self.before.iter().filter(|(_, e)| !e.link).map(|(_, e)| e.id).collect();
        let name = |p: &Path| p.strip_prefix(&self.root).unwrap_or(p).to_string_lossy().replace('\\', "/");
        for (file, e) in now {
            if file == own || known.contains(&e.id) || self.before.iter().any(|(p, b)| *p == file && b.id == e.id) { continue; }
            let as_named = |n: usize| { let mut t: OsString = file.clone().into(); t.push("-from-check"); if n > 1 { t.push(format!("-{n}")); } PathBuf::from(t) };
            let to = (1..).map(as_named).find(|p| !p.exists()).unwrap_or_else(|| as_named(1));
            notes.push(if fs::rename(&file, &to).is_ok() { hide(&to); format!("The check made {}. It was renamed to {} so that Git does not trust it.", name(&file), name(&to)) } else { format!("The check made {}, and it could not be renamed. Look at it before using Git there.", name(&file)) });
        }
        notes.iter().map(|n| format!("\n[{n}]")).collect()
    }
}

/// What one boxed program may see. `exists` and `link` look at the system; a test puts its own there.
pub struct View<'a> { pub cwd: Option<&'a Path>, pub env: &'a [(String, String)], pub keep: &'a [PathBuf], pub network: bool, pub home: &'a Path, pub exists: &'a dyn Fn(&Path) -> bool, pub link: &'a dyn Fn(&Path) -> Option<String> }
/// The arguments of bwrap for one program.
pub fn box_args(program: &Path, args: &[String], b: &View<'_>) -> Vec<String> {
    let s = |p: &Path| p.to_string_lossy().into_owned();
    // No capabilities: as root a check could otherwise unmount the read-only .git and write under it.
    let mut a: Vec<String> = ["--unshare-all", "--cap-drop", "ALL"].map(Into::into).to_vec();
    if b.network { a.push("--share-net".into()); }
    let mut add = |l: &[&str]| a.extend(l.iter().map(|x| (*x).to_owned()));
    add(&["--die-with-parent", "--new-session", "--ro-bind", "/usr", "/usr"]);
    for dir in ["/bin", "/sbin", "/lib", "/lib32", "/lib64"] {
        if let Some(to) = (b.link)(Path::new(dir)) { add(&["--symlink", &to, dir]); } else if (b.exists)(Path::new(dir)) { add(&["--ro-bind", dir, dir]); }
    }
    for f in ["/etc/ld.so.cache", "/etc/alternatives"].into_iter().chain(["/etc/ssl", "/etc/resolv.conf"].into_iter().filter(|_| b.network)) { add(&["--ro-bind-try", f, f]); }
    add(&["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--dir", HOME]);
    for dir in program_binds(program, b.home) { add(&["--ro-bind", &s(&dir), &s(&dir)]); }
    if let Some(cwd) = b.cwd {
        add(&["--bind", &s(cwd), &s(cwd)]);
        let own = cwd.join(".git");
        let mut told = BTreeSet::new();
        for git in (b.exists)(&own).then_some(&own).into_iter().chain(b.keep) { if told.insert(git) { add(&["--ro-bind", &s(git), &s(git)]); } }
        add(&["--chdir", &s(cwd)]);
    }
    add(&["--clearenv"]);
    for (k, v) in b.env {
        let up = k.to_uppercase();
        if !up.starts_with("XDG_") && !["HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "TMP", "TEMP", "TMPDIR"].contains(&up.as_str()) { add(&["--setenv", k, v]); }
    }
    add(&["--setenv", "HOME", HOME, "--setenv", "TMPDIR", "/tmp", "--", &s(program)]);
    a.extend(args.iter().cloned());
    a
}
pub(crate) fn args_here(program: &Path, args: &[String], cwd: Option<&Path>, env: &[(String, String)], keep: &[PathBuf]) -> Vec<String> {
    let home = std::env::var_os("HOME").filter(|h| !h.is_empty()).map_or_else(|| PathBuf::from("/root"), PathBuf::from);
    box_args(program, args, &View { cwd, env, keep, network: false, home: &home, exists: &|p| p.exists(), link: &|p| fs::read_link(p).ok().map(|t| t.to_string_lossy().into_owned()) })
}
/// Once per run of the app: the program that boxes, or why there is none. A trial in the same view must work.
pub fn probe() -> &'static Result<PathBuf, String> {
    static PROBED: OnceLock<Result<PathBuf, String>> = OnceLock::new();
    PROBED.get_or_init(|| {
        if !cfg!(target_os = "linux") { return Err(NOT_HERE.into()); }
        let Some(bwrap) = BWRAP.iter().map(PathBuf::from).find(|f| f.exists()) else { return Err("The sandbox program bubblewrap (bwrap) is not installed.".into()) };
        let mut trial = std::process::Command::new(&bwrap);
        trial.args(args_here(Path::new("/usr/bin/true"), &[], None, &[], &[])).env_clear();
        let why = match crate::devtools::run_program(&mut trial, None, 5000, 1 << 20) { Ok(o) if o.code == Some(0) => return Ok(bwrap), Ok(o) => o.err, Err(e) => e.0 };
        let why = liminal_base::js::trim(&why);
        Err(format!("This system would not start a sandbox: {}", if why.is_empty() { "no reason given" } else { liminal_base::js::head(why, 200) }))
    })
}
pub(crate) fn refusal(why: &str) -> Fail { Fail(format!("The check did not run. Checks are set to run in a sandbox. {why}")) }

#[cfg(all(test, unix))]
#[test]
fn a_git_folder_a_check_makes_is_set_aside() {
    let root = std::env::temp_dir().join(format!("liminal-guard-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(root.join("known/.git")).expect("made");
    let g = Guard::new(&root).expect("guards");
    let mut keep = g.keep.clone();
    keep.sort();
    assert_eq!((placeholder(&root.join(".git")), keep), (true, vec![root.join(".git"), root.join("known/.git")]));
    fs::create_dir_all(root.join("sub/.git")).expect("made");
    fs::create_dir_all(root.join("sub/.git-from-check")).expect("made");
    fs::rename(root.join("known"), root.join("moved")).expect("moved");
    assert_eq!(g.after(false), "\n[The check made sub/.git. It was renamed to sub/.git-from-check-2 so that Git does not trust it.]");
    assert!(root.join("moved/.git").exists() && root.join(".git").exists());
    assert_eq!(fs::read_to_string(root.join("sub/.git-from-check-2/.gitignore")).expect("hidden"), "*\n");
    assert_eq!((g.after(true).as_str(), root.join(".git").exists()), ("", false));
    fs::remove_file(root.join(".git")).ok();
    std::os::unix::fs::symlink("moved", root.join(".git")).expect("linked");
    assert_eq!(Guard::new(&root).err().map(|e| e.0).as_deref(), Some("The check did not run. The project's .git is a link, which the sandbox cannot protect."));
    let _ = fs::remove_dir_all(&root);
}
