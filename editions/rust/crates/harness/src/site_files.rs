//! A site is a folder of files inside a project's workspace. This lists and hashes that folder, hands
//! single files to a preview, and copies the site to a new folder. Rust counterpart of
//! `src/harness/site-files.js`.
//!
//! Only ordinary files count. A link, a pipe, a socket or a device is never followed or opened, and a
//! repository folder (.git) is never entered; each is reported as skipped. The hash covers every listed
//! file's name, length and bytes in one fixed order. Passing a limit is an error, never a shorter list: a
//! hash of part of a site would stand for files nobody listed. Nothing here runs or parses a file.
use crate::tools;
use liminal_base::{fail, files, js, json, plain, Fail, Res, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

const MB: u64 = 1024 * 1024;
/// `path`: the longest name `tools::inside` takes, counted with the site folder in front. A file past it
/// could be listed and hashed, yet neither checked nor drawn, so the survey refuses it.
#[derive(Clone, Copy, Debug)]
pub struct Limits { pub files: usize, pub bytes: u64, pub file: u64, pub pages: usize, pub depth: usize, pub folders: usize, pub skipped: usize, pub path: usize }
pub const LIMITS: Limits = Limits { files: 200, bytes: 20 * MB, file: 5 * MB, pages: 50, depth: 6, folders: 500, skipped: 200, path: 400 };
/// What the preview serves, by extension. A file of any other kind is listed and hashed, never served.
pub const TYPES: &[(&str, &str)] = &[(".html", "text/html; charset=utf-8"), (".htm", "text/html; charset=utf-8"), (".css", "text/css; charset=utf-8"), (".svg", "image/svg+xml"), (".png", "image/png"), (".jpg", "image/jpeg"), (".jpeg", "image/jpeg"),
    (".gif", "image/gif"), (".webp", "image/webp"), (".ico", "image/x-icon"), (".woff2", "font/woff2"), (".txt", "text/plain; charset=utf-8")];
const FOLDER: &str = "Give the site a folder inside the project, such as site or sites/quay: letters, digits, dots, dashes and underscores.";

pub(crate) fn size(n: u64) -> String {
    let short = |n: f64| js::num_text(js::fixed(n, 1).parse().unwrap_or(0.0));
    if n >= MB { format!("{} MB", short(n as f64 / MB as f64)) } else if n >= 1024 { format!("{} KB", short(n as f64 / 1024.0)) } else { format!("{n} bytes") }
}
/// The extension of a name as Node's `path.extname` reads it, in small letters.
pub(crate) fn extension(rel: &str) -> String { let base = rel.rsplit('/').next().unwrap_or(""); base.rfind('.').filter(|i| *i > 0 && base != "..").map_or(String::new(), |i| base[i..].to_lowercase()) }
fn type_of(rel: &str) -> Option<&'static str> { let e = extension(rel); TYPES.iter().find(|t| t.0 == e).map(|t| t.1) }
fn is_page(rel: &str) -> bool { let l = rel.to_ascii_lowercase(); l.ends_with(".html") || l.ends_with(".htm") }

pub fn folder_name(text: Option<&str>) -> Res<String> {
    let t = js::trim(text.unwrap_or("")).replace('\\', "/");
    let parts: Vec<&str> = t.strip_suffix('/').unwrap_or(&t).split('/').collect();
    let part = |p: &&str| (1..=60).contains(&p.len()) && p.as_bytes()[0].is_ascii_alphanumeric() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b));
    // Judged by the name alone: nothing exists under this root.
    if parts.len() > 3 || !parts.iter().all(part) || tools::inside(Path::new("no-such-folder-of-this-app"), &parts.join("/")).is_err() { fail!("{FOLDER}"); }
    Ok(parts.join("/"))
}
/// The site folder itself: a real folder, reached from the workspace without passing a link.
fn site_folder(workspace: &Path, folder: &str) -> Res<(String, PathBuf)> {
    let name = folder_name(Some(folder))?;
    let gone = || Fail(format!("There is no folder {name}/ in this project yet."));
    let not_real = || Fail(format!("{name}/ is not a real folder. A site has to be an ordinary folder inside the project, not a link or a file."));
    let or = |e: std::io::Error| if files::missing(&e) { gone() } else { not_real() };
    let root = files::real(workspace).map_err(or)?;
    let (top, _) = tools::inside(&root, &name).map_err(|_| not_real())?;
    if !fs::symlink_metadata(&top).map_err(or)?.is_dir() { return Err(not_real()); }
    Ok((name, top))
}
/// `tools::inside` is the one judge of names. Its sentence tells a repository folder from the rest.
fn refused_name(dir: &Path, name: &str) -> Option<&'static str> {
    match tools::inside(dir, name) { Ok((_, rel)) if rel == name => None, Err(e) if e.0.contains("repository folder") => Some("repository folder"), _ => Some("name not allowed") }
}
pub enum Unread { NotFile, TooLarge, Link, Failed }
/// Opened without following a link and without waiting, then judged by what was opened: a file swapped
/// for a link, a pipe or a device after it was listed is refused, and a pipe cannot hang.
pub fn read(file: &Path, max: u64) -> Result<Vec<u8>, Unread> {
    let f = plain::try_open(fs::OpenOptions::new().read(true), file).map_err(|_| if fs::symlink_metadata(file).is_ok_and(|m| m.is_symlink()) { Unread::Link } else { Unread::Failed })?;
    let m = f.metadata().map_err(|_| Unread::Failed)?;
    if !m.is_file() { return Err(Unread::NotFile); }
    if m.len() > max { return Err(Unread::TooLarge); }
    let mut out = Vec::with_capacity(m.len() as usize);
    f.take(m.len()).read_to_end(&mut out).map_err(|_| Unread::Failed)?;
    Ok(out)
}

