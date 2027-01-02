//! The files of the Media Studio: images, videos and sound files in a project's workspace. This says what
//! a file is, hashes it, lists the ones a production could take, copies one the owner picked into the
//! workspace, and checks subtitles. Rust counterpart of `src/harness/media-files.js`.
//!
//! What a file is comes from its first bytes, never from its name, and one this app does not take is named
//! in plain words. Only ordinary files count: a link, a pipe or a device is never followed or waited for. A
//! hash is of a file that stood still. Nothing is overwritten: a file is brought in under a name that was
//! free, and only once every byte of it has been written. File names and contents are untrusted; nothing
//! here runs, draws or decodes them, so no length and no size in pixels is reported.
//!
//! The original reads between other work of its window. Here a call returns when it is done; `inspect` and
//! `bring_in` need no harness, so a window calls them from a thread of its own.
use crate::devtools::legible;
use crate::tools;
use liminal_base::{fail, files, ids, js, json, plain, unicode, Fail, Res, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex};

const KB: u64 = 1024;
const MB: u64 = 1024 * KB;
const GB: u64 = 1024 * MB;
/// `ext` has no dot. The first one is given to a file whose own does not fit.
#[derive(Debug, PartialEq, Eq)]
pub struct Type { pub id: &'static str, pub kind: &'static str, pub label: &'static str, pub ext: &'static [&'static str] }
macro_rules! types { ($($id:literal $kind:literal $label:literal $ext:expr),+) => { &[$(Type { id: $id, kind: $kind, label: $label, ext: &$ext }),+] } }
pub const TYPES: &[Type] = types![
    "png" "image" "PNG" ["png"], "jpeg" "image" "JPEG" ["jpg", "jpeg", "jfif"], "gif" "image" "GIF" ["gif"], "webp" "image" "WebP" ["webp"], "svg" "image" "SVG" ["svg"],
    "mp4" "video" "MP4" ["mp4", "m4v"], "webm" "video" "WebM" ["webm"], "mp3" "audio" "MP3" ["mp3"], "wav" "audio" "WAV" ["wav"]];
pub const MEDIA_KINDS: &[(&str, &str)] = &[("image", "image"), ("thumbnail", "image"), ("video", "video"), ("audio", "audio")];
pub fn type_of(id: &str) -> Option<&'static Type> { TYPES.iter().find(|t| t.id == id) }
pub(crate) fn takes(kind: &str) -> Option<&'static str> { MEDIA_KINDS.iter().find(|k| k.0 == kind).map(|k| k.1) }
/// `list`: files shown. `walk`: entries looked at. `depth`: folders below the workspace. `subtitles`: characters.
#[derive(Clone, Copy, Debug)]
pub struct Limits { pub bytes: u64, pub list: usize, pub walk: usize, pub depth: usize, pub subtitles: usize, pub cues: usize }
pub const LIMITS: Limits = Limits { bytes: 2 * GB, list: 500, walk: 5000, depth: 8, subtitles: 500_000, cues: 5000 };

const HEAD: usize = 4096; // the most that is read to tell what a file is
const CHUNK: usize = 256 * 1024;
const FOLDER: &str = "media"; // where a file that is brought in goes, inside the workspace
const NAME: usize = 80; // the longest name such a file gets
const TRIES: usize = 999;

fn size(n: u64) -> String { if n >= GB { format!("{} GB", js::num_text(js::fixed(n as f64 / GB as f64, 2).parse().unwrap_or(0.0))) } else { crate::site_files::size(n) } }
/// Why a file is not taken: missing, link, not a file, empty, too large, changed, type, unreadable, stopped,
/// or nothing where the words are all there is.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Refused { pub why: &'static str, pub text: String }
impl From<Refused> for Fail { fn from(r: Refused) -> Self { Fail(r.text) } }
impl From<Fail> for Refused { fn from(f: Fail) -> Self { Self { why: "", text: f.0 } } }
fn refused(why: &'static str, text: String) -> Refused { Refused { why, text } }
fn an(word: &str) -> &'static str { if word.starts_with(['M', 'S', 'i', 'a']) { "an" } else { "a" } }
fn either(words: &[&str]) -> String { match words.split_last() { Some((l, first)) if !first.is_empty() => format!("{} or {l}", first.join(", ")), Some((l, _)) => (*l).into(), None => String::new() } }
/// A name as it goes into a sentence: no character that hides or turns the reading direction, and not too long.
fn shown(name: &str) -> String { let s = legible(name); if js::len(&s) > NAME { format!("{}…", js::head(&s, NAME - 1)) } else { s } }

// What a file is, from its first bytes
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Seen { Type(&'static str), Saw(String) }
fn saw(what: &str) -> Seen { Seen::Saw(what.into()) }
fn part(b: &[u8], from: usize, to: usize) -> &[u8] { b.get(from.min(b.len())..to.min(b.len())).unwrap_or(&[]) }
/// The files that begin with a box called ftyp, by the brand they put first. M4A is the same container with
/// sound only: every MP4 counts as a video here, so it is named and refused. A sound-only file that calls
/// itself isom or mp42 cannot be told from a video by its first bytes, and is taken as MP4.
fn boxed(b: &[u8]) -> Seen {
    let brand = part(b, 8, 12);
    if matches!(brand, b"isom" | b"mp41" | b"mp42" | b"avc1" | b"dash" | b"M4V " | b"M4VH" | b"M4VP") || brand.starts_with(b"iso") && matches!(brand[3], b'2'..=b'9') { return Seen::Type("mp4"); }
    let end = b.len().min(u32::from_be_bytes([b[0], b[1], b[2], b[3]]) as usize);
    let avif = |x: &[u8]| x == b"avif" || x == b"avis";
    let mut others = (16..).step_by(4).take_while(|at| at + 4 <= end).map(|at| &b[at..at + 4]);
    if avif(brand) || matches!(brand, b"mif1" | b"msf1") && others.any(avif) { return saw("an AVIF image"); }
    saw(match brand {
        b"heic" | b"heix" | b"heim" | b"heis" | b"hevc" | b"hevx" | b"hevm" | b"hevs" | b"mif1" | b"msf1" => "a HEIC image",
        b"qt  " => "a QuickTime video", b"M4A " | b"M4B " => "an M4A sound file", x if x.starts_with(b"3g") => "a 3GP video", _ => "a relative of MP4 that this app does not take",
    })
}
/// A number of an EBML file (WebM, Matroska): the first byte says how many bytes the number has.
fn vint(b: &[u8], at: usize, whole: bool) -> Option<(u64, usize)> {
    let first = *b.get(at).filter(|f| **f != 0)?;
    let len = first.leading_zeros() as usize + 1;
    if at + len > b.len() { return None; }
    let start = u64::from(if whole { first } else { first & (0xffu16 >> len) as u8 });
    Some((b[at + 1..at + len].iter().fold(start, |n, x| n * 256 + u64::from(*x)), at + len))
}
/// WebM and Matroska begin alike. Only the DocType in the header tells them apart.
fn doc_type(b: &[u8]) -> Option<&[u8]> {
    let (n, mut at) = vint(b, 4, false)?;
    let end = (at as u64).saturating_add(n);
    while at < b.len() && (at as u64) < end {
        let (id, next) = vint(b, at, true)?;
        let (len, next) = vint(b, next, false)?;
        let to = usize::try_from(len).ok().and_then(|l| next.checked_add(l)).unwrap_or(usize::MAX);
        if id == 0x4282 { return part(b, next, to).split(|c| *c == 0).next(); }
        at = to;
    }
    None
}
/// The four bytes that begin a frame of MP3. Each part has values that never occur in one, which keeps out
/// text in UTF-16 (it begins with the same eight bits) and AAC (it has no layer).
fn frame(b: &[u8]) -> bool { b.len() >= 4 && b[0] == 0xff && b[1] & 0xe0 == 0xe0 && b[1] >> 3 & 3 != 1 && b[1] >> 1 & 3 == 1 && b[2] >> 4 != 0 && b[2] >> 4 != 15 && b[2] >> 2 & 3 != 3 }
/// A tag in front of the sound. Three letters alone could begin a text, so its version and the four bytes of
/// its length (each below 128) have to be right as well.
fn tagged(b: &[u8]) -> bool { b.len() >= 10 && b.starts_with(b"ID3") && (2..=4).contains(&b[3]) && b[4] != 0xff && b[6..10].iter().all(|x| *x < 0x80) }
/// Other sound may carry the same tag. It is named when it is seen right behind a tag that ends inside the head.
fn behind_tag(b: &[u8]) -> Option<&'static str> {
    let at = 10 + b[6..10].iter().fold(0usize, |n, x| n << 7 | usize::from(*x)) + if b[5] & 0x10 != 0 { 10 } else { 0 };
    match part(b, at, at + 4) { b"fLaC" => Some("a FLAC sound file"), b"OggS" => Some("an Ogg file"), [0xff, x, ..] if x & 0xf6 == 0xf0 => Some("an AAC sound file"), _ => None }
}
const UNKNOWN: &str = "a file of a kind this app does not know";
const PREFIXED: &str = "an SVG whose elements carry a namespace prefix, which this app does not take";
struct First { xml: bool, doctype: String, name: String, at: usize }
/// The first element of a text, past a mark for the encoding, an XML declaration, a doctype and comments.
fn first_element(t: &str) -> Option<First> {
    let (mut at, mut xml, mut doctype) = (if t.starts_with('\u{feff}') { 3 } else { 0 }, false, String::new());
    let find = |from: usize, what: &str| t.get(from..).and_then(|r| r.find(what)).map(|i| from + i);
    loop {
        at = t.len() - t[at..].trim_start_matches(js::is_space).len();
        let rest = &t[at..];
        let close = if rest.starts_with("<?xml") { "?>" } else if rest.starts_with("<!--") { "-->" } else { "" };
        let near = js::head(rest, 200);
        let doc = if close.is_empty() && doctype.is_empty() && near.get(..9).is_some_and(|d| d.eq_ignore_ascii_case("<!doctype")) {
            let after = near[9..].trim_start_matches(js::is_space);
            let word = after.split(|c| js::is_space(c) || c == '>' || c == '[').next().unwrap_or("");
            (after.len() < near.len() - 9 && !word.is_empty()).then(|| word.to_lowercase())
        } else { None };
        if close.is_empty() && doc.is_none() {
            let near = js::head(rest, 100);
            let name = near.strip_prefix('<').filter(|n| n.starts_with(|c: char| c.is_ascii_alphabetic())).and_then(|n| n.find(|c| js::is_space(c) || c == '/' || c == '>').map(|i| &n[..i]));
            return Some(First { xml, doctype, name: name.unwrap_or("").into(), at });
        }
        let mark = if close.is_empty() { ">" } else { close };
        let mut end = find(at + 4, mark);
        if let Some(d) = doc {
            doctype = d;
            // Declarations of its own, between [ and ], with > in them.
            if let (Some(more), Some(e)) = (find(at, "["), end) { if more < e { end = find(more, "]").and_then(|x| find(x, ">")); } }
        } else if close == "?>" { xml = true; }
        at = end? + mark.len();
    }
}
/// `<ns0:svg xmlns:ns0="http://www.w3.org/2000/svg">`, as some tools write it: the prefix has to be bound in that same tag.
fn prefixed_svg(t: &str, f: &First) -> bool {
    let Some(prefix) = f.name.strip_suffix(":svg").filter(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))) else { return false };
    let bound = |x: &str| {
        let skip = |s: &str| -> Option<String> { let r = s.trim_start_matches(js::is_space); (s[..s.len() - r.len()].chars().count() <= 9).then(|| r.into()) };
        let Some(v) = skip(x).and_then(|s| skip(s.strip_prefix('=')?)) else { return false };
        ['"', '\''].iter().any(|q| v.strip_prefix(*q).and_then(|v| v.strip_prefix("http://www.w3.org/2000/svg")).is_some_and(|v| v.starts_with(*q)))
    };
    t[f.at..].split('>').next().unwrap_or("").split(&format!("xmlns:{prefix}")).skip(1).any(bound)
}
fn text(b: &[u8]) -> Seen {
    let t = String::from_utf8_lossy(b);
    let Some(f) = first_element(&t) else { return Seen::Saw(format!("text with no first element in its first {}", size(HEAD as u64))) };
    // A page may well have an <svg> as its first element: <!doctype html><svg>. The doctype decides.
    if f.name == "svg" && (f.doctype.is_empty() || f.doctype == "svg") { return Seen::Type("svg"); }
    if f.doctype == "html" || ["html", "head", "body", "title", "meta", "script", "style", "div", "p"].iter().any(|n| f.name.eq_ignore_ascii_case(n)) { return saw("an HTML page"); }
    if prefixed_svg(&t, &f) { return saw(PREFIXED); }
    if f.xml { return saw("an XML file"); }
    // Only the head was read, so a character that is cut off at its end is no fault.
    saw(match std::str::from_utf8(b) { Err(e) if e.error_len().is_some() => UNKNOWN, _ => "plain text" })
}
pub fn sniff(head: &[u8]) -> Seen {
    const OTHERS: &[(&[u8], &str)] = &[(b"%PDF-", "a PDF"), (b"PK\x03\x04", "a ZIP archive or an office document"), (b"OggS", "an Ogg file"), (b"fLaC", "a FLAC sound file"), (b"II*\0", "a TIFF image"), (b"MM\0*", "a TIFF image")];
    let b = part(head, 0, HEAD);
    if b.is_empty() { return saw("an empty file"); }
    if b.starts_with(b"\x89PNG\r\n\x1a\n") { return Seen::Type("png"); }
    if b.starts_with(b"\xff\xd8\xff") { return Seen::Type("jpeg"); }
    if b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a") { return Seen::Type("gif"); }
    if b.starts_with(b"RIFF") && b.len() >= 12 { return match &b[8..12] { b"WEBP" => Seen::Type("webp"), b"WAVE" => Seen::Type("wav"), b"AVI " => saw("an AVI video"), _ => saw("a RIFF file that is neither WebP nor WAV") }; }
    if part(b, 4, 8) == b"ftyp" && b.len() >= 12 { return boxed(b); }
    if b.starts_with(b"\x1a\x45\xdf\xa3") { return match doc_type(b) { Some(b"webm") => Seen::Type("webm"), Some(b"matroska") => saw("a Matroska video"), _ => saw("a relative of WebM that this app does not take") }; }
    if tagged(b) { return behind_tag(b).map_or(Seen::Type("mp3"), saw); }
    if frame(b) { return Seen::Type("mp3"); }
    if let Some(o) = OTHERS.iter().find(|o| b.starts_with(o.0)) { return saw(o.1); }
    // No control character but tabs and line ends. An SVG may be in an older encoding than UTF-8.
    if b.iter().all(|x| *x > 31 || (9..14).contains(x)) { text(b) } else { saw(UNKNOWN) }
}

// Reading one file
fn wanted(kind: Option<&str>) -> Res<Option<&'static str>> {
    let Some(k) = kind else { return Ok(None) };
    match takes(k) { Some(w) => Ok(Some(w)), None => fail!("Only {} productions take a file.", either(&MEDIA_KINDS.iter().map(|k| k.0).collect::<Vec<_>>())) }
}
/// The sentence says what the bytes are, whatever the name says.
fn misfit(name: &str, seen: &Seen, kind: Option<&str>) -> Refused {
    let want = kind.and_then(takes);
    let labels = either(&TYPES.iter().filter(|t| want.is_none_or(|w| t.kind == w)).map(|t| t.label).collect::<Vec<_>>());
    let who = kind.map_or("a".into(), |k| format!("{} {k}", an(k)));
    let is = match seen {
        Seen::Saw(s) if s == PREFIXED && want.is_none_or(|w| w == "image") => return refused("type", format!("{name} is {s}. Save it as plain SVG, then try again.")),
        Seen::Saw(s) => s.clone(),
        Seen::Type(t) => {
            let (kind, label) = type_of(t).map_or(("", ""), |t| (t.kind, t.label));
            // Whether there is a picture in an MP4 or a WebM is not known here, so neither is called a video.
            if kind == "video" { return refused("type", format!("{name} is {} {label} file, and this app takes {label} as video. {}{} production takes {labels}.", an(label), who[..1].to_uppercase(), &who[1..])); }
            format!("{} {label} {}", an(label), if kind == "audio" { "sound file" } else { kind })
        }
    };
    refused("type", format!("{name} is {is}, and {who} production takes {labels}."))
}
fn lost(e: &std::io::Error, file: &Path, name: &str) -> Refused {
    let code = e.raw_os_error();
    if fs::symlink_metadata(file).is_ok_and(|m| m.is_symlink()) { refused("link", format!("{name} is a link. Links are not followed: choose the file itself.")) }
    else if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) { refused("missing", format!("{name} cannot be found.")) }
    else if cfg!(unix) && matches!(code, Some(6 | 19)) { refused("not a file", format!("{name} is not an ordinary file.")) } // ENXIO, ENODEV: a socket or a device
    else { unreadable(name) }
}
fn unreadable(name: &str) -> Refused { refused("unreadable", format!("{name} could not be read. Check that the file can be opened, then try again.")) }
fn workspace(root: &Path) -> Res<PathBuf> { files::real(root).map_err(|_| Fail::new("The folder of this project cannot be opened.")) }
/// Whether the file at a place is the file that was opened.
fn same(a: &fs::Metadata, b: &fs::Metadata) -> bool {
    #[cfg(unix)]
    { use std::os::unix::fs::MetadataExt; a.ino() == b.ino() && a.dev() == b.dev() }
    #[cfg(not(unix))]
    { a.is_file() == b.is_file() && a.created().ok() == b.created().ok() }
}
/// A file's time in whole milliseconds, as the original keeps it.
pub(crate) fn mtime(m: &fs::Metadata) -> i64 { m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64) }

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Found { pub rel: String, pub sha256: String, pub bytes: u64, pub kind: Option<&'static str>, pub mtime: i64 }
/// `kind`: of the production the file is for. `stop` is asked between pieces.
#[derive(Clone, Copy)]
pub struct Look<'a> { pub kind: Option<&'a str>, pub limits: Limits, pub stop: &'a dyn Fn() -> bool }
impl Default for Look<'_> { fn default() -> Self { Self { kind: None, limits: LIMITS, stop: &|| false } } }
/// Takes the bytes that were read, once their type was accepted.
type Sink<'a> = &'a mut dyn FnMut(&[u8]) -> Result<(), Refused>;
/// Reads one file once, from its first byte to its last, and says what it is and its hash. It is opened
/// without following a link and without waiting, then judged by what was opened. `still` is asked at the
/// end whether the place itself is one that may be read.
fn read_through(abs: &Path, name: &str, how: &Look<'_>, mut sink: Option<Sink<'_>>, still: &dyn Fn() -> Result<(), Refused>) -> Result<Found, Refused> {
    let (lim, want, typed) = (how.limits, wanted(how.kind)?, sink.is_some());
    let changed = || refused("changed", format!("{name} changed while it was read. Wait until nothing writes to it, then try again."));
    let failed = |e: std::io::Error| lost(&e, abs, name);
    let mut file = plain::try_open(fs::OpenOptions::new().read(true), abs).map_err(failed)?;
    let m = file.metadata().map_err(failed)?;
    // Where the system has no way to refuse a link at opening (Windows), this is what refuses it.
    let there = || -> Result<bool, Refused> { let at = fs::symlink_metadata(abs).map_err(failed)?; if at.is_symlink() { return Err(refused("link", format!("{name} is a link. Links are not followed: choose the file itself."))); } Ok(same(&at, &m)) };
    if !there()? { return Err(changed()); }
    if m.is_dir() { return Err(refused("not a file", format!("{name} is a folder, not a file."))); }
    if !m.is_file() { return Err(refused("not a file", format!("{name} is not an ordinary file."))); }
    if m.len() == 0 { return Err(refused("empty", format!("{name} is empty."))); }
    if m.len() > lim.bytes { return Err(refused("too large", format!("{name} is {}, and {} is the most a media file may be.", size(m.len()), size(lim.bytes)))); }
    let (mut hash, mut buf, mut n, mut kind) = (js::Sha::default(), vec![0; CHUNK], 0u64, None);
    loop {
        if (how.stop)() { return Err(refused("stopped", format!("Reading {name} was stopped."))); }
        let got = match file.read(&mut buf) { Ok(0) => break, Ok(g) => g, Err(e) if e.kind() == ErrorKind::Interrupted => continue, Err(_) => return Err(unreadable(name)) };
        let piece = &buf[..got];
        if n == 0 {
            let seen = sniff(piece);
            let bad = match &seen { Seen::Type(t) => want.is_some_and(|w| type_of(t).is_none_or(|t| t.kind != w)), Seen::Saw(_) => want.is_some() || typed };
            if bad { return Err(misfit(name, &seen, how.kind)); }
            if let Seen::Type(t) = seen { kind = Some(t); }
        }
        n += got as u64;
        if n > m.len() { return Err(changed()); } // it grows: do not follow it for ever
        hash.add(piece);
        if let Some(s) = sink.as_mut() { s(piece)?; }
    }
    let end = file.metadata().map_err(failed)?;
    still()?;
    if n != m.len() || end.len() != m.len() || end.modified().ok() != m.modified().ok() || !there()? { return Err(changed()); }
    Ok(Found { rel: String::new(), sha256: hash.hex(), bytes: n, kind, mtime: mtime(&m) })
}
/// One file of the workspace. With a production's kind, a file that does not fit it is refused. Without one,
/// any file is hashed, and its type is nothing when it is none of `TYPES`.
pub fn inspect(root: &Path, rel: &str, how: &Look<'_>) -> Result<Found, Refused> {
    let (top, name) = (workspace(root)?, Some(shown(rel)).filter(|n| !n.is_empty()).unwrap_or_else(|| "That place".into()));
    // A refusal of the system's own begins with its code; any other is a sentence of the file tools.
    let place = || tools::inside(&top, rel).map_err(|e| match e.0.split(':').next() {
        Some("ENOTDIR" | "ENOENT") => refused("missing", format!("{name} cannot be found.")),
        Some(c) if c.len() > 2 && c.starts_with('E') && c.bytes().all(|b| b.is_ascii_uppercase()) => unreadable(&name),
        _ => e.into(),
    });
    let (abs, rel) = place()?;
    Ok(Found { rel, ..read_through(&abs, &name, how, None, &|| place().map(|_| ()))? })
}

// The files a production could take
fn unfinished(name: &str) -> bool { name.strip_prefix(".bring-in-").and_then(|n| n.strip_suffix(".part")).is_some_and(|n| n.len() == 36 && n.bytes().all(|b| b == b'-' || b.is_ascii_digit() || (b'a'..=b'f').contains(&b))) }
fn repository(name: &str) -> bool {
    let seen: String = name.chars().filter(|c| (' '..='~').contains(c)).collect::<String>().to_ascii_lowercase();
    let seen = seen.trim_end_matches([' ', '.']);
    seen == ".git" || seen.strip_prefix("git~").is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}
/// Opened as `read_through` opens a file, for its head alone.
fn peek(abs: &Path) -> Option<(u64, i64, Option<&'static str>)> {
    let f = plain::try_open(fs::OpenOptions::new().read(true), abs).ok()?;
    let m = f.metadata().ok().filter(fs::Metadata::is_file)?;
    let mut head = Vec::with_capacity(HEAD);
    f.take(HEAD as u64).read_to_end(&mut head).ok()?;
    Some((m.len(), mtime(&m), match sniff(&head) { Seen::Type(t) => Some(t), Seen::Saw(_) => None }))
}
/// The files of the workspace that fit a kind, newest first: `{ files, more, leftOut, tooLarge }`. The nearest
/// folders are looked at first. `more` says that this is not everything. Files that fit and still cannot be
/// registered are counted and not listed, so nobody is told that there are none: `leftOut` for those the file
/// tools refuse by name, and `tooLarge` for those over the limit.
pub fn list(root: &Path, kind: Option<&str>, lim: &Limits) -> Res<Value> {
    let (want, top) = (wanted(kind)?, workspace(root)?);
    let mut found: Vec<(String, u64, i64, &'static str)> = Vec::new();
    let mut folders = std::collections::VecDeque::from([(String::new(), 0, false)]);
    let (mut seen, mut more, mut left_out, mut too_large, mut first) = (0, false, 0, 0, true);
    while seen <= lim.walk {
        let Some((prefix, level, refused)) = folders.pop_front() else { break };
        let entries = match fs::read_dir(top.join(&prefix)) { Ok(e) => e, Err(_) if first => fail!("The folder of this project cannot be opened."), Err(_) => continue };
        first = false;
        for e in entries {
            let Ok(e) = e else { break }; // what was seen of the folder stays
            seen += 1;
            if seen > lim.walk { more = true; break; }
            let name = e.file_name().to_string_lossy().into_owned();
            if unfinished(&name) { continue; }
            let rel = format!("{prefix}{name}");
            // What the file tools would refuse could never be registered: a link, .git in every spelling and a
            // name that is not allowed. A backslash in a name reads as a folder, so it is left out too.
            let named = !refused && tools::inside(&top, &rel).is_ok_and(|(_, r)| r == rel);
            if !named && repository(&name) { continue; } // its files are Git's own, so they are not counted either
            let Ok(kind) = e.file_type() else { break };
            if kind.is_dir() { if level >= lim.depth { more = true; } else { folders.push_back((rel + "/", level + 1, !named)); } }
            else if kind.is_file() {
                let Some((bytes, at, Some(t))) = peek(&top.join(&rel)) else { continue };
                if want.is_some_and(|w| type_of(t).is_none_or(|t| t.kind != w)) { continue; }
                if !named { left_out += 1; } else if bytes > lim.bytes { too_large += 1; } else { found.push((rel, bytes, at, t)); }
            }
        }
    }
    found.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| js::cmp(&a.0, &b.0)));
    Ok(json!({ "files": found.iter().take(lim.list).map(|(rel, bytes, at, t)| json!({ "rel": rel, "bytes": bytes, "mtimeMs": at, "type": t })).collect::<Vec<_>>(), "more": more || found.len() > lim.list, "leftOut": left_out, "tooLarge": too_large }))
}

