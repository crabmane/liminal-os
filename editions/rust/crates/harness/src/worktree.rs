//! The proof that one README repair applies: git puts the approved patch on a throwaway copy of the sample, in a
//! folder of its own that is gone afterwards. Ported from src/core/worktree.js. Git is started with fixed
//! arguments and an emptied environment, without a shell, for at most ten seconds and 256 KB a call. Nothing of
//! the person's own files or git settings is read or changed.
use crate::devtools::run_program;
use liminal_base::{fail, ids, js, json, Fail, Res, Value};
use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::{fs, thread, time::Duration};

const RESERVED: &[&str] = &["con", "prn", "aux", "nul"];
fn is_doc(p: &str) -> bool { p.strip_prefix("docs/").and_then(|p| p.strip_suffix(".md")).is_some_and(|n| (1..=61).contains(&n.len()) && n.starts_with(|c: char| c.is_ascii_lowercase()) && n.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')) }
fn is_reserved(p: &str) -> bool {
    let n = p.trim_start_matches("docs/").trim_end_matches(".md");
    RESERVED.contains(&n) || n.strip_prefix("com").or_else(|| n.strip_prefix("lpt")).is_some_and(|d| d.len() == 1 && (b'1'..=b'9').contains(&d.as_bytes()[0]))
}
fn safe(v: &Value, max: usize) -> Option<&str> { v.as_str().filter(|t| t.len() <= max && !t.contains(['\0', '\r'])) }
/// `[words](docs/name.md)`, not after an exclamation mark: where each target begins, and the target.
fn links(line: &str) -> Vec<(usize, &str)> {
    let (mut out, mut at) = (Vec::new(), 0);
    while let Some(open) = line[at..].find('[').map(|i| at + i) {
        at = open + 1;
        if line[..open].ends_with('!') { continue; }
        let Some(words) = line[at..].find(']').filter(|n| *n > 0) else { continue };
        let start = at + words + 2;
        if !line[at + words..].starts_with("](") { continue; }
        let Some(end) = line[start..].find(')') else { continue };
        if is_doc(&line[start..start + end]) { out.push((start, &line[start..start + end])); at = start + end + 1; }
    }
    out
}
fn is_start(guide: &str) -> bool { let first = guide.split('\n').next().unwrap_or(""); ["# Getting Started", "# Quick Start"].iter().any(|t| first.strip_prefix(t).is_some_and(|r| r.chars().all(js::is_space))) }

/// The files of the sample, when the patch is exactly the repair that was checked here on its own.
fn checked(input: &Value) -> Res<Vec<(String, String)>> {
    let (readme, proposed, patch) = (safe(&input["readme"], 16_384).filter(|t| t.ends_with('\n')), safe(&input["proposed"], 16_384), safe(&input["patch"], 65_536));
    let (Some(readme), Some(proposed), Some(patch), Some(docs)) = (readme, proposed, patch, input["docs"].as_object()) else { fail!("Invalid fixture text.") };
    let docs: BTreeMap<&str, Option<&str>> = docs.iter().map(|(k, v)| (k.as_str(), safe(v, 16_384))).collect();
    if docs.is_empty() || docs.len() > 16 || docs.iter().any(|(k, v)| !is_doc(k) || is_reserved(k) || v.is_none()) { fail!("Only bounded local Markdown fixture guides are allowed."); }
    let (lines, revised): (Vec<&str>, Vec<&str>) = (readme.split('\n').collect(), proposed.split('\n').collect());
    if lines.len() != revised.len() { fail!("Only one verified README link may change."); }
    let breaks: Vec<_> = lines.iter().enumerate().flat_map(|(i, l)| links(l).into_iter().map(move |(at, target)| (i, at, target))).filter(|b| !docs.contains_key(b.2)).collect();
    let [(index, at, target)] = breaks[..] else { fail!("Expected exactly one broken local Markdown link.") };
    let old = lines[index];
    let repaired = docs.iter().any(|(k, text)| text.is_some_and(is_start) && revised[index] == format!("{}{k}{}", &old[..at], &old[at + target.len()..]));
    if !repaired || lines.iter().enumerate().any(|(i, l)| i != index && *l != revised[i]) { fail!("Only one verified README link may change."); }
    let lead = if index > 0 { vec![format!(" {}", lines[index - 1])] } else { Vec::new() };
    let tail = if index + 2 < lines.len() { vec![format!(" {}", lines[index + 1])] } else { Vec::new() };
    let span = format!("{},{}", index + 1 - lead.len(), lead.len() + tail.len() + 1);
    let mut expected: Vec<String> = vec!["diff --git a/README.md b/README.md".into(), "--- a/README.md".into(), "+++ b/README.md".into(), format!("@@ -{span} +{span} @@")];
    expected.extend(lead);
    expected.extend([format!("-{old}"), format!("+{}", revised[index])]);
    expected.extend(tail);
    expected.push(String::new());
    if patch != expected.join("\n") { fail!("Patch does not match the independently verified README repair."); }
    Ok(std::iter::once(("README.md".into(), readme.into())).chain(docs.iter().map(|(k, v)| ((*k).into(), v.unwrap_or("").into()))).collect())
}

// On Windows spawning a bare "git" can search the parent's PATH even when the child's
// PATH is empty. Resolve it once, only from the directories allowed for this staging run.
fn git_program(env: &[(OsString, OsString)]) -> Res<PathBuf> {
    let path = env.iter().find(|(k, _)| k.eq_ignore_ascii_case("PATH")).map(|(_, v)| v);
    for dir in path.into_iter().flat_map(std::env::split_paths).filter(|p| p.is_absolute()) {
        let file = dir.join(if cfg!(windows) { "git.exe" } else { "git" });
        let Ok(info) = file.metadata() else { continue };
        if !info.is_file() { continue; }
        #[cfg(unix)]
        if std::os::unix::fs::PermissionsExt::mode(&info.permissions()) & 0o111 == 0 { continue; }
        return Ok(file);
    }
    fail!("Git is unavailable. Install Git to use worktree staging.")
}

struct Git<'a> { program: PathBuf, hooks: PathBuf, env: Vec<(OsString, OsString)>, base: &'a Path }
impl Git<'_> {
    fn run(&self, cwd: &Path, args: &[&str], stage: &str, input: Option<&str>) -> Res<String> {
        let mut hooks = OsString::from("core.hooksPath=");
        hooks.push(&self.hooks);
        let mut c = Command::new(&self.program);
        c.arg("-c").arg(hooks);
        for set in ["core.autocrlf=false", "core.safecrlf=false", "commit.gpgsign=false", "core.fsmonitor=false", "protocol.allow=never"] { c.args(["-c", set]); }
        c.args(args).current_dir(cwd).env_clear().envs(self.env.iter().map(|(k, v)| (k, v)));
        for name in ["HOME", "USERPROFILE", "XDG_CONFIG_HOME"] { c.env(name, self.base); }
        for name in ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM"] { c.env(name, self.base.join("empty-gitconfig")); }
        for (name, v) in [("GIT_CONFIG_NOSYSTEM", "1"), ("GIT_TERMINAL_PROMPT", "0"), ("GIT_PROTOCOL_FROM_USER", "0"), ("GIT_OPTIONAL_LOCKS", "0"), ("GIT_AUTHOR_NAME", "Liminal Fixture"), ("GIT_AUTHOR_EMAIL", "fixture@local.invalid"),
            ("GIT_COMMITTER_NAME", "Liminal Fixture"), ("GIT_COMMITTER_EMAIL", "fixture@local.invalid"), ("LC_ALL", "C")] { c.env(name, v); }
        match run_program(&mut c, input, 10_000, 262_144) {
            Ok(r) if r.code == Some(0) => Ok(r.out),
            Err(e) if e.0.contains("(os error 2)") => fail!("Git is unavailable. Install Git to use worktree staging."),
            _ => fail!("Git fixture worktree could not {stage}."),
        }
    }
    fn status(&self, cwd: &Path) -> Res<String> { self.run(cwd, &["status", "--porcelain=v1", "-z", "--untracked-files=all"], "check changed paths", None) }
}
fn content(root: &Path, rel: &str) -> Res<Vec<u8>> {
    let file = root.join(rel);
    if !fs::symlink_metadata(&file)?.is_file() { fail!("Fixture is not a regular file."); }
    Ok(fs::read(file)?)
}
fn write_new(file: &Path, text: &str) -> Res<()> { std::io::Write::write_all(&mut fs::OpenOptions::new().write(true).create_new(true).open(file)?, text.as_bytes())?; Ok(()) }
fn staged(base: &Path, path: Vec<(OsString, OsString)>, files: &[(String, String)], input: &Value) -> Res<Value> {
    let (repo, work) = (base.join("original"), base.join("staged"));
    let git = Git { program: git_program(&path)?, hooks: base.join("empty-hooks"), env: path, base };
    fs::create_dir(&repo)?;
    fs::create_dir(&git.hooks)?;
    write_new(&base.join("empty-gitconfig"), "")?;
    fs::create_dir(repo.join("docs"))?;
    for (rel, text) in files { write_new(&repo.join(rel), text)?; }
    let (patch, proposed) = (input["patch"].as_str(), input["proposed"].as_str().unwrap_or(""));
    git.run(&repo, &["init", "--quiet", "--template=", "."], "initialize", None)?;
    git.run(&repo, &["add", "--"].into_iter().chain(files.iter().map(|f| f.0.as_str())).collect::<Vec<_>>(), "record fixture paths", None)?;
    git.run(&repo, &["commit", "--quiet", "--no-verify", "-m", "Synthetic fixture baseline"], "record synthetic baseline", None)?;
    if !git.status(&repo)?.is_empty() { fail!("The original synthetic snapshot is not clean."); }
    let at = work.to_str().ok_or_else(|| Fail::new("Git fixture worktree could not create the private staging copy."))?;
    git.run(&repo, &["worktree", "add", "--quiet", "--detach", at, "HEAD"], "create the private staging copy", None)?;
    if !git.status(&work)?.is_empty() { fail!("The staging copy is not clean."); }
    git.run(&work, &["apply", "--check", "--whitespace=nowarn", "-"], "validate the patch", patch)?;
    git.run(&work, &["apply", "--whitespace=nowarn", "-"], "apply the approved patch", patch)?;
    if git.status(&work)? != " M README.md\0" { fail!("Unexpected changed paths in the staging copy."); }
    for (rel, text) in files {
        if content(&repo, rel)? != text.as_bytes() { fail!("Original fixture content changed."); }
        if content(&work, rel)? != (if rel == "README.md" { proposed } else { text }).as_bytes() { fail!("Staged content did not match the approved result."); }
    }
    if !git.status(&repo)?.is_empty() { fail!("The original synthetic snapshot changed."); }
    git.run(&repo, &["worktree", "remove", "--force", at], "remove the temporary worktree", None)?;
    Ok(json!({ "engine": "git-worktree", "changedPaths": ["README.md"], "originalUnchanged": true, "cleanupComplete": true, "stagedSha256": js::sha256(proposed) }))
}

