//! The tools agents may call. Every file tool is confined to the task's project workspace: relative
//! paths only, no "..", no links followed, size caps on everything. Risk decides what happens: read
//! runs, write waits for an approval bound to that exact call, delegate starts a sub-task, command
//! runs one of the checks a person defined. There is no shell tool. Rust counterpart of
//! `src/harness/tools.js`.
use crate::pattern::Pattern;
use liminal_base::{fail, files, js, json, Map, Res, Value};
pub(crate) use liminal_base::plain::told;
use liminal_base::plain::{listed, read_text};
pub(crate) use liminal_base::plain::open;
use liminal_base::secrets::mask_would_replace;
pub use liminal_base::secrets::{redact, MASK};
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

const READ_MAX: u64 = 64 * 1024;
const WRITE_MAX: u64 = 256 * 1024;
pub const OUT_MAX: usize = 16 * 1024;
const LIST_MAX: usize = 200;
const WALK_MAX: usize = 500;

pub struct Tool { pub name: &'static str, pub risk: &'static str, pub description: &'static str, /** Name, description, required. */ pub args: &'static [(&'static str, &'static str, bool)] }
pub const TOOLS: &[Tool] = &[
    Tool { name: "list_files", risk: "read", description: "List the files and folders in a folder of the project workspace.",
        args: &[("path", "Folder, relative to the workspace. Default: the workspace itself.", false)] },
    Tool { name: "read_file", risk: "read", description: "Read a text file from the project workspace (first 64 KB).",
        args: &[("path", "File path, relative to the workspace.", true)] },
    Tool { name: "search_files", risk: "read", description: "Find lines containing some text in the workspace's text files.",
        args: &[("query", "Text to look for (not case sensitive).", true)] },
    Tool { name: "write_file", risk: "write", description: "Create or replace a text file in the project workspace. The user must approve each write.",
        args: &[("path", "File path, relative to the workspace.", true), ("content", "The whole new file content.", true)] },
    Tool { name: "delegate", risk: "delegate", description: "Hand part of the work to another agent of the colony by name and wait for its result.",
        args: &[("agent", "Name of the agent to ask.", true), ("title", "Short title for the sub-task.", true), ("goal", "What the agent should do and report back.", true)] },
    Tool { name: "recall", risk: "read", description: "Search the colony memory you may read (your notes, your department's, this project's and colony knowledge) by keywords.",
        args: &[("query", "Keywords to look for.", true)] },
    Tool { name: "git_status", risk: "read", description: "Show the project repository: branch, commits since it started, and uncommitted changes.",
        args: &[] },
    Tool { name: "git_diff", risk: "read", description: "Show what changed in the workspace since the last commit (first 16 KB). Optionally one file or folder.",
        args: &[("path", "A file or folder, relative to the workspace. Default: everything.", false)] },
    Tool { name: "git_log", risk: "read", description: "List recent commits of the project repository.",
        args: &[("limit", "How many commits, 1–100 (default 10).", false)] },
    Tool { name: "git_commit", risk: "write", description: "Commit every change in the workspace to the project repository. The user must approve each commit. Nothing is pushed anywhere.",
        args: &[("message", "The commit message, one line.", true)] },
    Tool { name: "run_check", risk: "command", description: "Run one of the checks the user defined for this project (for example \"test\" or \"build\") and get its result and the end of its output. You cannot run any other command.",
        args: &[("name", "The check's name.", true)] },
    Tool { name: "remember", risk: "write", description: "Save a note to colony memory for later tasks. The user must approve each one.",
        args: &[("title", "Short title.", true), ("body", "The note, up to 8000 characters.", true), ("scope", "\"agent\" (your own notes, the default), \"department\" or \"project\".", false), ("kind", "\"note\" (the default), \"preference\", \"decision\" or \"outcome\".", false)] },
];
pub fn tool(name: &str) -> Option<&'static Tool> { TOOLS.iter().find(|t| t.name == name) }