// Bringing a file in
/// The name a file gets in the workspace, without its extension, and the extension that fits what it is.
fn safe_name(source: &str, kind: &'static Type) -> (String, &'static str) {
    let base = source.trim_end_matches('/').rsplit(std::path::is_separator).next().unwrap_or("");
    let own = base.rfind('.').filter(|i| *i > 0 && base != "..").map_or("", |i| &base[i..]);
    let ext = kind.ext.iter().find(|x| own.to_lowercase() == format!(".{x}")).unwrap_or(&kind.ext[0]);
    // Only what looks like an extension is taken off: the end of "take 1.2" stays in the name.
    let letters = own.strip_prefix('.').unwrap_or("").trim_start_matches(|c: char| c.is_ascii_digit());
    let bare = if own.len() <= 6 && letters.starts_with(|c: char| c.is_ascii_alphabetic()) && letters.bytes().all(|b| b.is_ascii_alphanumeric()) { &base[..base.len() - own.len()] } else { base };
    // An accented letter becomes the plain one; every other character that is not allowed becomes a dash.
    let mut plain = String::new();
    for c in unicode::nfkd(bare).chars().filter(|c| !('\u{300}'..='\u{36f}').contains(c)) { let c = if c.is_ascii_alphanumeric() || matches!(c, '.' | '_') { c } else { '-' }; if c != '-' || !plain.ends_with('-') { plain.push(c); } }
    let plain = plain.trim_start_matches(['.', '-']);
    let plain = plain[..plain.len().min(NAME - ext.len() - 2)].trim_end_matches(['.', '-']);
    let stem = if plain.is_empty() { kind.kind } else { plain };
    let device = stem.split('.').next().unwrap_or("").to_ascii_lowercase();
    let taken = matches!(&*device, "con" | "prn" | "aux" | "nul") || device.len() == 4 && (device.starts_with("com") || device.starts_with("lpt")) && device.ends_with(|c: char| c.is_ascii_digit());
    (if taken { format!("_{stem}") } else { stem.into() }, ext)
}
/// Gives the finished copy its name. The name is claimed first with an empty file that is only made if nothing
/// is there, and the copy then takes the place of that file: one that turns up at the last moment is never replaced.
fn settle(part: &Path, dir: &Path, (stem, ext): (String, &str)) -> std::io::Result<Option<String>> {
    for n in 1..=TRIES {
        let tail = if n > 1 { format!("-{n}.{ext}") } else { format!(".{ext}") };
        let name = format!("{}{tail}", &stem[..stem.len().min(NAME - tail.len())]);
        let to = dir.join(&name);
        match fs::OpenOptions::new().write(true).create_new(true).open(&to) { Ok(_) => {} Err(e) if e.kind() == ErrorKind::AlreadyExists => continue, Err(e) => return Err(e) }
        if let Err(e) = fs::rename(part, &to) { fs::remove_file(&to).ok(); return Err(e); }
        return Ok(Some(name));
    }
    Ok(None)
}
/// The copies this process is writing: the part file of each, and what stops it.
static RUNNING: LazyLock<Mutex<HashMap<PathBuf, Arc<AtomicBool>>>> = LazyLock::new(Mutex::default);
fn running() -> std::sync::MutexGuard<'static, HashMap<PathBuf, Arc<AtomicBool>>> { RUNNING.lock().unwrap_or_else(std::sync::PoisonError::into_inner) }
/// Removes what a crash or a power cut left of a copy: a part file that is not one of ours. Never through a link.
fn sweep(dir: &Path) {
    if !fs::symlink_metadata(dir).is_ok_and(|m| m.is_dir()) || files::real(dir).ok().as_deref() != Some(dir) { return; }
    let live = running();
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        if unfinished(&e.file_name().to_string_lossy()) && e.file_type().is_ok_and(|t| t.is_file()) && !live.contains_key(&e.path()) { fs::remove_file(e.path()).ok(); }
    }
}
/// For the moment the app quits: the copies stop, and their part files go at once.
pub fn stop_bring_ins() { for (part, stop) in running().iter() { stop.store(true, Ordering::SeqCst); fs::remove_file(part).ok(); } }
/// How many bytes the copies this process is writing hold so far.
pub fn brought_so_far() -> u64 { running().keys().filter_map(|p| fs::metadata(p).ok()).map(|m| m.len()).sum() }