/// `{ readme, docs, patch, proposed, approved }` of a sample, as a receipt keeps them.
pub fn stage_fixture_worktree(input: &Value) -> Res<Value> {
    let keep = |k: &OsString| k.to_str().is_some_and(|k| ["PATH", "SYSTEMROOT", "WINDIR", "PATHEXT"].contains(&k.to_ascii_uppercase().as_str()));
    stage_in(input, &std::env::temp_dir(), std::env::vars_os().filter(|(k, _)| keep(k)).collect())
}
/// The same below `temp`, with only `path` of the environment kept, which says where git is.
pub fn stage_in(input: &Value, temp: &Path, path: Vec<(OsString, OsString)>) -> Res<Value> {
    if input["approved"] != true { fail!("Approve creating the temporary Git worktree explicitly."); }
    let files = checked(input)?;
    let base = temp.join(format!("liminal-fixture-git-{}", ids::hex(6)));
    let mut make = fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut make, 0o700);
    make.create(&base)?;
    let done = staged(&base, path, &files, input);
    for wait in [70, 140, 210, 0] {
        match fs::remove_dir_all(&base) { Ok(()) => return done, Err(e) if e.kind() == std::io::ErrorKind::NotFound => return done, Err(_) => thread::sleep(Duration::from_millis(wait)) }
    }
    fail!("The app could not remove its temporary Git worktree.")
}
