//! The staff desk of one world (src/core/staff.js), in `staff.db`: profiles, sessions with their
//! evidence and history, attached transcript counts, and the search for installed command line tools.
//! Not here: starting a tool to ask its version. What comes before that (approval, a native program on
//! PATH) and after it (reading the answer) is; whoever starts it must keep the original's empty
//! environment and folder, one run at a time, its time limit and its 2048 bytes of output.
use crate::mall::Mall;
use crate::session_import;
use liminal_base::{fail, files, ids, js, json, Clock, Db, Fail, Res, Value};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

const ROLES: [&str; 4] = ["Coordinator", "Builder", "Reviewer", "Researcher"];
pub const TOOLS: [&str; 2] = ["claude", "codex"];
fn next_states(status: &str) -> &'static [&'static str] {
    match status { "queued" => &["active", "blocked"], "active" => &["blocked", "review"], "blocked" => &["queued", "active"], "review" => &["active", "done"], _ => &[] }
}
/// One line of plain text, 1 to `max` characters once trimmed.
pub(crate) fn clean<'a>(x: &'a Value, label: &str, max: usize) -> Res<&'a str> {
    let ok = |s: &&str| !js::trim(s).is_empty() && js::len(js::trim(s)) <= max && !s.bytes().any(|c| c < b' ' || c == 0x7f);
    x.as_str().filter(ok).map(js::trim).ok_or_else(|| Fail::new(format!("Enter {label} (1–{max} characters).")))
}
/// An object with no other fields than these.
pub(crate) fn only(x: &Value, keys: &[&str]) -> bool { x.as_object().is_some_and(|m| m.keys().all(|k| keys.contains(&k.as_str()))) }
fn known(x: &Value, keys: &[&str]) -> Res<()> { if only(x, keys) { Ok(()) } else { fail!("Invalid staff desk action.") } }
fn id(v: &Value) -> Option<&str> { v.as_str().filter(|s| ids::is_uuid(&s.to_ascii_lowercase())) }

/// Projects and receipts belong to the mall of the same world, given with each call.
pub struct StaffDesk { db: Db, clock: Clock }