/// What was brought in, where, and whether the workspace had it already.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Brought { pub rel: String, pub sha256: String, pub bytes: u64, pub kind: &'static str, pub already: bool }
/// Copies one file the owner picked, from anywhere on this computer, into <workspace>/media. The file is read
/// once: the bytes that are checked, hashed and written are the same ones. `known(sha256)` may name the place
/// in the workspace where the caller has these contents already; the copy is dropped then.
pub fn bring_in(source: &str, root: &Path, kind: Option<&str>, limits: Limits, known: Option<&dyn Fn(&str) -> Res<Option<String>>>) -> Result<Brought, Refused> {
    if source.contains('\0') || !Path::new(source).is_absolute() { return Err(Fail::new("Choose one file on this computer.").into()); }
    let dir = workspace(root)?.join(FOLDER);
    let part = dir.join(format!(".bring-in-{}.part", ids::uuid()));
    let name = Some(shown(source.trim_end_matches('/').rsplit(std::path::is_separator).next().unwrap_or(""))).filter(|n| !n.is_empty()).unwrap_or_else(|| "That place".into());
    let unwritten = |_: std::io::Error| refused("", format!("{name} could not be copied into {FOLDER}/ of this project. Check that the folder can be written to and that the disk has room, then try again."));
    let elsewhere = || refused("", format!("{FOLDER}/ in this project is not a real folder. Nothing is written through a link or over a file: move it away and try again."));
    let stop = Arc::new(AtomicBool::new(false));
    let going = || if stop.load(Ordering::SeqCst) { Err(refused("stopped", format!("Bringing in {name} was stopped."))) } else { Ok(()) };
    sweep(&dir);
    running().insert(part.clone(), stop.clone());
    let copy = || {
        let mut out: Option<fs::File> = None;
        let mut write = |piece: &[u8]| -> Result<(), Refused> {
            if out.is_none() {
                going()?;
                match fs::create_dir(&dir) { Err(e) if e.kind() != ErrorKind::AlreadyExists => return Err(unwritten(e)), _ => {} }
                if !fs::symlink_metadata(&dir).map_err(unwritten)?.is_dir() { return Err(elsewhere()); }
                out = Some(fs::OpenOptions::new().write(true).create_new(true).open(&part).map_err(unwritten)?);
                if files::real(&part).map_err(unwritten)? != part { return Err(elsewhere()); } // the folder was swapped for a link just now
            }
            out.as_mut().map_or(Ok(()), |f| f.write_all(piece).map_err(unwritten))
        };
        let got = read_through(Path::new(source), &name, &Look { kind, limits, stop: &|| stop.load(Ordering::SeqCst) }, Some(&mut write), &|| Ok(()))?;
        drop(out);
        let Some(t) = got.kind.and_then(type_of) else { return Err(unreadable(&name)) };
        let is = |rel: String, already| Brought { rel, sha256: got.sha256.clone(), bytes: got.bytes, kind: t.id, already };
        if let Some(at) = known.map(|k| k(&got.sha256)).transpose()?.flatten() { return Ok(is(at, true)); }
        going()?;
        match settle(&part, &dir, safe_name(source, t)).map_err(unwritten)? {
            Some(name) => Ok(is(format!("{FOLDER}/{name}"), false)),
            None => Err(refused("", format!("{FOLDER}/ already holds {TRIES} files with this name. Give the file another name and try again."))),
        }
    };
    let made = copy();
    fs::remove_file(&part).ok(); // gone already when the copy got its name
    running().remove(&part);
    made
}