#[derive(Clone, Debug)]
pub struct File { pub rel: String, pub bytes: u64, pub kind: Option<&'static str> }
/// The whole folder as it is now, known by one hash.
#[derive(Clone, Debug)]
pub struct Survey { pub files: Vec<File>, pub pages: Vec<String>, pub bytes: u64, pub sha: String, pub skipped: Vec<(String, &'static str)> }
impl Survey {
    pub fn files_json(&self) -> Value { self.files.iter().map(|f| json!({ "rel": f.rel, "bytes": f.bytes, "type": f.kind })).collect() }
    pub fn skipped_json(&self) -> Value { self.skipped.iter().map(|(rel, why)| json!({ "rel": rel, "why": why })).collect() }
}
struct Walk<'a> { lim: &'a Limits, under: usize, found: Vec<(String, PathBuf)>, skipped: Vec<(String, &'static str)>, folders: usize }
impl Walk<'_> {
    fn skip(&mut self, rel: String, why: &'static str) -> Res<()> {
        if self.skipped.len() >= self.lim.skipped { fail!("The site folder holds more than {} entries that are left out of a site, such as links and names that are not allowed, which is the most a site folder may hold. Take those entries out and try again.", self.lim.skipped); }
        self.skipped.push((rel, why));
        Ok(())
    }
    fn walk(&mut self, dir: &Path, prefix: &str, level: usize) -> Res<()> {
        let lim = self.lim;
        // No more is read of a folder than the limits could ever need.
        let most = lim.files + lim.folders + lim.skipped + 1;
        for e in plain::in_order(fs::read_dir(dir).map_err(|e| plain::told(&e, "opendir", dir))?, most)? {
            let (name, kind) = (e.file_name().to_string_lossy().into_owned(), e.file_type()?);
            let rel = format!("{prefix}{name}");
            let why = if kind.is_symlink() { Some("link") } else { refused_name(dir, &name).or((!kind.is_dir() && !kind.is_file()).then_some("not a file")) };
            if let Some(why) = why { self.skip(rel, why)?; continue; }
            if kind.is_dir() {
                if level >= lim.depth { fail!("The site has folders nested deeper than {} levels, which is the most a site may have. Move the files in {rel}/ closer to the top.", lim.depth); }
                self.folders += 1;
                if self.folders > lim.folders { fail!("The site has more than {} folders, which is the most a site may hold. Take some folders out and try again.", lim.folders); }
                self.walk(&dir.join(&name), &format!("{rel}/"), level + 1)?;
            } else {
                let long = self.under + js::len(&rel);
                if long > lim.path { fail!("{rel} has a path of {long} characters with the site folder in front, and {} is the longest a file of a site may have. Give the file or the folders it is in shorter names.", lim.path); }
                if self.found.len() >= lim.files { fail!("The site has more than {} files, which is the most a site may hold. Take some files out and try again.", lim.files); }
                self.found.push((rel, dir.join(&name)));
            }
        }
        Ok(())
    }
}
/// `under`: how long the site folder and its slash are. `keep` is filled with the bytes that were hashed.
fn survey(top: &Path, lim: &Limits, under: usize, mut keep: Option<&mut HashMap<String, Vec<u8>>>) -> Res<Survey> {
    let mut w = Walk { lim, under, found: Vec::new(), skipped: Vec::new(), folders: 0 };
    w.walk(top, "", 0)?;
    let mut found = std::mem::take(&mut w.found);
    found.sort_by(|a, b| js::cmp(&a.0, &b.0)); // code units, never the computer's language
    let (mut hashed, mut list, mut bytes) = (Vec::new(), Vec::new(), 0);
    for (rel, abs) in found {
        let data = match read(&abs, lim.file) {
            Ok(d) => d,
            Err(Unread::Link) => { w.skip(rel, "link")?; continue; }
            Err(Unread::NotFile) => { w.skip(rel, "not a file")?; continue; }
            Err(Unread::TooLarge) => fail!("{rel} is larger than {}, which is the most one file of a site may be. Make it smaller or take it out of the site.", size(lim.file)),
            Err(Unread::Failed) => fail!("{rel} could not be read. Check that the file can be opened, then try again."),
        };
        bytes += data.len() as u64;
        if bytes > lim.bytes { fail!("The site holds more than {} in all, which is the most a site may hold. Take some files out or make them smaller.", size(lim.bytes)); }
        for part in [rel.as_bytes(), format!("\0{}\0", data.len()).as_bytes(), &data] { hashed.extend_from_slice(part); }
        list.push(File { bytes: data.len() as u64, kind: type_of(&rel), rel: rel.clone() });
        if let Some(k) = keep.as_mut() { k.insert(rel, data); }
    }
    let pages: Vec<String> = list.iter().filter(|f| is_page(&f.rel)).map(|f| f.rel.clone()).collect();
    if pages.len() > lim.pages { fail!("The site has more than {} pages, which is the most a site may hold. Take some pages out and try again.", lim.pages); }
    w.skipped.sort_by(|a, b| js::cmp(&a.0, &b.0));
    Ok(Survey { files: list, pages, bytes, sha: js::sha256(hashed), skipped: w.skipped })
}
/// The site as it is now, with the folder's name.
pub fn scan(workspace: &Path, folder: &str, lim: &Limits) -> Res<(String, Survey)> {
    let (name, top) = site_folder(workspace, folder)?;
    let under = js::len(&name) + 1;
    Ok((name, survey(&top, lim, under, None)?))
}

#[derive(Clone, Debug)]
pub struct Served { pub abs: PathBuf, pub rel: String, pub kind: &'static str, pub bytes: u64 }
/// From the path part of an address to one servable file inside the site, or nothing: a preview answers
/// every refusal the same way, as a file that is not there.
pub fn resolve(workspace: &Path, folder: &str, pathname: &str, lim: &Limits) -> Option<Served> {
    let decoded = crate::site_rules::decode_uri(pathname)?; // decoded once: "%252e" stays a name
    let mut rel = decoded.strip_prefix('/').unwrap_or(&decoded).to_owned();
    if rel.chars().any(|c| c < ' ' || c == '\u{7f}' || c == '\\') { return None; }
    if rel.is_empty() || rel.ends_with('/') { rel += "index.html"; }
    if rel.split('/').any(|p| matches!(p, "" | "." | "..")) { return None; }
    let (abs, _) = tools::inside(&files::real(workspace).ok()?, &format!("{}/{rel}", folder_name(Some(folder)).ok()?)).ok()?;
    let (m, kind) = (fs::symlink_metadata(&abs).ok()?, type_of(&rel)?);
    (m.is_file() && m.len() <= lim.file).then(|| Served { abs, rel, kind, bytes: m.len() })
}

/// The real path of a place that may not exist yet: its nearest existing parent's, then the rest as
/// written. That parent has to be a folder.
fn real_place(abs: &Path) -> Option<PathBuf> {
    let (mut at, mut rest) = (abs.to_path_buf(), Vec::new());
    loop {
        match files::real(&at) {
            Ok(real) => return if rest.is_empty() || real.is_dir() { Some(rest.iter().rev().fold(real, |p, x| p.join(x))) } else { None },
            Err(e) if files::missing(&e) => { rest.push(at.file_name()?.to_owned()); if !at.pop() { return None; } }
            Err(_) => return None,
        }
    }
}
/// As the original compares: nothing is inside the top of a disk, which is never empty anyway.
fn within(outer: &Path, inner: &Path) -> bool { inner == outer || inner.to_string_lossy().starts_with(&format!("{}{}", outer.display(), std::path::MAIN_SEPARATOR)) }
/// Node's `path.resolve` of a full path.
fn resolved(p: &Path) -> PathBuf { let mut out = PathBuf::new(); for c in p.components() { match c { Component::ParentDir => { out.pop(); } Component::CurDir => {} c => out.push(c) } } out }
/// Copies the site as it was scanned into a new or empty folder, then scans the copy to see that it is the
/// same. Nothing is overwritten and nothing is removed. A site whose hash is not `expect` is refused
/// before the new folder is made. The bytes written are the ones that were hashed, so a file that changes
/// after the scan changes nothing in the copy.
pub fn export_to(workspace: &Path, folder: &str, dest: &str, expect: Option<&str>, lim: &Limits) -> Res<(PathBuf, Survey)> {
    if dest.contains('\0') || !Path::new(dest).is_absolute() { fail!("Give the full path of a new or empty folder to copy the site into."); }
    let out = resolved(Path::new(dest));
    let shown = out.display();
    let (name, top) = site_folder(workspace, folder)?;
    let mut hashed = HashMap::new();
    let site = survey(&top, lim, js::len(&name) + 1, Some(&mut hashed))?;
    if expect.is_some_and(|e| e != site.sha) { fail!("The files are not the ones that were approved. Nothing was copied."); }
    let there = match fs::symlink_metadata(&out) { Ok(m) => Some(Some(m)), Err(e) if files::missing(&e) => Some(None), Err(_) => None };
    let (Some(real), Some(there)) = (real_place(&out), there) else { fail!("{shown} cannot be reached. Choose a new or empty folder.") };
    let real_top = files::real(&top)?;
    if within(&real_top, &real) { fail!("The copy cannot go inside the site folder itself. Choose a new or empty folder outside the site."); }
    if within(&real, &real_top) { fail!("{shown} holds the site folder, so the copy cannot go there. Choose a new or empty folder somewhere else."); }
    if let Some(m) = there {
        if !m.is_dir() { fail!("{shown} is not a folder. Choose a new or empty folder."); }
        if fs::read_dir(&out)?.next().is_some() { fail!("{shown} is not empty. Choose a new or empty folder, so that nothing is overwritten."); }
    }
    for f in &site.files {
        let to = f.rel.split('/').fold(out.clone(), |p, x| p.join(x));
        let put = || -> std::io::Result<()> { if let Some(d) = to.parent() { fs::create_dir_all(d)?; } fs::OpenOptions::new().write(true).create_new(true).open(&to)?.write_all(&hashed[&f.rel]) };
        if put().is_err() { fail!("The copy stopped at {}, which could not be written. Nothing was removed; look in {shown}.", f.rel); }
    }
    if site.files.is_empty() { fs::create_dir_all(&out)?; }
    if survey(&out, lim, 0, None)?.sha != site.sha { fail!("The copy does not match the site. Nothing was removed; look in {shown}."); }
    Ok((out, site))
}
