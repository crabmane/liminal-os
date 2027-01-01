//! Development tools for a project's workspace: an isolated Git repository per project and the
//! project's checks (named test or build commands that the owner defines). Rust counterpart of
//! `src/harness/devtools.js`.
//!
//! Git always runs with an explicit --git-dir and --work-tree, from the harness folder, so it can never
//! reach a repository above the workspace. No shell, a scrubbed environment, hooks, fsmonitor, external
//! diff, text conversion and signing turned off, every network protocol refused, no remote kept.
//! Nothing is ever pushed or fetched: work leaves as a patch file.
//!
//! Checks are not a sandbox unless the owner turned that on (sandbox.rs). A check runs as the owner, in
//! the project folder, with the program the owner named, resolved to an absolute path outside the
//! workspaces, with only the environment variables a build tool needs. Only a person defines a check;
//! an agent can only ask to run one. The original is told when a check ends; here `poll_checks` looks,
//! and the runner calls it.
use crate::db::refused_write;
use crate::events::About;
use crate::index::{maybe, text, whole, Harness, Row, Task, ToolCall};
use crate::providers::Stop;
use crate::sandbox::{self, Guard};
use crate::tools::{inside, redact, repo_text, OUT_MAX};
use liminal_base::{clock, fail, files, ids, js, json, Fail, Res, Value};
use std::cell::RefCell;
use std::collections::HashMap;
use std::ffi::OsStr;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

const GIT_TIMEOUT_MS: u64 = 30_000;
const CLONE_TIMEOUT_MS: u64 = 10 * 60_000;
const DIFF_MAX: usize = 64 * 1024;
const PATCH_MAX: usize = 4 * 1024 * 1024;
const OUT_KEEP: usize = 16 * 1024;
const BUF_MAX: usize = 256 * 1024;
pub const MAX_CHECKS: i64 = 12;
pub const MAX_RUNNING: usize = 4;
const KEEP_CHECK_RUNS: i64 = 30;
const CHANGES_MAX: usize = 300;
const MB: u64 = 1024 * 1024;
/// The largest file a commit takes: Git reads and compresses each new file whole while the window
/// waits, and the repository would keep it forever.
pub const COMMIT_FILE_MAX: u64 = 50 * MB;
/// Every call that stages or lists the work tree starts from this pathspec. The part file of a bring-in
/// that is still running is never part of the project, whatever its .gitignore says.
const WORK_TREE: [&str; 2] = [":(top)", ":(top,exclude,glob,icase)media/.bring-in-*.part"];
const NESTED: &str = "nested repository, contents not checked";
const AUTHOR_EMAIL: &str = "colony@liminal.invalid";
const KEEP_ENV: &[&str] = &["PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC", "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "COMMONPROGRAMFILES", "TEMP", "TMP", "TMPDIR",
    "LANG", "LC_ALL", "LC_CTYPE", "TZ", "USER", "USERNAME", "LOGNAME", "TERM", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "NUMBER_OF_PROCESSORS"];