/// What a model is offered.
pub fn definitions() -> Vec<Value> {
    TOOLS.iter().map(|t| {
        let props: Map<String, Value> = t.args.iter().map(|(k, d, _)| ((*k).into(), json!({ "type": "string", "description": d }))).collect();
        let need: Vec<&str> = t.args.iter().filter(|a| a.2).map(|a| a.0).collect();
        json!({ "type": "function", "function": { "name": t.name, "description": t.description, "parameters": { "type": "object", "properties": props, "required": need } } })
    }).collect()
}

/// Stable JSON, so the same call always hashes the same way.
pub fn canonical(v: &Value) -> String {
    match v {
        Value::Array(a) => format!("[{}]", a.iter().map(canonical).collect::<Vec<_>>().join(",")),
        Value::Object(m) => {
            let mut keys: Vec<&String> = m.keys().collect();
            keys.sort_by(|a, b| js::cmp(a, b));
            format!("{{{}}}", keys.into_iter().map(|k| js::quote(k) + ":" + &canonical(&m[k])).collect::<Vec<_>>().join(","))
        }
        v => js::stringify(v),
    }
}
/// What an approval is bound to: this tool with exactly these arguments.
pub fn digest(tool: &str, args: &Value) -> String { js::sha256(format!("{tool}\n{}", canonical(args))) }

/// Why the arguments do not fit the tool, or nothing.
pub fn check_args(name: &str, args: &Value) -> Option<String> {
    let Some(t) = tool(name) else { return Some(format!("There is no tool named \"{}\". Use one of: {}.", js::head(name, 60), TOOLS.iter().map(|t| t.name).collect::<Vec<_>>().join(", "))) };
    let Value::Object(given) = args else { return Some("The arguments must be a JSON object.".into()) };
    if let Some(k) = given.keys().find(|k| !t.args.iter().any(|a| a.0 == *k)) { return Some(format!("{name} takes no \"{k}\" argument.")); }
    if let Some(a) = t.args.iter().find(|a| a.2 && !given.get(a.0).is_some_and(Value::is_string)) { return Some(format!("{name} needs \"{}\" as text.", a.0)); }
    given.iter().find(|(_, v)| !v.is_string()).map(|(k, _)| format!("\"{k}\" must be text."))
}

/// Quoted data is handed to a model between a line of <<< and a line of >>>. A line of the data that
/// begins with either is set off, so the data cannot end its own block.
pub fn unmark(s: &str) -> String {
    static LINE: LazyLock<Pattern> = LazyLock::new(|| Pattern::new("^([ \\t]*)(<<<|>>>)"));
    // A line ends where JavaScript's multiline flag says one does.
    s.split_inclusive(['\n', '\r', '\u{2028}', '\u{2029}']).map(|l| LINE.replace(l, |f, c| format!("{}| {}", f.text(1, c), f.text(2, c)))).collect()
}
fn clip(s: String) -> String { if js::len(&s) > OUT_MAX { format!("{}\n[cut at {OUT_MAX} characters]", js::head(&s, OUT_MAX)) } else { s } }

/// Git runs programs its settings name, so no file tool reaches a repository's own folder: any letter
/// case, the short name Windows gives it, and the characters macOS leaves out when it compares names.
pub fn repo_folder(name: &str) -> bool {
    static NAME: LazyLock<Pattern> = LazyLock::new(|| Pattern::any_case(r"^(\.git|git~\d+)[. ]*(:.*)?$"));
    let seen: String = name.chars().filter(|c| !matches!(c, '\u{200c}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{206a}'..='\u{206f}' | '\u{feff}')).collect();
    NAME.test(&seen)
}
fn reserved(name: &str) -> bool {
    static NAME: LazyLock<Pattern> = LazyLock::new(|| Pattern::any_case(r"^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$"));
    NAME.test(name)
}