impl StaffDesk {
    pub fn open(profile: &Path, clock: Clock) -> Res<Self> {
        fs::create_dir_all(profile)?;
        let db = Db::open(&files::real(profile)?.join("staff.db"))?;
        db.exec("
      PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS staff_profiles(
        id TEXT PRIMARY KEY, project TEXT NOT NULL, label TEXT NOT NULL COLLATE NOCASE,
        role TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(project,label)
      );
      CREATE TABLE IF NOT EXISTS staff_sessions(
        id TEXT PRIMARY KEY, project TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff_profiles(id),
        title TEXT NOT NULL, scope TEXT NOT NULL, receipt INTEGER NOT NULL, status TEXT NOT NULL
          CHECK(status IN ('queued','active','blocked','review','done')), created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS staff_history(
        id INTEGER PRIMARY KEY, session TEXT NOT NULL REFERENCES staff_sessions(id),
        at INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('assigned','status','handoff')),
        staff TEXT NOT NULL REFERENCES staff_profiles(id), status TEXT NOT NULL,
        receipt INTEGER NOT NULL, note TEXT NOT NULL, prior TEXT REFERENCES staff_profiles(id)
      );
      CREATE TABLE IF NOT EXISTS staff_trace_summaries(
        id INTEGER PRIMARY KEY, session TEXT NOT NULL REFERENCES staff_sessions(id),
        history INTEGER NOT NULL REFERENCES staff_history(id), imported INTEGER NOT NULL,
        aggregate TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS staff_trace_session ON staff_trace_summaries(session,id);
      CREATE INDEX IF NOT EXISTS staff_session_project ON staff_sessions(project,created);
      CREATE INDEX IF NOT EXISTS staff_history_session ON staff_history(session,id);
    ")?;
        Ok(Self { db, clock })
    }
    fn check_project(mall: &Mall, project: &Value) -> Res<()> {
        if id(project).is_none() || !mall.projects()?.iter().any(|p| p["id"] == *project) { fail!("Choose an existing mall project."); }
        Ok(())
    }
    fn check_staff(&self, project: &Value, staff: &Value) -> Res<Value> {
        if id(staff).is_some() {
            if let Some(row) = self.db.get("SELECT id,label FROM staff_profiles WHERE project=? AND id=?", &[project.clone(), staff.clone()])? { return Ok(row["id"].clone()); }
        }
        fail!("Choose a staff profile from this project.")
    }
    fn check_receipt(mall: &Mall, project: &Value, receipt: &Value) -> Res<Value> {
        let found = js::safe_int(receipt).and_then(|n| Some((n, mall.receipt(n).ok()?)));
        let Some((n, row)) = found else { fail!("Choose an existing evidence receipt.") };
        if row["project"] != *project { fail!("Evidence must belong to this project."); }
        Ok(n.into())
    }
    /// `value` is `{label, role}`. Answers the id of the new profile.
    pub fn create(&self, mall: &Mall, project: &Value, value: &Value) -> Res<String> {
        Self::check_project(mall, project)?;
        known(value, &["label", "role"])?;
        let label = clean(&value["label"], "a profile name", 44)?;
        let Some(role) = ROLES.into_iter().find(|r| value["role"] == *r) else { fail!("Choose a staff role.") };
        self.db.transaction(|| {
            if self.db.get("SELECT 1 FROM staff_profiles WHERE project=? AND label=?", &[project.clone(), label.into()])?.is_some() { fail!("That profile name is already used here."); }
            if self.db.int("SELECT count(*) AS n FROM staff_profiles WHERE project=?", std::slice::from_ref(project))? >= 24 { fail!("This project already has 24 staff profiles."); }
            let id = ids::uuid();
            self.db.run("INSERT INTO staff_profiles VALUES(?,?,?,?,?)", &[id.as_str().into(), project.clone(), label.into(), role.into(), self.clock.now().into()])?;
            Ok(id)
        })
    }
    /// The session, what happened, its staff and status after it, the evidence, the note and who had it before.
    fn add_history(&self, row: [Value; 7]) -> Res<()> {
        let [session, rest @ ..] = row;
        self.db.run("INSERT INTO staff_history(session,at,kind,staff,status,receipt,note,prior) VALUES(?,?,?,?,?,?,?,?)", &[&[session, self.clock.now().into()], &rest[..]].concat())?;
        Ok(())
    }
    /// `value` is `{staff, title, scope, receipt}`. Answers the id of the new session.
    pub fn assign(&self, mall: &Mall, project: &Value, value: &Value) -> Res<String> {
        Self::check_project(mall, project)?;
        known(value, &["staff", "title", "scope", "receipt"])?;
        let staff = self.check_staff(project, &value["staff"])?;
        let title = clean(&value["title"], "a task title", 72)?;
        let scope = clean(&value["scope"], "a bounded scope", 240)?;
        let receipt = Self::check_receipt(mall, project, &value["receipt"])?;
        self.db.transaction(|| {
            if self.db.int("SELECT count(*) AS n FROM staff_sessions WHERE project=? AND status<>'done'", std::slice::from_ref(project))? >= 32 { fail!("Finish an open session before adding more."); }
            let id = ids::uuid();
            self.db.run("INSERT INTO staff_sessions VALUES(?,?,?,?,?,?,'queued',?)", &[id.as_str().into(), project.clone(), staff.clone(), title.into(), scope.into(), receipt.clone(), self.clock.now().into()])?;
            self.add_history([id.as_str().into(), "assigned".into(), staff.clone(), "queued".into(), receipt.clone(), scope.into(), Value::Null])?;
            Ok(id)
        })
    }
    /// `value` is `{session, expected, next, note}` with `staff` for a handoff and `receipt` for newer
    /// evidence. `expected` is the version that was on screen: an older one is refused.
    pub fn transition(&self, mall: &Mall, project: &Value, value: &Value) -> Res<String> {
        Self::check_project(mall, project)?;
        known(value, &["session", "expected", "next", "staff", "note", "receipt"])?;
        let (Some(session), Some(expected)) = (id(&value["session"]), js::safe_int(&value["expected"]).filter(|n| *n >= 1)) else { fail!("Choose a current session.") };
        let note = clean(&value["note"], "a status or handoff note", 240)?;
        self.db.transaction(|| {
            let Some(row) = self.db.get("SELECT * FROM staff_sessions WHERE project=? AND id=?", &[project.clone(), session.into()])? else { fail!("Choose a session from this project.") };
            let at = &row["id"];
            if self.db.value("SELECT id FROM staff_history WHERE session=? ORDER BY id DESC LIMIT 1", std::slice::from_ref(at))? != expected { fail!("This session changed. Refresh before applying another update."); }
            let status = row["status"].as_str().unwrap_or("");
            if status == "done" { fail!("This session is closed."); }
            let evidence = if value["receipt"].is_null() { row["receipt"].clone() } else { Self::check_receipt(mall, project, &value["receipt"])? };
            if value["next"] == "handoff" {
                let staff = self.check_staff(project, &value["staff"])?;
                if staff == row["staff"] { fail!("Choose a different staff profile."); }
                self.db.run("UPDATE staff_sessions SET staff=?,status='queued',receipt=? WHERE id=?", &[staff.clone(), evidence.clone(), at.clone()])?;
                self.add_history([at.clone(), "handoff".into(), staff, "queued".into(), evidence, note.into(), row["staff"].clone()])?;
            } else {
                let next = next_states(status).iter().find(|s| value["next"] == **s).filter(|_| value["staff"].is_null());
                let Some(next) = next else { fail!("That status change does not follow the session workflow.") };
                self.db.run("UPDATE staff_sessions SET status=?,receipt=? WHERE id=?", &[(*next).into(), evidence.clone(), at.clone()])?;
                self.add_history([at.clone(), "status".into(), row["staff"].clone(), (*next).into(), evidence, note.into(), Value::Null])?;
            }
            Ok(at.as_str().unwrap_or("").to_owned())
        })
    }
    /// `target` is `{session, expected}`: a session of this project at its newest version, with room.
    pub fn check_trace_target(&self, mall: &Mall, project: &Value, target: &Value) -> Res<()> {
        Self::check_project(mall, project)?;
        known(target, &["session", "expected"])?;
        let (Some(session), Some(expected)) = (id(&target["session"]), js::safe_int(&target["expected"]).filter(|n| *n >= 1)) else { fail!("Choose a current staff session.") };
        let newest = self.db.get("SELECT h.id FROM staff_sessions s JOIN staff_history h ON h.session=s.id
      WHERE s.project=? AND s.id=? ORDER BY h.id DESC LIMIT 1", &[project.clone(), session.into()])?;
        let Some(newest) = newest else { fail!("Choose a session from this project.") };
        if newest["id"] != expected { fail!("This session changed. Refresh before attaching evidence."); }
        if self.db.int("SELECT count(*) AS n FROM staff_trace_summaries WHERE session=?", &[session.into()])? >= 12 { fail!("This session already has 12 transcript summaries."); }
        Ok(())
    }
    /// `chosen` is `{pickedPath, approved, provider}`. Only counts are kept, never the file's text.
    pub fn attach_trace(&self, mall: &Mall, project: &Value, target: &Value, chosen: &Value) -> Res<Value> {
        if chosen["approved"] != true { fail!("Approve a metadata-only import first."); }
        self.check_trace_target(mall, project, target)?;
        let counts = session_import::import(&chosen["pickedPath"], &chosen["approved"], chosen.get("provider").unwrap_or(&"codex".into()))?;
        self.db.transaction(|| {
            self.check_trace_target(mall, project, target)?;
            self.db.run("INSERT INTO staff_trace_summaries(session,history,imported,aggregate) VALUES(?,?,?,?)",
                &[target["session"].clone(), target["expected"].clone(), self.clock.now().into(), js::stringify(&counts).into()])?;
            Ok(counts)
        })
    }
    pub fn summary(&self, mall: &Mall, project: &Value) -> Res<Value> {
        if project.is_null() { return Ok(json!({"profiles": [], "sessions": [], "receipts": []})); }
        Self::check_project(mall, project)?;
        let mine = std::slice::from_ref(project);
        let profiles = self.db.all("SELECT id,label,role FROM staff_profiles WHERE project=? ORDER BY created,rowid", mine)?;
        let mut sessions = self.db.all("SELECT * FROM staff_sessions WHERE project=? ORDER BY status='done',created DESC,rowid DESC LIMIT 60", mine)?;
        for s in &mut sessions {
            let at = [s["id"].clone()];
            let mut history = self.db.all("SELECT id,at,kind,staff,status,receipt,note,prior FROM staff_history WHERE session=? ORDER BY id DESC LIMIT 60", &at)?;
            let traces = self.db.all("SELECT history,imported,aggregate FROM staff_trace_summaries WHERE session=? ORDER BY id DESC", &at)?.iter()
                .map(|t| Ok(json!({"revision": t["history"], "at": t["imported"], "summary": js::parse(t["aggregate"].as_str().unwrap_or("")).ok_or_else(|| Fail::new("A saved transcript summary could not be read."))?})))
                .collect::<Res<Value>>()?;
            let Some(newest) = history.first() else { fail!("A staff session has no history.") };
            let version = newest["id"].clone();
            history.reverse();
            let next = next_states(s["status"].as_str().unwrap_or("")).into();
            let history = history.into_iter().map(Value::Object).collect();
            for (k, v) in [("version", version), ("next", next), ("history", history), ("traces", traces)] { s.insert(k.into(), v); }
        }
        let receipts: Vec<Value> = mall.summary()?["receipts"].as_array().into_iter().flatten().filter(|r| r["project"] == *project).take(40).map(|r| json!({"id": r["id"], "status": r["status"]})).collect();
        Ok(json!({"profiles": profiles, "sessions": sessions, "receipts": receipts}))
    }
}

/// Where a tool is looked for. The platform is Node's name for it: `win32`, `darwin` or `linux`.
pub struct Search { pub path: Option<String>, pub platform: String }
impl Search {
    pub fn system() -> Self {
        let platform = match std::env::consts::OS { "windows" => "win32", "macos" => "darwin", other => other };
        Self { path: std::env::var("PATH").ok(), platform: platform.into() }
    }
    fn dirs(&self) -> Vec<PathBuf> {
        self.path.as_deref().unwrap_or("").split(if cfg!(windows) { ';' } else { ':' }).take(128)
            .map(|d| d.strip_prefix('"').and_then(|d| d.strip_suffix('"')).unwrap_or(d))
            .filter(|d| Path::new(d).is_absolute() && !is_remote(d)).map(PathBuf::from).collect()
    }
    /// The first tool of that name on PATH. With `native`, only a real program for this platform
    /// counts, never a script or a shim, and the answer is its real path.
    pub fn find(&self, name: &str, native: bool) -> Option<PathBuf> {
        let win = self.platform == "win32";
        let suffixes: &[&str] = match (win, native) { (true, true) => &[".exe"], (true, false) => &[".exe", ".cmd", ".bat"], _ => &[""] };
        self.dirs().iter().flat_map(|dir| suffixes.iter().map(move |s| dir.join(format!("{name}{s}")))).find_map(|candidate| {
            let link = fs::symlink_metadata(&candidate).ok()?;
            if !link.is_file() && !link.is_symlink() { return None; }
            if !native { return (win || runs(&link)).then_some(candidate); }
            let actual = files::real(&candidate).ok()?;
            if is_remote(&actual.to_string_lossy()) || !fs::metadata(&actual).is_ok_and(|m| m.is_file()) { return None; }
            let mut file = fs::File::open(&actual).ok()?;
            let info = file.metadata().ok()?;
            if !info.is_file() || !win && !runs(&info) { return None; }
            let mut magic = [0; 4];
            file.read_exact(&mut magic).ok()?;
            let real = match self.platform.as_str() {
                "win32" => magic.starts_with(b"MZ"),
                "darwin" => [0xfeed_facf_u32, 0xcffa_edfe, 0xcafe_babe, 0xbeba_feca, 0xcafe_babf, 0xbfba_feca].contains(&u32::from_be_bytes(magic)),
                _ => magic == *b"\x7fELF",
            };
            real.then_some(actual)
        })
    }
    pub fn discover(&self) -> Value {
        TOOLS.iter().map(|name| json!({"name": name, "found": self.find(name, false).is_some(), "diagnostic": self.find(name, true).is_some(), "mode": "path-only"})).collect()
    }
    /// The program that may be started with `--version` and nothing else, once the person approved it.
    pub fn version_program(&self, name: &str, approved: bool) -> Res<PathBuf> {
        if !TOOLS.contains(&name) { fail!("Unsupported local tool."); }
        if !approved { fail!("Approve this fixed version command first."); }
        self.find(name, true).ok_or_else(|| Fail::new("No eligible native executable on PATH. Shell and JavaScript shims are not run."))
    }
}
fn is_remote(path: &str) -> bool { path.len() > 1 && path.bytes().take(2).all(|c| c == b'/' || c == b'\\') }
#[cfg(unix)]
fn runs(m: &fs::Metadata) -> bool { std::os::unix::fs::PermissionsExt::mode(&m.permissions()) & 0o111 != 0 }
#[cfg(not(unix))]
fn runs(_: &fs::Metadata) -> bool { true }

/// What a finished `--version` run says: its output, the size of what it wrote as errors, and how it ended.
pub fn version_answer(name: &str, output: &[u8], errors: usize, code: Option<i32>) -> Value {
    if output.len() + errors > 2048 { return json!({"name": name, "status": "output-limit", "version": null}); }
    let text = String::from_utf8_lossy(output);
    let version = version_in(js::trim(&text)).filter(|_| code == Some(0));
    json!({"name": name, "status": if version.is_some() { "version-reported" } else { "unavailable" }, "version": version})
}
/// `1.2.3`, `1.2.3-beta.1`, with the tool's own name before it or ` (Claude Code)` after it.
fn version_in(text: &str) -> Option<&str> {
    let low = text.to_ascii_lowercase();
    let start = ["codex-cli ", "codex ", "claude-code ", "claude "].into_iter().find(|p| low.starts_with(p)).map_or(0, str::len);
    let end = low.strip_suffix(" (claude code)").unwrap_or(&low).len();
    let version = text.get(start..end)?;
    let (numbers, tag) = version.find(['-', '+']).map_or((version, None), |at| (&version[..at], Some(&version[at + 1..])));
    let parts: Vec<&str> = numbers.split('.').collect();
    let whole = parts.len() == 3 && parts.iter().all(|p| (1..=4).contains(&p.len()) && p.bytes().all(|c| c.is_ascii_digit()));
    let tagged = tag.is_none_or(|t| (1..=32).contains(&t.len()) && t.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'-')));
    (whole && tagged).then_some(version)
}