pub(crate) fn check_name(n: &str) -> bool { (1..=32).contains(&n.len()) && n.starts_with(|c: char| c.is_ascii_lowercase()) && n.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-') }
fn program_name(n: &str) -> bool { (1..=64).contains(&n.len()) && n.starts_with(|c: char| c.is_ascii_alphanumeric()) && n.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.+-".contains(&b)) }
type Env = Vec<(String, String)>;
/// Only what a build tool needs: no API keys, tokens or GIT_* settings reach a child process.
pub(crate) fn scrubbed_env() -> Env {
    let mut env: Env = std::env::vars_os().filter_map(|(k, v)| Some((k.into_string().ok()?, v.into_string().ok()?))).filter(|(k, _)| KEEP_ENV.contains(&k.to_uppercase().as_str())).collect();
    if cfg!(windows) { env.push(("NoDefaultCurrentDirectoryInExePath".into(), "1".into())); } // cmd.exe must not run programs from the project folder
    env
}
fn env_get(env: &Env, name: &str) -> Option<String> { env.iter().find(|(k, _)| k.to_uppercase() == name).map(|(_, v)| v.clone()).filter(|v| !v.is_empty()) }
/// A bare program name to an absolute file on PATH, skipping relative PATH entries and any folder
/// inside `avoid` (the workspaces). The current folder is never searched.
pub(crate) fn resolve_program(name: &str, env: &Env, avoid: &Path) -> Option<PathBuf> {
    if !program_name(name) { return None; }
    let avoid = files::real(avoid).unwrap_or_else(|_| avoid.into());
    let exts: Vec<String> = if cfg!(windows) && Path::new(name).extension().is_none() { env_get(env, "PATHEXT").unwrap_or_else(|| ".COM;.EXE;.BAT;.CMD".into()).split(';').filter(|e| !e.is_empty()).map(Into::into).collect() } else { vec![String::new()] };
    let runs = |f: &Path| fs::metadata(f).is_ok_and(|m| {
        #[cfg(unix)]
        if std::os::unix::fs::PermissionsExt::mode(&m.permissions()) & 0o111 == 0 { return false; }
        m.is_file()
    });
    std::env::split_paths(&env_get(env, "PATH")?).filter(|d| d.is_absolute()).filter_map(|d| files::real(&d).ok()).filter(|d| !d.starts_with(&avoid))
        .find_map(|d| exts.iter().map(|e| d.join(format!("{name}{e}"))).find(|f| runs(f)))
}
/// Git for Windows puts a small starter on PATH that runs the real git.exe and waits for it. Stopping
/// the starter leaves the real one at work, so a git that may be stopped for its time is the real one.
fn real_git(exe: PathBuf) -> PathBuf {
    if !cfg!(windows) || !exe.parent().and_then(Path::file_name).is_some_and(|n| n.eq_ignore_ascii_case("cmd") || n.eq_ignore_ascii_case("bin")) { return exe; }
    let Some(home) = exe.parent().and_then(Path::parent) else { return exe };
    ["mingw64", "clangarm64", "mingw32"].iter().map(|s| home.join(s).join("bin").join("git.exe")).find(|f| f.is_file()).unwrap_or(exe)
}
/// How a check starts. Windows runs .cmd and .bat files only through cmd.exe, so their arguments are
/// held to a character set cmd.exe does not interpret.
fn launch(exe: &Path, args: &[String], env: &Env) -> Res<Command> {
    #[cfg(windows)]
    if exe.extension().is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat")) {
        let path = exe.to_string_lossy();
        if path.contains(['"', '%', '^', '&', '|', '<', '>', '!']) { fail!("That program lives in a folder whose name cmd.exe would misread."); }
        if let Some(bad) = args.iter().find(|a| !a.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.:/\\=@+,".contains(&b))) { fail!("“{}” cannot be passed to a .cmd or .bat program safely. Use letters, digits and - _ . : / \\ = @ + , only.", js::head(bad, 40)); }
        let mut c = Command::new(env_get(env, "COMSPEC").map_or_else(|| Path::new(&env_get(env, "SYSTEMROOT").unwrap_or_else(|| "C:\\Windows".into())).join("System32").join("cmd.exe"), PathBuf::from));
        std::os::windows::process::CommandExt::raw_arg(&mut c, format!("/d /s /c \"\"{path}\"{}\"", args.iter().map(|a| format!(" {a}")).collect::<String>()));
        return Ok(c);
    }
    let _ = env;
    let mut c = Command::new(exe);
    c.args(args);
    Ok(c)
}
fn quiet(c: &mut Command) {
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(c, 0x0800_0000); // no console window
    let _ = c;
}
fn show(program: &str, args: &[String]) -> String {
    let safe = |a: &str| !a.is_empty() && a.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.:/\\=@+,".contains(&b));
    std::iter::once(program.to_owned()).chain(args.iter().map(|a| if safe(a) { a.clone() } else { js::quote(a) })).collect::<Vec<_>>().join(" ")
}
fn cut(s: &str, n: usize) -> String { if js::len(s) > n { format!("{}\n[cut at {n} characters]", js::head(s, n)) } else { s.into() } }
fn tail(s: &str, n: usize) -> String {
    let len = js::len(s);
    if len <= n { return s.into(); }
    let mut units = 0;
    let at = s.char_indices().find(|(_, c)| { let past = units >= len - n; units += c.len_utf16(); past }).map_or(s.len(), |(i, _)| i);
    format!("[first {} characters cut]\n{}", len - n, &s[at..])
}
/// Rounded up: 50 MB and one byte is not 50 MB.
fn size(n: u64) -> String { let m = n as f64 / MB as f64; if n >= 1024 * MB { format!("{} GB", js::num_text((m / 10.24).ceil() / 100.0)) } else { format!("{} MB", js::num_text((m * 10.0).ceil() / 10.0)) } }
fn count(n: usize) -> String { format!("{n} file{}", if n == 1 { "" } else { "s" }) }
type Big = Vec<(String, u64)>;
pub(crate) fn legible(s: &str) -> String { s.chars().map(|c| if c < ' ' || ('\u{7f}'..='\u{9f}').contains(&c) || crate::watch::hidden(c) || c == '\u{2800}' { '?' } else { c }).collect() }
/// The files a commit leaves out, by name, for a sentence. Names are the project's, not ours.
fn named(big: &Big, most: usize) -> String {
    let list: Vec<String> = big.iter().take(most).map(|(p, n)| { let p = legible(p); let len = js::len(&p); format!("{} ({})", if len > 80 { format!("…{}", String::from_utf16_lossy(&p.encode_utf16().skip(len - 79).collect::<Vec<_>>())) } else { p }, size(*n)) }).collect();
    list.join(", ") + &if big.len() > most { format!(" and {} more", big.len() - most) } else { String::new() }
}
pub(crate) fn left_out(big: &Big) -> String { format!("{} larger than {} {} left out of commits: {}.", count(big.len()), size(COMMIT_FILE_MAX), if big.len() == 1 { "is" } else { "are" }, named(big, 5)) }
fn big_json(big: &Big) -> Value { big.iter().map(|(p, n)| json!({ "path": p, "bytes": n })).collect() }

/// A signal to a check's whole process group. Use the native syscall on the supported Unix
/// platforms, without a second process or platform-dependent command-line parsing.
#[cfg(any(target_os = "linux", target_os = "macos"))]
fn signal(pid: u32, hard: bool) {
    use rustix::process::{kill_process_group, Pid, Signal};
    // Never interpret zero, a negative ID, or init as a process group.
    if let Some(group) = i32::try_from(pid).ok().filter(|p| *p > 1).and_then(Pid::from_raw) {
        let _ = kill_process_group(group, if hard { Signal::KILL } else { Signal::TERM });
    }
}
/// Windows uses taskkill as the desktop edition did; other Unix targets retain their system tool.
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
fn signal(pid: u32, hard: bool) {
    let mut c = if cfg!(windows) { let mut c = Command::new(Path::new(&std::env::var("SYSTEMROOT").unwrap_or_else(|_| "C:\\Windows".into())).join("System32").join("taskkill.exe")); c.args(["/pid", &pid.to_string(), "/T", "/F"]); c }
        else { let mut c = Command::new(if Path::new("/bin/kill").exists() { "/bin/kill" } else { "/usr/bin/kill" }); c.args([if hard { "-KILL" } else { "-TERM" }, "--", &format!("-{pid}")]); c };
    quiet(&mut c);
    let _ = c.env_clear().stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
}
fn alive(pid: i64) -> bool {
    if pid <= 0 { return false; }
    if Path::new("/proc/self").exists() { return Path::new(&format!("/proc/{pid}")).exists(); }
    let mut c = if cfg!(windows) { let mut c = Command::new("tasklist"); c.args(["/FI", &format!("PID eq {pid}"), "/NH"]); c } else { let mut c = Command::new("/bin/kill"); c.args(["-0", &pid.to_string()]); c };
    quiet(&mut c);
    c.env("LC_ALL", "C").stdin(Stdio::null()).output().is_ok_and(|o| if cfg!(windows) { String::from_utf8_lossy(&o.stdout).split_whitespace().any(|w| w == pid.to_string()) } else { o.status.success() || String::from_utf8_lossy(&o.stderr).to_lowercase().contains("not permitted") })
}

pub(crate) struct Ran { pub out: String, pub err: String, pub code: Option<i32> }
const TIMED_OUT: &str = "ETIMEDOUT";
const TOO_MUCH: &str = "ENOBUFS";
/// Runs a program to its end within a time and an output limit. Its environment is what the caller set.
pub(crate) fn run_program(c: &mut Command, input: Option<&str>, timeout_ms: u64, max: usize) -> Res<Ran> {
    quiet(c);
    let mut child = c.stdin(if input.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let (end, over) = (Instant::now() + Duration::from_millis(timeout_ms), std::sync::atomic::AtomicBool::new(false));
    let read = |from: Option<Box<dyn Read + Send>>| {
        let mut all = Vec::new();
        if let Some(f) = from { let _ = f.take(max as u64 + 1).read_to_end(&mut all); }
        if all.len() > max { over.store(true, std::sync::atomic::Ordering::SeqCst); }
        String::from_utf8_lossy(&all).into_owned()
    };
    let (stdin, stdout, stderr) = (child.stdin.take(), child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>), child.stderr.take().map(|s| Box::new(s) as Box<dyn Read + Send>));
    let (out, err, status) = std::thread::scope(|s| -> Res<_> {
        if let (Some(mut to), Some(text)) = (stdin, input) { s.spawn(move || { let _ = to.write_all(text.as_bytes()); }); }
        let (o, e) = (s.spawn(|| read(stdout)), s.spawn(|| read(stderr)));
        let (mut nap, mut late) = (Duration::from_micros(200), None);
        let status = loop {
            if let Some(s) = child.try_wait()? { break s; }
            if late.is_none() && (over.load(std::sync::atomic::Ordering::SeqCst) || Instant::now() >= end) { late = Some(if Instant::now() >= end { TIMED_OUT } else { TOO_MUCH }); child.kill()?; }
            std::thread::sleep(nap);
            nap = (nap * 2).min(Duration::from_millis(10));
        };
        let texts = (o.join().unwrap_or_default(), e.join().unwrap_or_default());
        if let Some(why) = late { fail!("{why}"); }
        Ok((texts.0, texts.1, status))
    })?;
    if over.into_inner() { fail!("{TOO_MUCH}"); }
    Ok(Ran { out, err, code: status.code() })
}

/// Who asked for a commit.
pub struct By<'a> { pub by: &'a str, pub author: Option<String>, pub agent: Option<&'a str>, pub task: Option<&'a str> }
#[derive(Clone)]
pub struct Commit { pub sha: String, pub files: usize, pub message: String, pub too_big: Big }
impl Commit {
    pub fn short(&self) -> &str { js::head(&self.sha, 7) }
    pub fn to_json(&self) -> Value { json!({ "sha": self.sha, "short": self.short(), "files": self.files, "message": self.message, "tooBig": big_json(&self.too_big) }) }
}
struct Made { commit: Commit, by: String, agent: Option<String>, task: Option<String> }
pub struct Logged { pub sha: String, pub short: String, pub author: String, pub at: i64, pub subject: String }
impl Logged { pub fn to_json(&self) -> Value { json!({ "sha": self.sha, "short": self.short, "author": self.author, "at": self.at, "subject": self.subject }) } }
pub(crate) struct Since { pub commits: Vec<Logged>, pub count: i64, pub rewritten: bool }
#[derive(Default)]
struct Own { excludes: String, attributes: String, safe: Vec<String>, filters: Vec<String> }
struct Work { branch: Value, changes: Vec<(String, String)>, too_big: Big }

/// What the record says of one run of a check: `owner` is the agent and the task it ran for.
struct Told { id: String, check: String, name: String, project: String, by: String, owner: (Option<String>, Option<String>), started: i64 }
/// One check at work, until its result is written.
struct Live {
    id: String, project: String, told: Told, timeout: i64,
    child: Child, readers: Vec<std::thread::JoinHandle<()>>, kept: Arc<Mutex<Vec<u8>>>, guard: Option<Guard>, end: Instant, why: Option<&'static str>, asked: Option<Instant>, hard: bool, stop: Option<Stop>,
    capture_stop: Arc<AtomicBool>, capture_incomplete: Arc<AtomicBool>,
    result: Option<Ended>,
}
struct Ended { status: &'static str, code: Option<i32>, text: String, at: i64 }

/// Checks have two private pipe readers. On supported Unix targets make each reader interruptible:
/// an escaped descendant may retain the write end even after the owned group is stopped.
#[cfg(any(target_os = "linux", target_os = "macos"))]
fn check_reader<R: Read + std::os::fd::AsFd + Send + 'static>(mut from: R, kept: Arc<Mutex<Vec<u8>>>, stop: Arc<AtomicBool>, incomplete: Arc<AtomicBool>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        use rustix::fs::{fcntl_getfl, fcntl_setfl, OFlags};
        if fcntl_getfl(&from).and_then(|flags| fcntl_setfl(&from, flags | OFlags::NONBLOCK)).is_err() {
            incomplete.store(true, Ordering::Release);
            return;
        }
        let mut buf = vec![0; 64 * 1024];
        while !stop.load(Ordering::Acquire) {
            match from.read(&mut buf) {
                Ok(0) => return,
                Ok(n) => keep_check_output(&kept, &buf[..n]),
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(10)),
                Err(_) => { incomplete.store(true, Ordering::Release); return; }
            }
        }
        incomplete.store(true, Ordering::Release);
    })
}
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
fn check_reader<R: Read + Send + 'static>(mut from: R, kept: Arc<Mutex<Vec<u8>>>, _: Arc<AtomicBool>, _: Arc<AtomicBool>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut buf = vec![0; 64 * 1024];
        while let Ok(n @ 1..) = from.read(&mut buf) { keep_check_output(&kept, &buf[..n]); }
    })
}
fn keep_check_output(kept: &Mutex<Vec<u8>>, bytes: &[u8]) {
    if let Ok(mut k) = kept.lock() { k.extend(bytes); let over = k.len().saturating_sub(BUF_MAX); k.drain(..over); }
}
#[derive(Default)]
pub(crate) struct DevTools { live: RefCell<Vec<Live>>, made: RefCell<HashMap<String, Made>>, git: RefCell<Option<PathBuf>>, version: RefCell<Option<(PathBuf, i64, Option<String>)>> }
impl DevTools {
    pub fn running(&self) -> usize { self.live.borrow().len() }
    /// Whether a check that ended waits for the database to take its result.
    pub(crate) fn unsaved(&self) -> bool { self.live.borrow().iter().any(|l| l.result.is_some()) }
    pub fn holds(&self, run: &str) -> bool { self.live.borrow().iter().any(|l| l.id == run) }
    pub fn kill(&self, run: &str, why: &'static str) -> bool { self.live.borrow_mut().iter_mut().find(|l| l.id == run).map(|l| l.kill(why)).is_some() }
    pub fn stop_checks(&self) { for l in self.live.borrow_mut().iter_mut() { l.kill("cancelled"); } }
}
impl Live {
    fn kill(&mut self, why: &'static str) {
        if self.why.is_some() || self.result.is_some() { return; }
        self.why = Some(why);
        self.asked = Some(Instant::now());
        signal(self.child.id(), false);
    }
}
pub(crate) fn is_repo(ws: &Path) -> bool { fs::symlink_metadata(ws.join(".git")).is_ok_and(|m| m.is_dir()) }
fn split0(s: &str) -> Vec<String> { s.split('\0').filter(|x| !x.is_empty()).map(Into::into).collect() }
fn gone(p: &Path) { let _ = fs::remove_file(p); }

impl Harness {
    fn git_exe(&self) -> Option<PathBuf> {
        let mut git = self.dev.git.borrow_mut();
        if !git.as_ref().is_some_and(|g| g.exists()) { *git = resolve_program("git", &scrubbed_env(), &self.workspaces()); }
        git.clone()
    }
    /// The version Git answers with, asked at most once a minute: nothing when there is no Git, and
    /// nothing inside when it does not answer.
    pub(crate) fn git_version(&self) -> Option<Option<String>> {
        let (exe, now) = (self.git_exe()?, self.now());
        if let Some((_, _, v)) = self.dev.version.borrow().as_ref().filter(|w| w.0 == exe && w.1 <= now && now - w.1 < 60_000) { return Some(v.clone()); }
        let mut c = Command::new(&exe);
        c.arg("--version").current_dir(&self.folder).env_clear().envs(self.git_env(&[]));
        let said = run_program(&mut c, None, 3000, 64 * 1024).ok().filter(|r| r.code == Some(0));
        let version = said.and_then(|r| r.out.strip_prefix("git version ").map(|v| v.chars().take_while(|c| c.is_ascii_alphanumeric() || "_.-".contains(*c)).take(40).collect::<String>())).filter(|v| !v.is_empty());
        *self.dev.version.borrow_mut() = Some((exe, now, version.clone()));
        Some(version)
    }
    fn no_hooks(&self) -> PathBuf { self.folder.join("no-hooks") }
    fn author_env(&self) -> Env { let mut e = scrubbed_env(); e.extend([("GIT_TERMINAL_PROMPT".into(), "0".into()), ("GIT_OPTIONAL_LOCKS".into(), "0".into())]); e }
    /// The owner's own and the system's Git settings are off: a project's .gitattributes could pick a
    /// filter from them, which then runs as the owner. The home folder is not created: reading must
    /// change no file, and Git only reads one.
    fn git_env(&self, more: &[(&str, &Path)]) -> Env {
        let home = self.folder.join("no-home").to_string_lossy().into_owned();
        let mut env: Env = self.author_env().into_iter().filter(|(k, _)| k != "HOME" && k != "XDG_CONFIG_HOME").collect();
        env.extend([("HOME".into(), home.clone()), ("XDG_CONFIG_HOME".into(), home), ("GIT_CONFIG_GLOBAL".into(), "/dev/null".into()), ("GIT_CONFIG_NOSYSTEM".into(), "1".into())]);
        for (k, v) in more { env.retain(|(x, _)| x != k); env.push(((*k).into(), v.to_string_lossy().into_owned())); }
        env
    }
    /// The owner's own Git folder, by the order in which Git itself looks for a home on this system.
    fn git_home(&self, env: &Env) -> PathBuf {
        let drive = (if cfg!(windows) { env_get(env, "HOMEDRIVE").zip(env_get(env, "HOMEPATH")) } else { None }).map(|(d, p)| d + &p).filter(|d| Path::new(d).exists());
        let home = env_get(env, "HOME").or(drive).or_else(|| env_get(env, "USERPROFILE")).map_or_else(|| self.folder.clone(), PathBuf::from);
        env_get(env, "XDG_CONFIG_HOME").map_or_else(|| home.join(".config"), PathBuf::from).join("git")
    }
    /// What is still read of the owner's settings, none of which runs anything: what they ignore
    /// everywhere (never commit their .env), the folders they marked safe to copy from, and which
    /// filters they have and for which files, so a commit that needed one is refused.
    fn personal(&self) -> Res<Own> {
        let Some(exe) = self.git_exe() else { fail!("Git is not installed (or not on PATH). Install Git to use the repository tools.") };
        let env = self.author_env();
        let mut c = Command::new(exe);
        // GIT_DIR names no repository, so only the system's and the owner's own files are read.
        c.args(["config", "--includes", "--null", "--type=path", "--get-regexp", "^(core\\.(excludesfile|attributesfile)|safe\\.directory|filter\\..*\\.(clean|process))$"]).current_dir(&self.folder).env_clear().envs(env.iter().cloned()).env("GIT_DIR", self.no_hooks().join("none"));
        let r = run_program(&mut c, None, GIT_TIMEOUT_MS, PATCH_MAX).unwrap_or_else(|e| Ran { out: String::new(), err: e.0, code: None });
        // Better no Git at all than a commit that takes in what the owner told Git to leave out.
        if !matches!(r.code, Some(0 | 1)) { fail!("Git could not read your Git settings: {}", js::head(js::trim(&r.err), 300)); }
        let home = self.git_home(&env);
        let mut own = Own { excludes: home.join("ignore").to_string_lossy().into(), attributes: home.join("attributes").to_string_lossy().into(), ..Own::default() };
        for e in split0(&r.out) {
            let (key, value) = e.split_once('\n').unwrap_or((&e, ""));
            match key { "safe.directory" => own.safe.push(value.into()), "core.excludesfile" => own.excludes = value.into(), "core.attributesfile" => own.attributes = value.into(), k => own.filters.push(k.get(7..k.rfind('.').unwrap_or(7).max(7)).unwrap_or("").into()) }
        }
        Ok(own)
    }
    fn git_args(&self, ws: Option<&Path>) -> Res<Vec<String>> {
        let hooks = self.no_hooks();
        if !hooks.is_dir() { files::make_private_dir(&hooks)?; }
        // core.autocrlf: Git for Windows installs with it on, which would turn an agent's LF files into
        // CRLF on checkout and back on commit. The project's bytes are what the agent wrote.
        let mut set: Vec<String> = ["core.fsmonitor=false", "core.autocrlf=false", "core.safecrlf=false"].map(Into::into).to_vec();
        set.push(format!("core.hooksPath={}", hooks.display()));
        set.extend(["commit.gpgsign=false", "tag.gpgsign=false", "core.pager=cat", "protocol.allow=never", "credential.helper=", "diff.external=", "core.sshCommand=false", "submodule.recurse=false", "diff.ignoreSubmodules=dirty", "color.ui=false"].map(Into::into));
        if cfg!(windows) { set.push("core.longpaths=true".into()); } // Git for Windows sets it in the system settings
        set.push(format!("core.excludesFile={}", self.personal()?.excludes));
        let mut out: Vec<String> = set.into_iter().flat_map(|c| ["-c".to_owned(), c]).collect();
        if let Some(ws) = ws { out.extend([format!("--git-dir={}", ws.join(".git").display()), format!("--work-tree={}", ws.display())]); }
        Ok(out)
    }
    /// Runs git from the harness folder. `ok` lists exit codes that are not errors.
    fn git_with<S: AsRef<OsStr>>(&self, ws: Option<&Path>, args: &[S], ok: &[i32], env: Option<&Env>, input: Option<&str>) -> Res<(String, i32)> {
        let Some(exe) = self.git_exe().map(real_git) else { fail!("Git is not installed (or not on PATH). Install Git to use the repository tools.") };
        let began = std::time::SystemTime::now();
        let own;
        let env = match env { Some(e) => e, None => { own = self.git_env(&[]); &own } };
        let mut c = Command::new(exe);
        c.args(self.git_args(ws)?).args(args).current_dir(&self.folder).env_clear().envs(env.iter().cloned());
        let r = run_program(&mut c, input, GIT_TIMEOUT_MS, PATCH_MAX + 1024 * 1024).map_err(|e| match e.0.as_str() {
            TIMED_OUT => { if let Some(ws) = ws { drop_half_written(ws, began); } Fail::new("Git took too long and was stopped.") }
            TOO_MUCH => Fail::new("Git produced too much output."),
            why => Fail(format!("Git could not run: {why}")),
        })?;
        match r.code {
            Some(code) if ok.contains(&code) => Ok((r.out, code)),
            code => {
                let said = if !r.err.is_empty() { r.err } else if !r.out.is_empty() { r.out } else { code.map_or("exit null".into(), |c| format!("exit {c}")) };
                let lines: Vec<&str> = js::trim(&said).split('\n').collect();
                fail!("Git: {}", js::head(&lines[lines.len().saturating_sub(3)..].join(" "), 400))
            }
        }
    }
    fn git(&self, ws: &Path, args: &[&str]) -> Res<String> { self.git_with(Some(ws), args, &[0], None, None).map(|r| r.0) }
    fn git_env_run(&self, ws: &Path, args: &[&str], env: &Env) -> Res<String> { self.git_with(Some(ws), args, &[0], Some(env), None).map(|r| r.0) }
    /// Runs `work` with an index in which these tracked files count as unchanged. status and commit read
    /// every tracked file whose time moved, whole, whatever the pathspec leaves out.
    fn unread<T>(&self, ws: &Path, paths: &[String], env: &Env, work: impl FnOnce(&Env) -> Res<T>) -> Res<T> {
        if paths.is_empty() { return work(env); }
        let index = self.folder.join(format!(".diff-index-{}", ids::uuid()));
        let out = (|| {
            fs::copy(env.iter().find(|(k, _)| k == "GIT_INDEX_FILE").map_or_else(|| ws.join(".git").join("index"), |(_, v)| v.into()), &index)?;
            let mut own = env.clone();
            own.retain(|(k, _)| k != "GIT_INDEX_FILE");
            own.push(("GIT_INDEX_FILE".into(), index.to_string_lossy().into_owned()));
            self.git_with(Some(ws), &["update-index", "-z", "--assume-unchanged", "--stdin"], &[0], Some(&own), Some(&(paths.join("\0") + "\0")))?;
            work(&own)
        })();
        gone(&index);
        out
    }
    /// Tracked files whose time or size moved. Compares the index with the disk and reads no contents.
    fn moved(&self, ws: &Path, env: &Env) -> Res<Vec<String>> { Ok(split0(&self.git_env_run(ws, &["diff-files", "--name-only", "-z", "--ignore-submodules=all"], env)?)) }
    /// The work tree against the last commit. What is too large for a commit is in `too_big` and not in `changes`.
    fn work_tree(&self, ws: &Path, env: &Env) -> Res<Work> {
        let mut too_big: Big = Vec::new();
        let mut large = |rel: &str| {
            if too_big.iter().any(|b| b.0 == rel) { return true; }
            let n = fs::symlink_metadata(ws.join(rel)).ok().filter(|m| m.is_file() && m.len() > COMMIT_FILE_MAX).map(|m| m.len()); // deleted: nothing to read
            too_big.extend(n.map(|n| (rel.to_owned(), n)));
            n.is_some()
        };
        let skip: Vec<String> = self.moved(ws, env)?.into_iter().filter(|p| large(p)).collect();
        let mut raw = self.unread(ws, &skip, env, |e| Ok(split0(&self.git_env_run(ws, &[&["status", "--porcelain=v1", "-z", "--branch", "--untracked-files=all", "--no-renames", "--"], &WORK_TREE[..]].concat(), e)?)))?;
        let head = if raw.first().is_some_and(|l| l.starts_with("## ")) { raw.remove(0)[3..].to_owned() } else { String::new() };
        let changes = raw.iter().map(|e| { let code = js::trim(e.get(..2).unwrap_or("")); (if code.is_empty() { "?" } else { code }.to_owned(), e.get(3..).unwrap_or("").to_owned()) }).filter(|c| !large(&c.1)).collect();
        let branch = head.strip_prefix("No commits yet on ").unwrap_or(&head).split("...").next().filter(|b| !b.is_empty()).into();
        Ok(Work { branch, changes, too_big })
    }
    /// The nested repositories the index records (gitlinks).
    fn gitlinks(&self, ws: &Path, env: &Env) -> Res<Vec<String>> { Ok(split0(&self.git_env_run(ws, &["ls-files", "-s", "-z"], env)?).iter().filter(|e| e.starts_with("160000 ")).filter_map(|e| e.split_once('\t')).map(|(_, p)| p.to_owned()).collect()) }
    fn staged(&self, ws: &Path, env: &Env) -> Res<Vec<String>> { Ok(split0(&self.git_env_run(ws, &["diff", "--cached", "--name-only", "-z", "--no-ext-diff"], env)?)) }
    /// Stages what a commit takes and answers what it leaves out. A large file that was staged earlier is
    /// taken out of the index again. A nested repository the index already has is never looked inside:
    /// doing so runs the filters that repository's own config names. Its commit is still recorded.
    fn stage(&self, ws: &Path, env: &Env) -> Res<Big> {
        let too_big = self.work_tree(ws, env)?.too_big;
        let links = self.gitlinks(ws, env)?;
        let spec: Vec<String> = WORK_TREE.iter().map(|w| (*w).to_owned()).chain(too_big.iter().map(|b| &b.0).chain(&links).map(|f| format!(":(top,exclude,literal){f}"))).collect();
        self.git_with(Some(ws), &["add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"], &[0], Some(env), Some(&spec.join("\0")))?;
        if !links.is_empty() { let at = ws.to_string_lossy(); self.git_env_run(ws, &["-C", &at, "update-index", "--add", "--remove", "--"].into_iter().chain(links.iter().map(String::as_str)).collect::<Vec<_>>(), env)?; }
        if !too_big.is_empty() {
            let staged: Vec<String> = self.staged(ws, env)?.into_iter().filter(|p| too_big.iter().any(|b| b.0 == *p)).map(|p| format!(":(top,literal){p}")).collect();
            if !staged.is_empty() { self.git_with(Some(ws), &["reset", "-q", "--pathspec-from-file=-", "--pathspec-file-nul"], &[0], Some(env), Some(&staged.join("\0")))?; }
        }
        Ok(too_big)
    }
    /// The app runs none of the owner's Git filters, so a file that .gitattributes sends through one of
    /// theirs, or through Git LFS, would be stored as it lies on disk: raw bytes for a pointer.
    fn refuse_unfiltered(&self, ws: &Path) -> Res<()> {
        let staged = self.git(ws, &["diff", "--cached", "--name-only", "-z", "--no-renames", "--diff-filter=d", "--no-ext-diff"])?;
        if staged.is_empty() { return Ok(()); }
        let known = self.git_with(Some(ws), &["config", "--name-only", "--get-regexp", "^filter\\..*\\.(clean|process)$"], &[0, 1], None, None)?.0;
        let own = self.personal()?;
        // An LFS file that was only moved is staged as the pointer it already was, which is right.
        let pointer = |file: &str| -> Res<bool> { let at = format!(":0:{file}"); Ok(self.git(ws, &["cat-file", "-s", &at])?.trim().parse::<u64>().unwrap_or(u64::MAX) < 1024 && self.git(ws, &["cat-file", "blob", &at])?.starts_with("version https://git-lfs")) };
        let said = self.git_with(Some(ws), &["-c", &format!("core.attributesFile={}", own.attributes), "check-attr", "--cached", "-z", "--stdin", "filter"], &[0], None, Some(&staged))?.0;
        let fields: Vec<&str> = said.split('\0').collect();
        let mut bad = Vec::new();
        for f in fields.as_chunks::<3>().0 {
            let (file, filter) = (f[0], f[2]);
            if (filter == "lfs" || own.filters.iter().any(|o| o == filter)) && !known.lines().any(|k| k == format!("filter.{filter}.clean") || k == format!("filter.{filter}.process")) && !(filter == "lfs" && pointer(file)?) { bad.push((file, filter)); }
        }
        let Some((file, filter)) = bad.first() else { return Ok(()) };
        fail!("Not committed: .gitattributes sends “{}”{} through the Git filter “{}”, and the app runs no Git filters, so it would store the wrong contents. Commit {} in your own checkout, or undo the change here.", js::head(file, 200), if bad.len() > 1 { format!(" and {} more", bad.len() - 1) } else { String::new() }, js::head(filter, 40), if bad.len() > 1 { "them" } else { "it" })
    }
    fn repo_of(&self, project: &str) -> Res<crate::index::Project> {
        let p = self.project(project)?;
        if !is_repo(&p.workspace) { fail!("“{}” has no repository yet. Start one in the Engineering Lab first.", p.name); }
        Ok(p)
    }
    /// A project's repository as it stands.
    pub fn repo_status(&self, project: &str) -> Res<Value> {
        let p = self.project(project)?;
        let m = self.row("SELECT git_base base, git_source source FROM projects WHERE id=?", &[project.into()])?.unwrap_or_default();
        let base = maybe(&m, "base").filter(|b| !b.is_empty());
        let mut out = json!({ "projectId": p.id, "project": p.name, "available": self.git_exe().is_some(), "repo": false, "branch": null, "head": null, "base": base, "source": maybe(&m, "source").filter(|s| !s.is_empty()), "commits": 0, "changes": [], "more": 0, "nested": [], "clean": true, "tooBig": [] });
        if out["available"] == false || !is_repo(&p.workspace) { return Ok(out); }
        let (ws, env) = (&p.workspace, self.git_env(&[]));
        let w = self.work_tree(ws, &env)?;
        // Work inside a nested repository is not looked at, so a project with one is never called clean;
        // apart from that and what is too large, clean means a commit would find nothing to take.
        let nested = self.gitlinks(ws, &env)?;
        let head = self.git(ws, &["rev-parse", "--verify", "-q", "HEAD"]).ok().map(|h| h.trim().to_owned()).filter(|h| !h.is_empty());
        out["repo"] = true.into();
        out["branch"] = w.branch;
        out["tooBig"] = big_json(&w.too_big);
        out["changes"] = w.changes.iter().take(CHANGES_MAX).map(|(c, p)| json!({ "code": c, "path": p })).collect();
        out["more"] = w.changes.len().saturating_sub(CHANGES_MAX).into();
        out["clean"] = (w.changes.is_empty() && nested.is_empty()).into();
        out["nested"] = nested.into();
        if head.is_some() { out["commits"] = self.git(ws, &["rev-list", "--count", &base.map_or("HEAD".into(), |b| format!("{b}..HEAD"))])?.trim().parse::<i64>().unwrap_or(0).into(); }
        out["head"] = head.into();
        Ok(out)
    }
    /// A new repository in the workspace, with one commit of whatever is there now as its start.
    pub fn start_repo(&self, project: &str) -> Res<Value> {
        let p = self.project(project)?;
        let (ws, git) = (&p.workspace, p.workspace.join(".git"));
        if is_repo(ws) { fail!("“{}” already has a repository.", p.name); }
        // An empty .git file is what a sandboxed check leaves when the app dies under it.
        if sandbox::placeholder(&git) && !self.has("SELECT 1 FROM check_runs WHERE project_id=? AND status='running'", &[p.id.as_str().into()])? { gone(&git); }
        if sandbox::placeholder(&git) { fail!("A check is running in this project. Start the repository when it has finished."); }
        if git.exists() { fail!("The project folder has a .git entry that is not a repository folder. Remove it first."); }
        let make = || -> Res<()> {
            self.git_with(None, &["init", "-q", "--initial-branch=main", "--", &ws.to_string_lossy()], &[0], None, None)?;
            self.stage(ws, &self.git_env(&[]))?;
            self.refuse_unfiltered(ws)?;
            self.git(ws, &["-c", "user.name=LIMINAL OS", "-c", &format!("user.email={AUTHOR_EMAIL}"), "commit", "-q", "--no-verify", "--allow-empty", "-m", "Start of the project repository"])?;
            self.repo_begun(&p.id, &p.name, None)
        };
        // There was no .git before this call. Half a repository would refuse every later start.
        if let Err(e) = make() { let _ = fs::remove_dir_all(&git); return Err(e); }
        self.repo_status(project)
    }
    fn repo_begun(&self, id: &str, name: &str, source: Option<&str>) -> Res<()> {
        let base = self.git(&self.project(id)?.workspace, &["rev-parse", "HEAD"])?.trim().to_owned();
        self.events.transaction(|| {
            self.run("UPDATE projects SET git_base=?, git_source=? WHERE id=?", &[base.into(), source.into(), id.into()])?;
            self.events.append("git.repo", json!({ "project": name, "action": if source.is_some() { "import" } else { "init" } }), About::default()).map(|_| ())
        })
    }
    /// Copies a local repository into an empty workspace. The copy keeps no remote and no hooks, so
    /// nothing done here can reach the original or the network. It can take minutes: call it on a thread
    /// of its own, and only with a folder the owner picked.
    pub fn import_repo(&self, project: &str, source: &str) -> Res<Value> {
        let p = self.project(project)?;
        if source.is_empty() || js::len(source) > 1000 || source.chars().any(|c| c < ' ') || !Path::new(source).is_absolute() { fail!("Give the full path of a local repository folder."); }
        let Ok(real) = files::real(Path::new(source)) else { fail!("That folder does not exist.") };
        if !real.is_dir() || !real.join(".git").exists() { fail!("That folder is not a Git repository (it has no .git)."); }
        if real.starts_with(&self.folder) || self.folder.starts_with(&real) { fail!("Choose a repository outside the colony's own folder."); }
        if fs::read_dir(&p.workspace)?.next().is_some() { fail!("“{}”'s folder is not empty. Import into a new, empty project.", p.name); }
        let Some(exe) = self.git_exe() else { fail!("Git is not installed (or not on PATH). Install Git to import a repository.") };
        // Git reads safe.directory from a config file only: the process that reads the source never sees
        // -c. So the clone gets a global file of the app's own, holding those lines and nothing else.
        let home = self.folder.join("clone-home");
        let config = home.join(".gitconfig");
        if !home.is_dir() { files::make_private_dir(&home)?; }
        gone(&config);
        files::create_private(&config)?;
        // A clone asks about the .git folder itself, while people mark the folder that holds it.
        for value in self.personal()?.safe {
            let names = Path::new(&value).is_absolute() && files::real(Path::new(&value)).is_ok_and(|v| v == real);
            let more = if names { vec![real.to_string_lossy().into_owned(), real.join(".git").to_string_lossy().into_owned()] } else { vec![] };
            for v in std::iter::once(value).chain(more) { self.git_with(None, &["config", "--file", &config.to_string_lossy(), "--add", "safe.directory", &v], &[0], None, None)?; }
        }
        let mut c = Command::new(exe);
        c.args(self.git_args(None)?).args(["-c", "protocol.file.allow=always", "clone", "-q", "--no-local", "--no-hardlinks", "--single-branch", "--no-tags", "--"]).args([&real, &p.workspace]).current_dir(&self.folder).env_clear().envs(self.git_env(&[("HOME", &home), ("XDG_CONFIG_HOME", &home), ("GIT_CONFIG_GLOBAL", &config)]));
        let copied = match run_program(&mut c, None, CLONE_TIMEOUT_MS, PATCH_MAX) {
            Ok(r) if r.code == Some(0) => Ok(()),
            Ok(r) if r.err.contains("dubious ownership") => Err(format!("That folder belongs to another user of this computer, so Git does not trust it. If you do, mark it once in a terminal: git config --global --add safe.directory \"{}\"", real.to_string_lossy().replace('\\', "/"))),
            Ok(r) => { let last = js::trim(&r.err).split('\n').next_back().unwrap_or("").to_owned(); Err(format!("Git could not copy that repository: {}", js::head(&if last.is_empty() { format!("exit {}", r.code.unwrap_or(-1)) } else { last }, 300))) }
            Err(e) if e.0 == TIMED_OUT => Err("Git could not copy that repository: exit null".into()),
            Err(e) => Err(format!("Git could not run: {e}")),
        };
        if let Err(why) = copied {
            for e in fs::read_dir(&p.workspace)?.flatten() { let _ = if e.file_type().is_ok_and(|t| t.is_dir()) { fs::remove_dir_all(e.path()) } else { fs::remove_file(e.path()) }; } // only what the failed copy made
            fail!("{why}");
        }
        self.git_with(Some(&p.workspace), &["remote", "remove", "origin"], &[0, 2], None, None)?;
        self.repo_begun(&p.id, &p.name, Some(&real.to_string_lossy()))?;
        let mut out = self.repo_status(project)?;
        // The Git LFS files a copy was left with as pointers, since no filter fetched their contents.
        out["pointers"] = split0(&self.git(&p.workspace, &["ls-files", "-z", "--", ":(attr:filter=lfs)"])?).iter().filter(|f| repo_text(&p.workspace.join(f), 200).is_ok_and(|t| t.starts_with("version https://git-lfs"))).count().into();
        Ok(out)
    }
    /// Everything a commit would include, against the last commit: stages into a throwaway index so the
    /// repository's own index is never touched.
    pub fn repo_diff(&self, project: &str, file: Option<&str>) -> Res<Value> {
        let p = self.repo_of(project)?;
        let (ws, file) = (&p.workspace, file.map(|f| inside(&p.workspace, f).map(|i| i.1)).transpose()?);
        let index = self.folder.join(format!(".diff-index-{}", ids::uuid()));
        let out = (|| {
            let real = ws.join(".git").join("index");
            if real.exists() { fs::copy(&real, &index)?; }
            let env = self.git_env(&[("GIT_INDEX_FILE", &index)]);
            let only = file.as_deref().filter(|f| *f != ".");
            let below = |p: &str, f: &str| p == f || p.starts_with(&format!("{f}/"));
            let too_big: Big = self.stage(ws, &env)?.into_iter().filter(|b| only.is_none_or(|f| below(&b.0, f))).collect();
            let spec: Vec<&str> = ["--no-ext-diff", "--no-textconv", "--no-color", "--cached", "HEAD", "--"].into_iter().chain(only).collect();
            let stat = self.git_env_run(ws, &[&["diff", "--stat=100"], &spec[..]].concat(), &env)?;
            let text = self.git_env_run(ws, &[&["diff"], &spec[..]].concat(), &env)?;
            let nested: Vec<String> = self.gitlinks(ws, &env)?.into_iter().filter(|l| only.is_none_or(|f| below(l, f) || below(f, l))).collect();
            let notes = nested.iter().map(|f| format!("{f}: {NESTED}")).collect::<Vec<_>>().join("\n");
            let stat = [js::trim(&stat), &notes].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join("\n");
            Ok(json!({ "stat": stat, "text": cut(&text, DIFF_MAX), "cut": js::len(&text) > DIFF_MAX, "empty": text.is_empty() && notes.is_empty(), "tooBig": big_json(&too_big), "nested": nested }))
        })();
        gone(&index);
        out
    }
    /// The last commits, the newest first.
    pub fn repo_log(&self, project: &str, limit: i64) -> Res<Vec<Logged>> {
        let p = self.repo_of(project)?;
        if self.head_of(&p.workspace)?.is_none() { return Ok(Vec::new()); }
        self.commits(&p.workspace, &[&format!("-n{}", if limit == 0 { 20 } else { limit.clamp(1, 100) })])
    }
    fn commits(&self, ws: &Path, args: &[&str]) -> Res<Vec<Logged>> {
        // Split at NUL, the one character that neither a subject nor a name can hold: with any other, a
        // commit could write a second line of the log, or have its own left out.
        let said = self.git(ws, &[&["log", "-z", "--format=%H%x00%h%x00%an%x00%at%x00%s"], args].concat())?;
        Ok(said.split('\0').collect::<Vec<_>>().as_chunks::<5>().0.iter().map(|f| Logged { sha: f[0].into(), short: f[1].into(), author: f[2].into(), at: f[3].parse::<i64>().unwrap_or(0) * 1000, subject: f[4].into() }).collect())
    }
    fn head_of(&self, ws: &Path) -> Res<Option<String>> { Ok(Some(self.git_with(Some(ws), &["rev-parse", "--verify", "-q", "HEAD"], &[0, 1], None, None)?.0.trim().to_owned()).filter(|h| !h.is_empty())) }
    /// The last commit, or nothing while the repository has none.
    pub(crate) fn commit_head(&self, project: &str) -> Res<Option<String>> { self.head_of(&self.repo_of(project)?.workspace) }
    /// The commits on the current branch that came after `sha` (or all of them), newest first, and how
    /// many there are. `rewritten` when `sha` is not part of this branch: the history was changed, or
    /// another branch was switched to.
    pub(crate) fn commits_since(&self, project: &str, sha: Option<&str>, limit: usize) -> Res<Since> {
        let ws = self.repo_of(project)?.workspace;
        if sha.is_some_and(|s| !(40..=64).contains(&s.len()) || !s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))) { fail!("Name a commit by its full number."); }
        let none = |rewritten| Ok(Since { commits: Vec::new(), count: 0, rewritten });
        if self.head_of(&ws)?.is_none() { return none(false); }
        let kin = match sha { None => 0, Some(s) => self.git_with(Some(&ws), &["merge-base", "--is-ancestor", s, "HEAD"], &[0, 1, 128], None, None)?.1 };
        if kin == 128 { return none(true); } // that commit is gone
        let range = sha.map_or("HEAD".into(), |s| format!("{s}..HEAD"));
        let count = self.git(&ws, &["rev-list", "--count", &range])?.trim().parse().unwrap_or(0);
        Ok(Since { commits: self.commits(&ws, &[&format!("-n{}", limit.clamp(1, 100)), &range])?, count, rewritten: kin == 1 })
    }
    /// Stages everything and commits. The author is the agent, the workflow or the owner's own Git name.
    pub fn commit(&self, project: &str, message: &Value, who: &By<'_>) -> Res<Commit> {
        let p = self.repo_of(project)?;
        let ws = &p.workspace;
        let Some(message) = message.as_str().map(js::trim).filter(|m| (1..=500).contains(&js::len(m)) && !m.chars().any(|c| c < ' ' && c != '\n' || c == '\u{7f}')) else { fail!("Write a commit message (1–500 characters).") };
        let tell = |c: &Commit, by: &str, agent: Option<&str>, task: Option<&str>| self.events.append("git.commit", json!({ "project": p.name, "sha": js::head(&c.sha, 12), "files": c.files, "by": by }), About { agent, task }).map(|_| ());
        // The last commit was made, and its record did not come through: that one is recorded first. When
        // nothing else is waiting, this is the same request coming again, and the commit is its answer.
        let mut lost = None;
        if let Some(m) = self.dev.made.borrow().get(&p.id) {
            if !self.has("SELECT 1 AS x FROM events WHERE type='git.commit' AND json_extract(data,'$.sha')=?", &[js::head(&m.commit.sha, 12).into()])? && self.git(ws, &["rev-parse", "HEAD"])?.trim() == m.commit.sha { tell(&m.commit, &m.by, m.agent.as_deref(), m.task.as_deref())?; lost = Some(m.commit.clone()); }
        }
        let env = self.git_env(&[]);
        let too_big = self.stage(ws, &env)?;
        self.refuse_unfiltered(ws)?;
        let files = self.staged(ws, &env)?.len();
        if files == 0 {
            if let Some(c) = lost.filter(|c| c.message == message) { return Ok(c); }
            if too_big.is_empty() { fail!("Nothing to commit: the workspace matches the last commit."); }
            fail!("Nothing to commit. {} Everything else matches the last commit.", left_out(&too_big));
        }
        let (name, email) = match &who.author {
            Some(a) if !a.is_empty() => (a.clone(), AUTHOR_EMAIL.to_owned()),
            _ => {
                let env = self.author_env();
                let get = |key: &str| self.git_with(Some(ws), &["config", "--get", key], &[0, 1], Some(&env), None).map(|r| js::trim(&r.0).to_owned()).unwrap_or_default();
                let or = |v: String, d: &str| if v.is_empty() { d.to_owned() } else { v };
                (or(get("user.name"), "LIMINAL OS user"), or(get("user.email"), AUTHOR_EMAIL))
            }
        };
        let skip = if too_big.is_empty() { Vec::new() } else { self.moved(ws, &env)?.into_iter().filter(|f| too_big.iter().any(|b| b.0 == *f)).collect() };
        let user = [format!("user.name={}", name.replace(['<', '>', '\n'], "")), format!("user.email={}", email.replace(|c| c == '<' || c == '>' || js::is_space(c), ""))];
        self.unread(ws, &skip, &env, |e| self.git_env_run(ws, &["-c", &user[0], "-c", &user[1], "commit", "-q", "--no-verify", "-m", message], e))?;
        let c = Commit { sha: self.git(ws, &["rev-parse", "HEAD"])?.trim().into(), files, message: message.into(), too_big };
        self.dev.made.borrow_mut().insert(p.id.clone(), Made { commit: c.clone(), by: who.by.into(), agent: who.agent.map(Into::into), task: who.task.map(Into::into) });
        tell(&c, who.by, who.agent, who.task)?;
        Ok(c)
    }
    /// The commits since the repository started (or was imported) as one mailbox patch, for `git am` in
    /// the owner's own checkout. This is the only way work leaves the workspace.
    pub fn repo_patch(&self, project: &str) -> Res<Value> {
        let (p, s) = (self.repo_of(project)?, self.repo_status(project)?);
        if s["head"].is_null() || s["commits"] == 0 { fail!("There are no commits since the repository started. Commit the changes first."); }
        let range = s["base"].as_str().map_or_else(|| vec!["--root".to_owned(), "HEAD".into()], |b| vec![format!("{b}..HEAD")]);
        let text = self.git(&p.workspace, &["format-patch", "--stdout", "--no-color", "--no-signature", "--no-ext-diff"].into_iter().chain(range.iter().map(String::as_str)).collect::<Vec<_>>())?;
        if js::len(&text) > PATCH_MAX { fail!("The patch is larger than 4 MB."); }
        Ok(json!({ "project": p.name, "commits": s["commits"], "uncommitted": s["clean"] == false || s["tooBig"].as_array().is_some_and(|b| !b.is_empty()), "text": text }))
    }

    // Checks
    fn check_row(&self, id: &str) -> Res<Row> { match self.row("SELECT * FROM checks WHERE id=?", &[id.into()])? { Some(r) => Ok(r), None => fail!("No such check.") } }
    fn check_view(&self, r: &Row) -> Res<Value> {
        let args: Vec<String> = serde_json::from_str(&text(r, "args"))?;
        let last = self.row("SELECT id, status, exit_code, started_at, finished_at FROM check_runs WHERE check_id=? ORDER BY started_at DESC, rowid DESC LIMIT 1", &[r["id"].clone()])?;
        let program = text(r, "program");
        Ok(json!({ "id": r["id"], "projectId": r["project_id"], "project": self.project(&text(r, "project_id"))?.name, "name": r["name"], "program": program, "args": args, "command": show(&program, &args), "timeoutSeconds": r["timeout_sec"], "ask": r["ask"] != 0,
            "resolved": resolve_program(&program, &scrubbed_env(), &self.workspaces()).map(|p| p.to_string_lossy().into_owned()), "createdAt": r["created_at"], "updatedAt": r["updated_at"],
            "lastRun": last.map(|l| json!({ "id": l["id"], "status": l["status"], "exitCode": l["exit_code"], "startedAt": l["started_at"], "finishedAt": l["finished_at"] })) }))
    }
    pub fn check(&self, id: &str) -> Res<Value> { self.check_view(&self.check_row(id)?) }
    pub fn checks(&self, project: Option<&str>) -> Res<Vec<Value>> {
        if let Some(p) = project { self.project(p)?; }
        self.rows("SELECT * FROM checks WHERE ?1 IS NULL OR project_id=?1 ORDER BY created_at, rowid", &[project.into()])?.iter().map(|r| self.check_view(r)).collect()
    }
    pub(crate) fn check_by_name(&self, project: &str, name: &str) -> Res<Option<Value>> { self.row("SELECT * FROM checks WHERE project_id=? AND name=?", &[project.into(), js::trim(name).to_lowercase().into()])?.map(|r| self.check_view(&r)).transpose() }
    /// Only the owner calls this, and is asked first: a check runs a program as them.
    pub fn save_check(&self, id: Option<&str>, input: &Value) -> Res<Value> {
        let old = id.map(|i| self.check_row(i)).transpose()?;
        let Some(m) = input.as_object() else { fail!("Invalid check.") };
        if let Some(k) = m.keys().find(|k| !["projectId", "name", "program", "args", "timeoutSeconds", "ask"].contains(&k.as_str())) { fail!("A check has no \"{k}\" setting."); }
        let or = |k: &str, col: &str| m.get(k).filter(|v| !v.is_null()).cloned().or_else(|| old.as_ref().map(|r| r[col].clone())).unwrap_or_default();
        let said = |v: Value| match v { Value::Null => String::new(), Value::String(t) => js::trim(&t).to_owned(), v => js::stringify(&v) };
        let project = self.project(old.as_ref().map_or(&input["projectId"], |r| &r["project_id"]).as_str().unwrap_or(""))?;
        let name = said(or("name", "name")).to_lowercase();
        if !check_name(&name) { fail!("A check name is 1–32 lowercase letters, digits or dashes, starting with a letter (for example \"test\")."); }
        let program = said(or("program", "program"));
        if !program_name(&program) { fail!("Name the program only (for example npm, node, python or cargo), without a folder."); }
        let args = match m.get("args").filter(|v| !v.is_null()) { Some(a) => a.clone(), None => old.as_ref().map_or(Ok(json!([])), |r| serde_json::from_str(&text(r, "args")))? };
        if !args.as_array().is_some_and(|l| l.len() <= 20 && l.iter().all(|a| a.as_str().is_some_and(|a| js::len(a) <= 200 && !a.chars().any(|c| c < ' ' || c == '\u{7f}')))) { fail!("Give up to 20 arguments, each up to 200 characters."); }
        let limit = or("timeoutSeconds", "timeout_sec");
        let Some(limit) = (if limit.is_null() { Some(600) } else { js::safe_int(&limit).filter(|t| (5..=3600).contains(t)) }) else { fail!("The time limit is 5 to 3600 seconds.") };
        let ask = match m.get("ask") { None | Some(Value::Null) => old.as_ref().is_none_or(|r| r["ask"] != 0), Some(Value::Bool(b)) => *b, _ => fail!("\"ask\" is true or false.") };
        let clash = self.row("SELECT id FROM checks WHERE project_id=? AND name=?", &[project.id.as_str().into(), name.as_str().into()])?;
        if clash.is_some_and(|c| c["id"].as_str() != id) { fail!("This project already has a check named “{name}”."); }
        if old.is_none() && self.db().int("SELECT COUNT(*) n FROM checks WHERE project_id=?", &[project.id.as_str().into()])? >= MAX_CHECKS { fail!("A project has at most {MAX_CHECKS} checks."); }
        let (at, new) = (self.now(), id.map_or_else(ids::uuid, Into::into));
        let values: [Value; 5] = [name.as_str().into(), program.into(), js::stringify(&args).into(), limit.into(), i64::from(ask).into()];
        self.events.transaction(|| {
            if old.is_some() { self.run("UPDATE checks SET name=?, program=?, args=?, timeout_sec=?, ask=?, updated_at=? WHERE id=?", &[&values[..], &[at.into(), new.as_str().into()]].concat())?; }
            else { self.run("INSERT INTO checks(id,project_id,name,program,args,timeout_sec,ask,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)", &[&[new.as_str().into(), project.id.as_str().into()], &values[..], &[at.into(), at.into()]].concat())?; }
            self.events.append("check.saved", json!({ "check": name, "project": project.name, "created": old.is_none() }), About::default())
        })?;
        self.check(&new)
    }
    pub fn remove_check(&self, id: &str) -> Res<Value> {
        let r = self.check_row(id)?;
        self.events.transaction(|| {
            self.run("DELETE FROM checks WHERE id=?", &[id.into()])?;
            self.events.append("check.deleted", json!({ "check": r["name"], "project": self.project(&text(&r, "project_id"))?.name }), About::default())
        })?;
        Ok(json!({ "id": id }))
    }
    fn run_view(r: &Row) -> Value {
        json!({ "id": r["id"], "checkId": r["check_id"], "projectId": r["project_id"], "name": r["name"], "command": r["command"], "by": r["by"], "taskId": r["task_id"], "workflowRunId": r["run_id"], "stepId": r["step_id"], "status": r["status"], "exitCode": r["exit_code"], "output": text(r, "output"), "startedAt": r["started_at"], "finishedAt": r["finished_at"] })
    }
    pub fn check_run(&self, id: &str) -> Res<Value> { match self.row("SELECT * FROM check_runs WHERE id=?", &[id.into()])? { Some(r) => Ok(Self::run_view(&r)), None => fail!("No such check run.") } }
    pub fn check_runs(&self, check: Option<&str>, project: Option<&str>, limit: i64) -> Res<Vec<Value>> {
        Ok(self.rows("SELECT * FROM check_runs WHERE (?1 IS NULL OR check_id=?1) AND (?2 IS NULL OR project_id=?2) ORDER BY started_at DESC, rowid DESC LIMIT ?3", &[check.into(), project.into(), if limit == 0 { 20 } else { limit.clamp(1, 100) }.into()])?.iter().map(Self::run_view).collect())
    }
    /// Starts a check for the owner. Answers the run's id; `poll_checks` ends it.
    pub fn run_check(&self, id: &str) -> Res<String> { self.start_check(id, "user", None, None) }
    pub(crate) fn start_check(&self, id: &str, by: &str, task: Option<(&str, &Stop)>, step: Option<(&str, &str)>) -> Res<String> {
        let c = self.check_row(id)?;
        let p = self.project(&text(&c, "project_id"))?;
        let (args, program, name): (Vec<String>, _, _) = (serde_json::from_str(&text(&c, "args"))?, text(&c, "program"), text(&c, "name"));
        if self.dev.running() >= MAX_RUNNING { fail!("{MAX_RUNNING} checks are already running. Wait for one to finish."); }
        let boxed = self.sandbox_on()?.then(sandbox::probe);
        let (run, started) = (ids::uuid(), self.now());
        let command = show(&program, &args) + if boxed.is_some_and(Result::is_ok) { " (in a sandbox)" } else { "" };
        // A check an agent's task ran is recorded against that task and agent, so the result stays traceable after old runs are pruned.
        let owner = match task { Some((t, _)) => (self.row("SELECT agent_id FROM tasks WHERE id=?", &[t.into()])?.and_then(|r| maybe(&r, "agent_id")), Some(t.to_owned())), None => (None, None) };
        self.events.transaction(|| {
            self.run("INSERT INTO check_runs(id,check_id,project_id,name,command,by,task_id,run_id,step_id,status,pid,started_at) VALUES(?,?,?,?,?,?,?,?,?,'running',?,?)",
                &[run.as_str().into(), id.into(), p.id.as_str().into(), name.as_str().into(), command.into(), by.into(), owner.1.as_deref().into(), step.map(|s| s.0).into(), step.map(|s| s.1).into(), std::process::id().into(), started.into()])?;
            self.events.append("check.run", json!({ "runId": run, "check": name, "project": p.name, "status": "running", "by": by }), About { agent: owner.0.as_deref(), task: owner.1.as_deref() })
        })?;
        let told = Told { id: run.clone(), check: id.into(), name, project: p.name, by: by.into(), owner, started };
        let env = scrubbed_env();
        let mut guard = None;
        let mut begin = || -> Res<Child> {
            let Some(exe) = resolve_program(&program, &env, &self.workspaces()) else { fail!("Could not find “{program}” on PATH. (The project folder is never searched for programs.)") };
            let mut c = launch(&exe, &args, &env)?;
            match boxed {
                None => {}
                Some(Err(why)) => return Err(sandbox::refusal(why)),
                Some(Ok(bwrap)) => { let g = Guard::new(&p.workspace)?; c = Command::new(bwrap); c.args(sandbox::args_here(&exe, &args, Some(&p.workspace), &env, &g.keep)); guard = Some(g); }
            }
            quiet(&mut c);
            #[cfg(unix)]
            std::os::unix::process::CommandExt::process_group(&mut c, 0);
            c.current_dir(&p.workspace).env_clear().envs(env.iter().cloned()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| Fail(format!("Could not start {program}: {e}")))
        };
        let begun = begin();
        let ended = |guard: &Option<Guard>, mut out: String| -> Res<Ended> {
            if let Some(g) = guard { out += &g.after(!self.has("SELECT 1 FROM check_runs WHERE project_id=? AND status='running' AND id<>?", &[p.id.as_str().into(), run.as_str().into()])?); }
            Ok(Ended { status: "error", code: None, text: tail(&redact(&out), OUT_KEEP), at: self.now() })
        };
        let kept = Arc::new(Mutex::new(Vec::new()));
        let mut child = match begun {
            Ok(c) => c,
            Err(e) => { let e = ended(&guard, e.0)?; self.record_check(&told, &e)?; self.changed(); return Ok(run); }
        };
        let capture_stop = Arc::new(AtomicBool::new(false));
        let capture_incomplete = Arc::new(AtomicBool::new(false));
        let mut readers = Vec::new();
        if let Some(from) = child.stdout.take() { readers.push(check_reader(from, kept.clone(), capture_stop.clone(), capture_incomplete.clone())); }
        if let Some(from) = child.stderr.take() { readers.push(check_reader(from, kept.clone(), capture_stop.clone(), capture_incomplete.clone())); }
        let timeout = whole(&c, "timeout_sec");
        self.dev.live.borrow_mut().push(Live { id: run.clone(), project: p.id, told, timeout, child, readers, kept, guard, end: Instant::now() + Duration::from_secs(timeout.max(0) as u64), why: None, asked: None, hard: false, stop: task.map(|t| t.1.clone()), capture_stop, capture_incomplete, result: None });
        Ok(run)
    }
    fn record_check(&self, t: &Told, e: &Ended) -> Res<()> {
        self.events.transaction(|| {
            self.run("UPDATE check_runs SET status=?, exit_code=?, output=?, finished_at=? WHERE id=? AND status=?", &[e.status.into(), e.code.into(), e.text.as_str().into(), e.at.into(), t.id.as_str().into(), "running".into()])?;
            let mut data = json!({ "runId": t.id, "check": t.name, "project": t.project, "status": e.status, "by": t.by });
            if let Some(c) = e.code { data["exitCode"] = c.into(); }
            data["ms"] = (e.at - t.started).max(0).into();
            self.events.append("check.run", data, About { agent: t.owner.0.as_deref(), task: t.owner.1.as_deref() })?;
            self.run("DELETE FROM check_runs WHERE id IN (SELECT id FROM check_runs WHERE check_id=? AND status!='running' ORDER BY started_at DESC, rowid DESC LIMIT -1 OFFSET ?)", &[t.check.as_str().into(), KEEP_CHECK_RUNS.into()])?;
            if t.by == "workflow" { self.workflow_check_finished(&self.check_run(&t.id)?)?; }
            Ok(())
        })
    }
    /// Looks at the checks at work: stops what ran out of time or was stopped, and writes down what ended.
    /// True when one ended. A result the database refuses is kept, and written on a later look.
    pub fn poll_checks(&self) -> Res<bool> {
        let (mut any, mut refused) = (false, None);
        let mut live = self.dev.live.take();
        let mut at = 0;
        while at < live.len() {
            let l = &mut live[at];
            if l.result.is_none() {
                if l.stop.as_ref().is_some_and(Stop::stopped) { l.kill("cancelled"); }
                if Instant::now() >= l.end { l.kill("timeout"); }
                if !l.hard && l.asked.is_some_and(|t| t.elapsed() >= Duration::from_secs(2)) {
                    l.hard = true;
                    signal(l.child.id(), true);
                    #[cfg(any(target_os = "linux", target_os = "macos"))]
                    let _ = l.child.kill();
                }
                // Only after Stop or timeout and the hard-stop grace period may we abandon
                // incomplete output. Never report a successful check from only its leader.
                #[cfg(any(target_os = "linux", target_os = "macos"))]
                if l.hard && l.asked.is_some_and(|t| t.elapsed() >= Duration::from_secs(3)) && !l.readers.iter().all(|r| r.is_finished()) {
                    l.capture_incomplete.store(true, Ordering::Release);
                    l.capture_stop.store(true, Ordering::Release);
                }
                // Whatever the check left running still holds its output: the check ends when that does.
                // Do not reap its leader while waiting for inherited output pipes. Until reaped,
                // that child's PID cannot be reused as an unrelated process-group ID during Stop.
                if !l.readers.iter().all(|r| r.is_finished()) { at += 1; continue; }
                let Some(status) = l.child.try_wait()? else { at += 1; continue };
                let mut out = l.kept.lock().map(|k| String::from_utf8_lossy(&k).into_owned()).unwrap_or_default();
                let (status, code) = match l.why { Some("timeout") => { out += &format!("\n[stopped after the {} s time limit]", l.timeout); ("timeout", status.code()) } Some(_) => { out += "\n[stopped]"; ("cancelled", status.code()) } None => (if l.capture_incomplete.load(Ordering::Acquire) { "error" } else if status.success() { "passed" } else { "failed" }, status.code()) };
                if l.capture_incomplete.load(Ordering::Acquire) { out += "\n[output capture incomplete; a process outside the owned group may still be running]"; }
                if let Some(g) = &l.guard {
                    if status != "passed" && out.lines().any(|x| { let x = x.to_lowercase(); x.contains(".git") && (x.contains("erofs") || x.contains("read-only file system")) }) { out += "\n[In the sandbox the project's .git is read-only, so a check cannot change the repository.]"; }
                    out += &g.after(!self.has("SELECT 1 FROM check_runs WHERE project_id=? AND status='running' AND id<>?", &[l.project.as_str().into(), l.id.as_str().into()])?);
                }
                l.result = Some(Ended { status, code, text: tail(&redact(&out.replace("\r\n", "\n")), OUT_KEEP), at: self.now() });
            }
            let Some(e) = &l.result else { at += 1; continue };
            match self.record_check(&l.told, e) {
                Err(e) if refused_write(&e) => { refused = Some(e); at += 1; continue; }
                r => { live.remove(at); any = true; self.changed(); if let Err(e) = r { self.dev.live.borrow_mut().append(&mut live); return Err(e); } }
            }
        }
        // A check that a result started meanwhile stands behind those that were there.
        live.append(&mut self.dev.live.borrow_mut());
        *self.dev.live.borrow_mut() = live;
        refused.map_or(Ok(any), Err)
    }
    /// Waits until a run is over and answers it.
    pub fn await_check(&self, run: &str) -> Res<Value> {
        while self.dev.holds(run) { self.poll_checks()?; if self.dev.holds(run) { std::thread::sleep(Duration::from_millis(5)); } }
        self.check_run(run)
    }
    pub fn cancel_check(&self, run: &str) -> Res<()> {
        if self.check_run(run)?["status"] != "running" { fail!("That check run has already finished."); }
        if !self.dev.kill(run, "cancelled") { fail!("That check is running in another LIMINAL OS process; stop it there."); }
        Ok(())
    }
    /// Stops every check this handle started, as Stop All does; `poll_checks` ends them.
    pub fn stop_checks(&self) { self.dev.stop_checks(); }
    pub fn checks_running(&self) -> usize { self.dev.running() }
    /// A check run whose process is gone (the app closed or crashed mid-run) is marked interrupted.
    pub(crate) fn recover_checks(&self) -> Res<()> {
        let own = i64::from(std::process::id());
        let lost: Vec<Row> = self.rows("SELECT id, name, project_id, by, pid, command FROM check_runs WHERE status='running'", &[])?.into_iter().filter(|r| { let pid = whole(r, "pid"); if pid == own { !self.dev.holds(&text(r, "id")) } else { !alive(pid) } }).collect();
        if lost.is_empty() { return Ok(()); }
        self.events.transaction(|| {
            for r in &lost {
                self.run("UPDATE check_runs SET status='interrupted', output=COALESCE(output,'')||?, finished_at=? WHERE id=?", &["The app closed before this check finished, so its result is unknown.".into(), self.now().into(), r["id"].clone()])?;
                self.events.append("check.run", json!({ "runId": r["id"], "check": r["name"], "project": self.project(&text(r, "project_id"))?.name, "status": "interrupted", "by": r["by"] }), About::default())?;
                if r["by"] == "workflow" { self.workflow_check_finished(&self.check_run(&text(r, "id"))?)?; }
            }
            Ok(())
        })?;
        for r in &lost { if text(r, "command").ends_with("(in a sandbox)") { self.free_git(&text(r, "project_id"), &[])?; } }
        Ok(())
    }
    /// Removes the empty .git a boxed check leaves, unless a check still running needs it.
    fn free_git(&self, project: &str, ended: &[String]) -> Res<()> {
        let running = self.rows("SELECT id FROM check_runs WHERE project_id=? AND status='running'", &[project.into()])?.iter().any(|r| !ended.contains(&text(r, "id")));
        let file = self.project(project)?.workspace.join(".git");
        if !running && sandbox::placeholder(&file) { gone(&file); }
        Ok(())
    }
    /// Stops every check when the world closes. Their runs are marked interrupted when it opens again.
    pub(crate) fn close_checks(&self) {
        let live = self.dev.live.take();
        let ids: Vec<String> = live.iter().map(|l| l.id.clone()).collect();
        for mut l in live {
            // There is no later poll to escalate TERM on shutdown. Stop a still-live group
            // immediately, before reaping its leader. A completed result awaiting a database
            // write has no process to stop. The direct child kill is a fallback, not a
            // substitute for stopping its descendants.
            if l.result.is_none() {
                signal(l.child.id(), true);
                let _ = l.child.kill();
                l.capture_stop.store(true, Ordering::Release);
            }
            let _ = l.child.try_wait();
            if l.guard.is_some() { let _ = l.child.wait(); let _ = self.free_git(&l.project, &ids); } // the box must be gone before .git is freed
        }
    }

    // Agent tools
    /// The repository's tools. The three that read run at once; git_commit runs after its approval.
    pub(crate) fn git_tool(&self, name: &str, args: &Value, t: &Task) -> Res<String> {
        Ok(match name {
            "git_status" => {
                let s = self.repo_status(&t.project_id)?;
                if s["available"] == false { return Ok("Git is not installed on this computer.".into()); }
                if s["repo"] == false { return Ok("This project has no repository. The user can start one in the Engineering Lab.".into()); }
                let list = |k: &str| s[k].as_array().cloned().unwrap_or_default();
                let mut lines = vec![format!("Branch {}, {} commit{} since the repository started.", s["branch"].as_str().unwrap_or("?"), s["commits"], if s["commits"] == 1 { "" } else { "s" })];
                if list("changes").is_empty() { lines.push(if list("nested").is_empty() { "No uncommitted changes." } else { "No other uncommitted changes." }.into()); }
                else { lines.push(format!("Uncommitted changes:\n{}{}", list("changes").iter().map(|c| format!("{:<2} {}", c["code"].as_str().unwrap_or(""), c["path"].as_str().unwrap_or(""))).collect::<Vec<_>>().join("\n"), if s["more"] == 0 { String::new() } else { format!("\n[{} more]", s["more"]) })); }
                for f in list("nested") { lines.push(format!("{}: {NESTED}", f.as_str().unwrap_or(""))); }
                let big = big_of(&s["tooBig"]);
                if !big.is_empty() { lines.push(left_out(&big)); }
                cut(&redact(&lines.join("\n")), OUT_MAX)
            }
            "git_diff" => {
                let d = self.repo_diff(&t.project_id, args["path"].as_str().filter(|p| !p.is_empty()))?;
                let big = big_of(&d["tooBig"]);
                let left = if big.is_empty() { String::new() } else { left_out(&big) + "\n" };
                cut(&redact(&(left + &if d["empty"] == true { "No changes against the last commit.".to_owned() } else { format!("{}\n\n{}", d["stat"].as_str().unwrap_or(""), d["text"].as_str().unwrap_or("")) })), OUT_MAX)
            }
            "git_log" => {
                let said = match &args["limit"] { Value::String(s) => js::trim(s).to_owned(), Value::Null => "10".into(), v => js::stringify(v) };
                let digits: String = said.char_indices().take_while(|(i, c)| c.is_ascii_digit() || *i == 0 && (*c == '-' || *c == '+')).map(|(_, c)| c).collect();
                let list = self.repo_log(&t.project_id, digits.parse().unwrap_or(10))?;
                if list.is_empty() { return Ok("No commits yet.".into()); }
                cut(&list.iter().map(|c| format!("{} {} {}: {}", c.short, &clock::iso(c.at)[..10], c.author, c.subject)).collect::<Vec<_>>().join("\n"), OUT_MAX)
            }
            "git_commit" => {
                let agent = self.agent(&t.agent_id)?.name;
                let c = self.commit(&t.project_id, &args["message"], &By { by: "agent", author: Some(format!("{agent} (agent)")), agent: Some(&t.agent_id), task: Some(&t.id) })?;
                format!("Committed {}: {} ({}).{}", c.short(), c.message, count(c.files), if c.too_big.is_empty() { String::new() } else { format!("\n{}", redact(&left_out(&c.too_big))) })
            }
            _ => fail!("{name} does not run here."),
        })
    }
    /// Whether an agent's run_check call waits for the owner. An unknown check does not (it fails).
    pub(crate) fn check_asks(&self, project: &str, args: &Value) -> Res<bool> { Ok(self.check_by_name(project, args["name"].as_str().unwrap_or(""))?.is_some_and(|c| c["ask"] == true)) }
    /// Starts the check an agent asked for, and answers its run.
    pub(crate) fn check_for_agent(&self, t: &Task, call: &ToolCall, stop: &Stop) -> Res<String> {
        let name = call.args["name"].as_str().unwrap_or("");
        let Some(c) = self.check_by_name(&t.project_id, name)? else {
            let names: Vec<String> = self.checks(Some(&t.project_id))?.iter().map(|x| x["name"].as_str().unwrap_or("").to_owned()).collect();
            fail!("This project has no check named “{}”.{}", js::head(name, 40), if names.is_empty() { " The user has not defined any checks.".into() } else { format!(" Its checks: {}.", names.join(", ")) })
        };
        let asked = self.row("SELECT created_at FROM approvals WHERE call_id=?", &[call.id.as_str().into()])?;
        if asked.is_some_and(|a| c["updatedAt"].as_i64() > a["created_at"].as_i64()) { fail!("The check was changed after the user approved this run, so it was not run. Ask again."); }
        if stop.stopped() { fail!("Stopped before the check started."); }
        self.start_check(c["id"].as_str().unwrap_or(""), "agent", Some((&t.id, stop)), None)
    }
    /// What an agent is told of a check that ended, and whether the check ran.
    pub(crate) fn check_told(&self, run: &str) -> Res<(String, bool)> {
        let r = self.check_run(run)?;
        let (name, status) = (r["name"].as_str().unwrap_or(""), r["status"].as_str().unwrap_or(""));
        let head = match status { "passed" => "passed".into(), "failed" => format!("failed (exit {})", r["exitCode"]), "timeout" => "ran out of time".into(), "cancelled" => "was stopped".into(), "error" => "could not run".into(), _ => "was interrupted".to_owned() };
        let command = r["command"].as_str().unwrap_or("").trim_end_matches(" (in a sandbox)");
        Ok((cut(&format!("Check “{name}” {head}. Command: {command}\n{}", r["output"].as_str().unwrap_or("")), OUT_MAX), status == "passed" || status == "failed"))
    }
    /// What an approval shows for a git_commit or run_check call, or nothing for any other.
    pub(crate) fn dev_summary(&self, tool: &str, args: &Value, project: &str) -> Res<Option<String>> {
        Ok(match tool {
            "run_check" => { let name = args["name"].as_str().unwrap_or(""); Some(match self.check_by_name(project, name)? {
                Some(c) => format!("Run the check “{}” in the project folder: {}\n({}; time limit {} s)", c["name"].as_str().unwrap_or(""), c["command"].as_str().unwrap_or(""), self.sandbox_words()?, c["timeoutSeconds"]),
                None => format!("Run a check named “{}” (this project has none by that name).", js::head(name, 40)),
            }) }
            "git_commit" => {
                // Before the message: that is the agent's own text, and could say anything about what is left out.
                let (stat, but) = match self.repo_diff(project, None) {
                    Ok(d) => { let big = big_of(&d["tooBig"]); (d["stat"].as_str().unwrap_or("").to_owned(), if big.is_empty() { String::new() } else { format!(", except {} left out for being larger than {}: {},", count(big.len()), size(COMMIT_FILE_MAX), named(&big, 3)) }) }
                    Err(e) => (e.0, String::new()),
                };
                Some(format!("Commit every change in the project repository{but} with the message:\n“{}”\n{}", js::head(args["message"].as_str().unwrap_or(""), 300), js::head(&stat, 500)))
            }
            _ => None,
        })
    }
}
fn big_of(v: &Value) -> Big { v.as_array().into_iter().flatten().map(|b| (b["path"].as_str().unwrap_or("").to_owned(), b["bytes"].as_u64().unwrap_or(0))).collect() }
/// A stopped git leaves the object it was writing behind, as large as what it had read. Only the files
/// made since it began are removed.
fn drop_half_written(ws: &Path, began: std::time::SystemTime) {
    let names = |d: &Path| -> Vec<PathBuf> { fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).collect() };
    let ours = |p: &Path| p.file_name().and_then(OsStr::to_str).is_some_and(|n| ["tmp_obj_", "tmp_pack_", "tmp_idx_"].iter().any(|t| n.starts_with(t)));
    for d in names(&ws.join(".git").join("objects")).iter().filter(|d| d.file_name().and_then(OsStr::to_str).is_some_and(|n| n == "pack" || n.len() == 2 && n.bytes().all(|b| b.is_ascii_hexdigit()))) {
        for f in names(d).iter().filter(|f| ours(f)) {
            // On Windows a file can stay held for a moment after the program that wrote it has ended.
            for _ in 0..10 {
                let new = fs::symlink_metadata(f).is_ok_and(|m| m.is_file() && m.modified().is_ok_and(|t| t + Duration::from_secs(2) >= began));
                if !new || fs::remove_file(f).is_ok() { break; }
                std::thread::sleep(Duration::from_millis(50));
            }
        }
    }
}