/// A path of the workspace, checked: where it is and what it is called there.
pub fn inside(root: &Path, rel: &str) -> Res<(PathBuf, String)> {
    if js::len(rel) > 400 || rel.chars().any(|c| c < ' ') { fail!("Give a short relative path."); }
    let norm = rel.replace('\\', "/");
    if norm.starts_with('/') || norm.contains(':') { fail!("Use a path relative to the project workspace."); }
    let parts: Vec<&str> = norm.split('/').filter(|p| !p.is_empty() && *p != ".").collect();
    if parts.contains(&"..") { fail!("Paths must stay inside the project workspace."); }
    if parts.iter().any(|p| reserved(p) || p.contains(['<', '>', '"', '|', '?', '*']) || p.ends_with([' ', '.'])) { fail!("That file name is not allowed."); }
    if parts.iter().any(|p| repo_folder(p)) { fail!("The repository folder (.git) is not reached through file tools. Use the repository tools."); }
    let mut at = root.to_path_buf();
    for (i, p) in parts.iter().enumerate() {
        at.push(p);
        match fs::symlink_metadata(&at) {
            Ok(m) if m.file_type().is_symlink() => fail!("Symbolic links are not followed."),
            // A child of a regular file is never an absent place where work may be created.
            // Some Windows filesystems report it as NotFound rather than NotADirectory.
            Ok(m) if i + 1 < parts.len() && !m.is_dir() => {
                return Err(told(&std::io::Error::from(std::io::ErrorKind::NotADirectory), "lstat", &at.join(parts[i + 1])));
            }
            Ok(_) => {}
            Err(e) if files::missing(&e) => break,
            Err(e) => return Err(told(&e, "lstat", &at)),
        }
    }
    Ok((parts.iter().fold(root.to_path_buf(), |p, x| p.join(x)), if parts.is_empty() { ".".into() } else { parts.join("/") }))
}

/// The start of a text file, for the repository tools.
pub(crate) fn repo_text(file: &Path, max: u64) -> Res<String> { read_text(file, max).map(|t| t.text) }
/// What a write would replace: "absent" or the SHA-256 of the file. Nothing when the path is one the
/// write itself will refuse.
pub fn file_state(path: &str, workspace: &Path) -> Option<String> {
    let (abs, _) = inside(&files::real(workspace).ok()?, path).ok()?;
    match fs::symlink_metadata(&abs) {
        Err(e) if files::missing(&e) => return Some("absent".into()),
        Ok(m) if m.is_file() => {}
        _ => return None,
    }
    let mut bytes = Vec::new();
    open(fs::OpenOptions::new().read(true), &abs).ok()?.read_to_end(&mut bytes).ok()?;
    Some(js::sha256(bytes))
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) -> Res<()> {
    for (name, kind) in listed(dir)? {
        if out.len() >= WALK_MAX { return Ok(()); }
        if kind.is_symlink() || repo_folder(&name) { continue; }
        let abs = dir.join(name);
        if kind.is_dir() { walk(&abs, out)?; } else if kind.is_file() { out.push(abs); }
    }
    Ok(())
}