// Subtitles
/// Digits at the start of a text, `least` to `most` of them, and what follows.
fn digits(s: &str, least: usize, most: usize) -> Option<(u64, &str)> {
    let n = s.bytes().take(most).take_while(u8::is_ascii_digit).count();
    (n >= least).then(|| (s[..n].parse().unwrap_or(0), &s[n..]))
}
fn sixty(s: &str) -> Option<(u64, &str)> { digits(s, 2, 2).filter(|n| n.0 < 60) }
/// One time of a cue in milliseconds. WebVTT may leave out the hours.
fn clock(s: &str, vtt: bool) -> Option<(u64, &str)> {
    let rest = |h: u64, s| -> Option<(u64, &str)> {
        let (m, s) = sixty(s)?;
        let (sec, s) = sixty(s.strip_prefix(':')?)?;
        let (ms, s) = digits(s.strip_prefix(if vtt { '.' } else { ',' })?, 3, 3)?;
        Some((((h * 60 + m) * 60 + sec) * 1000 + ms, s))
    };
    let hours = digits(s, 2, if vtt { 4 } else { 2 }).and_then(|(h, s)| rest(h, s.strip_prefix(':')?));
    hours.or_else(|| if vtt { rest(0, s) } else { None })
}
const BLANK: [char; 2] = [' ', '\t'];
fn times(line: &str, vtt: bool) -> Option<(u64, u64)> {
    let gap = |s: &'_ str| -> Option<usize> { let r = s.trim_start_matches(BLANK); (r.len() < s.len()).then(|| s.len() - r.len()) };
    let (start, s) = clock(line, vtt)?;
    let s = s[gap(s)?..].strip_prefix("-->")?;
    let (end, s) = clock(&s[gap(s)?..], vtt)?;
    let fine = if vtt { s.is_empty() || s.starts_with(BLANK) && !s.contains(['\u{2028}', '\u{2029}']) } else { s.trim_start_matches(BLANK).is_empty() };
    fine.then_some((start, end))
}
/// A line of an SRT text that is meant as times, well written or not. An arrow anywhere else is text.
fn timed(line: &str) -> bool {
    let begins = |s: &str, more: usize| -> Option<usize> { let t = s.trim_start_matches(BLANK); let (_, r) = digits(t, 1, 4)?; let r = r.strip_prefix(':')?; digits(r, 1, more).map(|(_, r)| s.len() - r.len()) };
    let Some(at) = begins(line, 2) else { return false };
    let rest = &line[at..];
    rest.find('>').and_then(|p| Some((rest[..p].strip_suffix("--")?, &rest[p + 1..]))).is_some_and(|(mid, after)| js::len(mid) <= 40 && begins(after, 1).is_some())
}
/// The format of subtitles, `srt` or `vtt`, and how many cues they have. Refuses with the line that is at fault.
pub fn parse_subtitles(input: &str, lim: &Limits) -> Res<(&'static str, usize)> {
    let long = js::len(input);
    if long > lim.subtitles { fail!("The subtitles are {long} characters long, and {} is the most they may be.", lim.subtitles); }
    let whole = input.strip_prefix('\u{feff}').unwrap_or(input).replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<&str> = whole.split('\n').collect();
    let word = |l: &str, w: &str| l.strip_prefix(w).is_some_and(|r| r.is_empty() || r.starts_with(BLANK));
    let vtt = word(lines[0], "WEBVTT");
    let fault = |i: usize, words: &str| Fail(format!("Line {}: {words}", i.min(lines.len() - 1) + 1));
    // WebVTT ends a block only at a line with nothing in it. SRT readers take a line of spaces as well.
    let over = |i: usize| lines.get(i).is_none_or(|l| if vtt { l.is_empty() } else { js::trim(l).is_empty() });
    // The lines up to the next empty one. Times among them are a cue that would go uncounted here and that a
    // player may well show, so they are refused. WebVTT allows no arrow here at all.
    let rest = |at: &mut usize, what: &str| -> Res<usize> {
        let from = *at;
        while !over(*at) {
            if timed(lines[*at]) { return Err(fault(*at, &format!("there are times inside {what}. Leave an empty line, without even a space in it, before the next cue."))); }
            if vtt && lines[*at].contains("-->") { return Err(fault(*at, &format!("WebVTT does not allow --> in {what}. Write it in another way, such as ->."))); }
            *at += 1;
        }
        Ok(*at - from)
    };
    let (mut at, mut cues, mut before) = (0, 0, 0);
    if vtt { rest(&mut at, "the lines under WEBVTT")?; }
    loop {
        while at < lines.len() && over(at) { at += 1; }
        if at >= lines.len() { break; }
        if let Some(b) = ["NOTE", "STYLE", "REGION"].iter().find(|b| vtt && word(lines[at], b)) { rest(&mut at, &format!("a {b} block"))?; continue; }
        if vtt { if !lines[at].contains("-->") { at += 1; } } // a cue may have a name in front of its times
        else if digits(lines[at], 1, 9).is_some_and(|(_, r)| r.trim_start_matches(BLANK).is_empty()) { at += 1; }
        else { return Err(fault(at, "a cue begins with its number, such as 1. Subtitles in the WebVTT format have the word WEBVTT on the first line instead.")); }
        let Some((start, end)) = (if over(at) { None } else { times(lines[at], vtt) }) else { return Err(fault(at, &format!("the times of a cue belong here, written as {}.", if vtt { "00:01.000 --> 00:04.000" } else { "00:00:01,000 --> 00:00:04,000" }))) };
        if end <= start { return Err(fault(at, "this cue does not end after it starts.")); }
        if start < before { return Err(fault(at, "this cue starts before the one above it. Put the cues in the order they are shown.")); }
        cues += 1;
        if cues > lim.cues { return Err(fault(at, &format!("this is cue {cues}, and {} is the most there may be.", lim.cues))); }
        before = start;
        at += 1;
        if rest(&mut at, "the text of a cue")? == 0 && !vtt { return Err(fault(at - 1, "this cue has no text under its times.")); }
    }
    if cues == 0 { return Err(fault(0, "there is no cue in these subtitles.")); }
    Ok((if vtt { "vtt" } else { "srt" }, cues))
}