/// Runs one already-approved (or read-only) file tool. Returns the text the model sees. `was` is the
/// file as it was when the owner was asked.
pub fn run(name: &str, args: &Value, workspace: &Path, was: Option<&str>) -> Res<String> {
    let root = files::real(workspace).map_err(|e| told(&e, "realpath", workspace))?;
    let arg = |k: &str| args[k].as_str();
    match name {
        "list_files" => {
            let (abs, rel) = inside(&root, arg("path").unwrap_or("."))?;
            let entries = listed(&abs)?;
            let mut lines: Vec<String> = entries.iter().take(LIST_MAX).map(|(n, k)| if k.is_symlink() { format!("{n} (link, not followed)") } else if k.is_dir() { format!("{n}/") } else { n.clone() }).collect();
            if entries.len() > LIST_MAX { lines.push(format!("[{} more not shown]", entries.len() - LIST_MAX)); }
            Ok(clip(redact(&format!("{rel}:\n{}", if lines.is_empty() { "(empty)".into() } else { lines.join("\n") }))))
        }
        "read_file" => {
            let (abs, rel) = inside(&root, arg("path").unwrap_or("."))?;
            let r = read_text(&abs, READ_MAX)?;
            Ok(clip(redact(&(r.text + &if r.cut { format!("\n[{rel} is {} bytes; only the first {READ_MAX} were read]", r.size) } else { String::new() }))))
        }
        "search_files" => {
            let q = js::trim(arg("query").unwrap_or("")).to_lowercase();
            if q.is_empty() || js::len(&q) > 200 { fail!("Give 1–200 characters to look for."); }
            let (mut found, mut hits) = (Vec::new(), Vec::new());
            walk(&root, &mut found)?;
            for abs in found {
                let Ok(r) = read_text(&abs, WRITE_MAX) else { continue };
                let rel = abs.strip_prefix(&root).unwrap_or(&abs).to_string_lossy().replace(std::path::MAIN_SEPARATOR, "/");
                for (i, line) in r.text.split('\n').enumerate() {
                    if hits.len() < 50 && line.to_lowercase().contains(&q) { hits.push(format!("{rel}:{}: {}", i + 1, js::head(&redact(line), 200))); }
                }
                if hits.len() >= 50 { break; }
            }
            Ok(clip(redact(&if hits.is_empty() { "No matches.".into() } else { hits.join("\n") })))
        }
        "write_file" => write_file(&root, workspace, arg("path").unwrap_or("."), arg("content").unwrap_or(""), was),
        _ => fail!("{name} does not run here."),
    }
}
fn write_file(root: &Path, workspace: &Path, path: &str, content: &str, was: Option<&str>) -> Res<String> {
    let (abs, rel) = inside(root, path)?;
    if rel == "." { fail!("Name a file to write."); }
    let now = match fs::symlink_metadata(&abs) { Ok(m) => Some(m), Err(e) if files::missing(&e) => None, Err(e) => return Err(told(&e, "lstat", &abs)) };
    if now.as_ref().is_some_and(|m| !m.is_file()) { fail!("That is not a file."); }
    if content.len() as u64 > WRITE_MAX { fail!("A file may be at most {} KB.", WRITE_MAX / 1024); }
    // The approval was for the file as it was when it was asked.
    if was.is_some_and(|was| file_state(path, workspace).as_deref() != Some(was)) { fail!("That file changed after you asked. Read it again and propose the write again."); }
    if now.is_some() && content.contains(MASK) && mask_would_replace(&read_text(&abs, WRITE_MAX)?.text, content) {
        fail!("{rel} was not changed: your content has {MASK} where the file holds a real value. Keep those lines out of your change, or ask the user to edit them.");
    }
    if let Some(dir) = abs.parent() { fs::create_dir_all(dir).map_err(|e| told(&e, "mkdir", dir))?; }
    inside(root, path)?; // the folders just made are real folders, not links
    // Opened without truncating, so nothing changes until the file is known to be an ordinary file
    // with one name: a hard link would carry the write to a file outside the workspace.
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(false);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut f = open(&mut options, &abs)?;
    let m = f.metadata()?;
    if !m.is_file() { fail!("That is not a file."); }
    if files::links(&m) > 1 { fail!("That file has another name (a hard link), so the write could reach outside the workspace. It was not changed."); }
    f.set_len(0)?;
    f.seek(SeekFrom::Start(0))?;
    f.write_all(content.as_bytes())?;
    Ok(format!("Wrote {} bytes to {rel}.", content.len()))
}

/// What the approval card shows: the tool, the file and the start of the content.
pub(crate) const SUMMARY_MAX: usize = 600;
pub fn summary(name: &str, args: &Value) -> String {
    let arg = |k: &str| args[k].as_str().unwrap_or("");
    match name {
        "remember" => format!("Save to {} memory: “{}”\n{}", js::head(Some(arg("scope")).filter(|s| !s.is_empty()).unwrap_or("agent"), 20), js::head(arg("title"), 120), js::head(arg("body"), 600)),
        "write_file" => {
            let content = arg("content");
            let n = content.chars().count();
            // An approval is for the whole file. When only its start fits here, the summary says so.
            format!("Write {} bytes to {}:\n{}", content.len(), js::head(arg("path"), 200), content.chars().take(SUMMARY_MAX).collect::<String>())
                + &if n > SUMMARY_MAX { format!("\n[These are the first {SUMMARY_MAX} of {n} characters. Read the whole file before you approve: the Approval Office shows it, and so does \"approvals show\".]") } else { String::new() }
        }
        _ => format!("{name} {}", js::head(&canonical(args), 400)),
    }
}
