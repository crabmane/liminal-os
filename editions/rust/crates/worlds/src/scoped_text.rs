//! scoped_text.gd: one chosen file, or the names in one chosen folder, and why not. Only a file or a
//! folder somebody chose is looked at, at the moment they ask: no link is followed, no hidden name is
//! looked at, every listing and every search has fixed limits, and nothing is kept or written. A search
//! gives back names, counts and line numbers, and a line only when it was asked for, made safe to show.
//! A name that is not Unicode is counted as left out here; the engine lists it misspelled.
use crate::gd;
use liminal_base::{fail, json, Fail, Res, Value};
use std::{fs, io::Read, path::Path};

const SOURCE: &[&str] = &["gd", "js", "ts", "py", "md", "txt"];
const DOCUMENT: &[&str] = &["md", "txt", "json", "csv"];
const FOLDER_SCAN: usize = 2000;
const FOLDER_LIST: usize = 64;
const SUBFOLDER_LIST: usize = 24;
const DEPTH: usize = 8;
const REVIEW: usize = 8192;
const REVIEW_TOO_LARGE: &str = "This file is larger than the 8 KiB review limit.";
const SEARCH_FILE: usize = 65536;
const SEARCH_TOTAL: usize = 4 << 20;
const SEARCH_TOO_LARGE: &str = "This file is larger than the 64 KiB search limit.";
const WORD_MIN: usize = 2;
const WORD_MAX: usize = 40;
const LINES_KEPT: usize = 8;
const LINES_SHOWN: usize = 64;
const LINE_SHOWN: usize = 120;
const LINE_LEAD: usize = 30;
const PART: usize = 32768;
const PARTS: usize = 64;
const NO_FOLDER: &str = "This folder could not be opened.";
const NO_FILE: &str = "This file could not be opened.";

pub(crate) fn absolute(path: &str) -> bool { !path.contains("://") && (path.starts_with(['/', '\\']) || path.contains(":/") || path.contains(":\\")) }
pub(crate) fn file_name(path: &str) -> &str { path.rsplit(['/', '\\']).next().unwrap_or(path) }
pub(crate) fn extension(path: &str) -> String { file_name(path).rsplit_once('.').map_or(String::new(), |(_, e)| e.chars().map(gd::lower).collect()) }
fn join(folder: &str, name: &str) -> String { if folder.ends_with('/') { format!("{folder}{name}") } else { format!("{folder}/{name}") } }
pub(crate) fn is_link(path: &str) -> bool { fs::symlink_metadata(path).is_ok_and(|m| m.is_symlink()) }
#[cfg(windows)]
fn hidden(row: &fs::DirEntry) -> bool { use std::os::windows::fs::MetadataExt; row.metadata().is_ok_and(|m| m.file_attributes() & 2 != 0) }
#[cfg(not(windows))]
fn hidden(_: &fs::DirEntry) -> bool { false }

/// What was read of a chosen file.
#[derive(Clone, Debug)]
pub struct Chosen { pub name: String, pub text: String, pub sha256: String }
impl Chosen { pub fn value(&self) -> Value { json!({"name": self.name, "text": self.text, "sha256": self.sha256}) } }

/// At most `limit` bytes and one more of an ordinary file, or why not.
pub(crate) fn bytes(path: &str, limit: usize, too_large: &str) -> Res<Vec<u8>> {
    if !fs::metadata(path).is_ok_and(|m| m.is_file()) { fail!("{NO_FILE}"); }
    let file = fs::File::open(path).map_err(|_| Fail::new(NO_FILE))?;
    if file.metadata().map_err(|_| Fail::new(NO_FILE))?.len() > limit as u64 { fail!("{too_large}"); }
    let mut out = vec![];
    file.take(limit as u64 + 1).read_to_end(&mut out).map_err(|_| Fail::new(NO_FILE))?;
    Ok(out)
}
fn read(path: &str, extensions: &[&str], limit: usize, too_large: &str, spent: &mut usize) -> Res<Chosen> {
    if !absolute(path) || !extensions.contains(&extension(path).as_str()) || file_name(path).starts_with('.') { fail!("Choose one non-hidden file with a supported text extension."); }
    if is_link(path) { fail!("This is a link to another file. Choose the file itself."); }
    let bytes = bytes(path, limit, too_large)?;
    *spent += bytes.len();
    if bytes.len() > limit || bytes.contains(&0) { fail!("Choose a small UTF-8 text file."); }
    let text = gd::utf8(&bytes).filter(|t| !gd::strip(t).is_empty()).ok_or(Fail::new("Choose a nonempty UTF-8 text file."))?;
    Ok(Chosen { name: file_name(path).into(), text: text.into(), sha256: gd::sha256(text) })
}
pub fn read_selected(path: &str) -> Res<Chosen> { read(path, DOCUMENT, REVIEW, REVIEW_TOO_LARGE, &mut 0) }
pub fn read_selected_source(path: &str) -> Res<Chosen> { read(path, SOURCE, REVIEW, REVIEW_TOO_LARGE, &mut 0) }
/// One chosen document for the ABYSSAL Archive: as large as an Archive note may be, and no larger.
pub fn read_selected_document(path: &str) -> Res<Chosen> { read(path, DOCUMENT, PART, "This file is larger than the 32 KiB Archive limit.", &mut 0) }
/// One chosen community bundle: a .json file no larger than a pasted bundle may be.
pub fn read_selected_bundle(path: &str) -> Res<Chosen> { read(path, &["json"], 6144, "This file is larger than the 6 KiB bundle limit.", &mut 0) }

/// One chosen document cut into parts of at most 32 KiB, at line ends. Only a line too long for one part
/// is cut inside, after its last space when that leaves the part at least half full. The parts put back
/// together are the text that was read.
pub fn read_selected_document_parts(path: &str) -> Res<Value> {
    let whole = read(path, DOCUMENT, PART * PARTS, "This file is larger than the 2 MiB limit for a file read in parts.", &mut 0)?;
    let text = whole.text.as_str();
    let (mut parts, mut at, mut line, mut inside, mut cuts, mut last) = (vec![], 0, 1, false, 0, 0);
    while at < text.len() {
        let mut end = (at + PART).min(text.len());
        if end < text.len() {
            while !text.is_char_boundary(end) { end -= 1; }
            let piece = &text[at..end];
            // Both are one byte long, so a letter cut off above changes neither place.
            let space = piece.rfind(' ').map_or(0, |i| i + 1);
            end = at + match piece.rfind('\n') { Some(i) => i + 1, None if space * 2 >= PART => space, None => piece.len() };
        }
        let piece = &text[at..end];
        let (ended, ends) = (piece.ends_with('\n'), piece.matches('\n').count());
        last = line + ends - usize::from(ended);
        parts.push(json!({"text": piece, "first_line": line, "last_line": last, "bytes": piece.len(), "inside": inside}));
        cuts += usize::from(inside);
        line += ends;
        inside = !ended;
        at = end;
    }
    Ok(json!({"name": whole.name, "sha256": whole.sha256, "bytes": text.len(), "lines": last, "parts": parts, "cuts": cuts}))
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Listing { pub files: Vec<String>, pub more: usize, pub folders: Vec<String>, pub more_folders: usize, pub too_deep: usize, pub links: usize, pub other: usize }
impl Listing {
    pub fn value(&self) -> Value { json!({"files": self.files, "more": self.more, "folders": self.folders, "more_folders": self.more_folders, "too_deep": self.too_deep, "left_out": {"links": self.links, "other": self.other}}) }
}
/// The folder that `inside` names below a chosen one, or nothing when a step of the way may not be
/// taken: a step is one plain name, not hidden, without a backslash, and at this moment not a link.
fn below(path: &str, inside: &str) -> Option<String> {
    if !absolute(path) { return None; }
    if inside.is_empty() { return Some(path.into()); }
    if inside.split('/').count() > DEPTH || !Path::new(path).is_dir() { return None; }
    let mut at = path.to_owned();
    for step in inside.split('/') {
        if step.is_empty() || step.starts_with('.') || step.contains('\\') { return None; }
        at = join(&at, step);
        if is_link(&at) { return None; }
    }
    Some(at)
}
/// The names of the source files and of the subfolders directly inside one folder, and nothing else.
pub fn list_selected_folder(path: &str, inside: &str) -> Res<Listing> { list(path, inside, false) }
fn list(path: &str, inside: &str, wide: bool) -> Res<Listing> {
    if !absolute(path) || file_name(path).starts_with('.') { fail!("Choose one non-hidden folder."); }
    let closed = || Fail::new(NO_FOLDER);
    let folder = below(path, inside).ok_or_else(closed)?;
    let deepest = !inside.is_empty() && inside.split('/').count() >= DEPTH;
    let mut l = Listing::default();
    let mut seen = 0;
    for row in fs::read_dir(&folder).map_err(|_| closed())? {
        let Ok(row) = row else { break };
        let name = row.file_name();
        if name.as_encoded_bytes().starts_with(b".") || hidden(&row) { continue; }
        seen += 1;
        if seen > FOLDER_SCAN { fail!("This folder holds more than 2,000 names. Choose a smaller folder."); }
        let kind = row.file_type();
        let Some(name) = name.to_str().filter(|n| !n.contains('\\')) else { l.other += 1; continue };
        match kind {
            Ok(k) if k.is_symlink() => l.links += 1,
            Ok(k) if k.is_dir() => l.folders.push(name.into()),
            Ok(k) if k.is_file() && SOURCE.contains(&extension(name).as_str()) => l.files.push(name.into()),
            _ => l.other += 1,
        }
    }
    l.files.sort();
    l.folders.sort();
    let given = if wide { FOLDER_SCAN } else { FOLDER_LIST };
    let offered = if deepest { 0 } else if wide { FOLDER_SCAN } else { SUBFOLDER_LIST };
    l.more = l.files.len().saturating_sub(given);
    if deepest { l.too_deep = l.folders.len(); } else { l.more_folders = l.folders.len().saturating_sub(offered); }
    l.files.truncate(given);
    l.folders.truncate(offered);
    Ok(l)
}
/// One folder of a walk: its file names, or why it could not be listed.
pub struct Row { pub inside: String, pub files: Res<Vec<String>> }
pub struct Tree { pub rows: Vec<Row>, pub files: usize, pub more: usize, pub links: usize, pub other: usize, pub past_offer: usize, pub too_deep: usize, pub stopped: &'static str, pub not_entered: usize }
impl Tree {
    fn told(&self, rows: Vec<Value>) -> Value {
        json!({"rows": rows, "files": self.files, "more": self.more, "left_out": {"links": self.links, "other": self.other}, "past_offer": self.past_offer, "too_deep": self.too_deep, "stopped": self.stopped, "not_entered": self.not_entered})
    }
    pub fn value(&self) -> Value { self.told(self.rows.iter().map(|r| match &r.files { Ok(f) => json!({"inside": r.inside, "files": f}), Err(e) => json!({"inside": r.inside, "error": e.0}) }).collect()) }
}
/// A chosen folder and the folders below it, nearest first. Whatever was not entered or named is counted.
pub fn list_selected_tree(path: &str) -> Res<Tree> { walk(path, false) }
fn walk(path: &str, wide: bool) -> Res<Tree> {
    let (folder_limit, file_limit) = if wide { (512, 2048) } else { (64, 256) };
    let mut top = Some(list(path, "", wide)?);
    let mut t = Tree { rows: vec![], files: 0, more: 0, links: 0, other: 0, past_offer: 0, too_deep: 0, stopped: "", not_entered: 0 };
    let mut waiting = vec![String::new()];
    let mut at = 0;
    while at < waiting.len() {
        if t.rows.len() >= folder_limit { t.stopped = "folders"; } else if t.files >= file_limit { t.stopped = "files"; }
        if !t.stopped.is_empty() { break; }
        let inside = waiting[at].clone();
        at += 1;
        let mut l = match top.take().map_or_else(|| list(path, &inside, wide), Ok) { Ok(l) => l, Err(e) => { t.rows.push(Row { inside, files: Err(e) }); continue; } };
        let room = file_limit - t.files;
        t.more += l.more + l.files.len().saturating_sub(room);
        l.files.truncate(room);
        t.files += l.files.len();
        t.past_offer += l.more_folders;
        t.too_deep += l.too_deep;
        t.links += l.links;
        t.other += l.other;
        waiting.extend(l.folders.iter().map(|n| if inside.is_empty() { n.clone() } else { format!("{inside}/{n}") }));
        t.rows.push(Row { inside, files: Ok(l.files) });
    }
    t.not_entered = waiting.len() - at;
    Ok(t)
}
/// A file taken from such a list, read only while every step to it is still a folder of its own and the
/// file still a file of its own. Its name comes back as its path below the chosen folder.
pub fn read_listed_source(path: &str, inside: &str, name: &str) -> Res<Chosen> { listed(path, inside, name, REVIEW, REVIEW_TOO_LARGE, &mut 0) }
fn listed(path: &str, inside: &str, name: &str, limit: usize, too_large: &str, spent: &mut usize) -> Res<Chosen> {
    let folder = below(path, inside).filter(|_| !name.is_empty() && !name.starts_with('.') && !name.contains(['/', '\\'])).ok_or(Fail::new(NO_FILE))?;
    let full = join(&folder, name);
    if is_link(&full) || !Path::new(&full).is_file() { fail!("{NO_FILE}"); }
    let mut file = read(&full, SOURCE, limit, too_large, spent)?;
    if !inside.is_empty() { file.name = format!("{inside}/{name}"); }
    Ok(file)
}

/// What to look for: a second thing beside the first counts a line that holds either. `place` is
/// "" for anywhere in a line, or "start" or "end" of it.
#[derive(Clone, Copy, Debug, Default)]
pub struct Sought<'a> { pub word: &'a str, pub other: &'a str, pub as_word: bool, pub as_pattern: bool, pub place: &'a str }
/// The same, made ready: both in lower case.
struct Needle { word: Vec<char>, other: Vec<char>, as_word: bool, as_pattern: bool, place: String }
fn low(s: &str) -> Vec<char> { s.chars().map(gd::lower).collect() }
impl Needle {
    fn of(s: &Sought, word: &str, other: &str) -> Self { Self { word: low(word), other: low(other), as_word: s.as_word, as_pattern: s.as_pattern, place: s.place.into() } }
    fn at(&self, lowered: &[char]) -> Option<usize> { either_at(lowered, &self.word, &self.other, self.as_word, self.as_pattern, &self.place) }
    fn holds(&self, line: &str) -> bool { self.at(&low(if self.as_pattern || !self.place.is_empty() { gd::strip(line) } else { line })).is_some() }
    fn shown(&self, line: &str, number: usize, entire: bool) -> Value {
        let whole: Vec<char> = gd::strip(line).chars().collect();
        let (first, length) = if entire { (0, whole.len()) } else {
            let lowered: Vec<char> = whole.iter().map(|c| gd::lower(*c)).collect();
            let first = self.at(&lowered).unwrap_or(0).saturating_sub(LINE_LEAD).min(whole.len().saturating_sub(LINE_SHOWN));
            (first, LINE_SHOWN.min(whole.len() - first))
        };
        let mut out = plain(&whole, first, length);
        out["number"] = json!(number);
        out
    }
}
/// The two typed things as a search looks for them, or why they may not be looked for.
pub fn typed_words(word: &str, other: &str, as_pattern: bool) -> Res<(String, String)> {
    let (mut sought, mut second) = (gd::strip(word), gd::strip(other));
    if sought.is_empty() { sought = second; second = ""; }
    if sought.contains(['\n', '\r']) { fail!("Type the word on one line. Nothing was opened."); }
    if !(WORD_MIN..=WORD_MAX).contains(&gd::len(sought)) { fail!("Type {WORD_MIN} to {WORD_MAX} characters to look for. Nothing was opened."); }
    for fault in [if as_pattern { pattern_fault(sought) } else { String::new() }, other_fault(sought, second, as_pattern)] { if !fault.is_empty() { fail!("{fault}"); } }
    Ok((sought.into(), second.into()))
}
/// One typed word, looked for in every source file of a chosen folder and the folders below it.
pub fn search_selected_tree(path: &str, s: Sought, show: bool) -> Res<Value> {
    let (word, other) = typed_words(s.word, s.other, s.as_pattern)?;
    let walked = walk(path, true)?;
    let needle = Needle::of(&s, &word, &other);
    let (mut rows, mut read, mut matched, mut lines, mut unread, mut shown, mut spent) = (vec![], 0, 0, 0, 0, 0, 0);
    for row in &walked.rows {
        let files = match &row.files { Ok(f) => f, Err(e) => { rows.push(json!({"inside": row.inside, "error": e.0})); continue; } };
        let (mut hits, mut skipped) = (vec![], vec![]);
        for (order, name) in files.iter().enumerate() {
            let before = spent;
            let room = SEARCH_TOTAL - before;
            let too_large = if room >= SEARCH_FILE { SEARCH_TOO_LARGE } else { "This file is larger than what is left of the 4 MiB one search reads." };
            let file = match listed(path, &row.inside, name, room.min(SEARCH_FILE), too_large, &mut spent) {
                Ok(f) => f,
                Err(e) => { skipped.push(json!({"name": name, "error": e.0})); unread += 1; continue; }
            };
            read += 1;
            let (mut at, mut texts, mut count) = (vec![], vec![], 0);
            for (i, line) in file.text.split('\n').enumerate() {
                if !needle.holds(line) { continue; }
                count += 1;
                if at.len() >= LINES_KEPT { continue; }
                at.push(i + 1);
                if show && shown < LINES_SHOWN { texts.push(needle.shown(line, i + 1, false)); shown += 1; }
            }
            if count == 0 { continue; }
            matched += 1;
            lines += count;
            let mut hit = json!({"name": name, "lines": count, "at": at, "large": spent - before > REVIEW, "unlisted": order >= FOLDER_LIST});
            if show { hit["shown"] = json!(texts); }
            hits.push(hit);
        }
        rows.push(json!({"inside": row.inside, "hits": hits, "unread": skipped}));
    }
    let mut out = walked.told(rows);
    for (k, v) in [("word", json!(word)), ("other", json!(other)), ("as_word", json!(s.as_word && !s.as_pattern)), ("as_pattern", json!(s.as_pattern)), ("place", json!(s.place)), ("read", json!(read)), ("matched", json!(matched)), ("lines", json!(lines)), ("unread", json!(unread))] { out[k] = v; }
    if show { out["shown"] = json!(shown); }
    Ok(out)
}
/// One file that a search found a line in, opened again on its own: every line of it that counts, whole.
pub fn search_listed_file(path: &str, inside: &str, name: &str, s: Sought) -> Res<Value> {
    let (word, other) = typed_words(s.word, s.other, s.as_pattern)?;
    let file = listed(path, inside, name, SEARCH_FILE, SEARCH_TOO_LARGE, &mut 0)?;
    let needle = Needle::of(&s, &word, &other);
    let shown: Vec<Value> = file.text.split('\n').enumerate().filter(|(_, l)| needle.holds(l)).map(|(i, l)| needle.shown(l, i + 1, true)).collect();
    Ok(json!({"name": file.name, "word": word, "other": other, "shown": shown, "of": file.text.split('\n').count(), "large": file.text.len() > REVIEW}))
}
/// One found line as one row of a screen, cut around the first place it holds what was looked for.
pub fn found_line(line: &str, s: Sought) -> Value {
    let mut v = Needle::of(&s, s.word, s.other).shown(line, 0, false);
    v.as_object_mut().map(|m| m.shift_remove("number"));
    v
}
/// The characters of a line, with a tab as one space and each one that could start a new row or reorder
/// one as a middle dot.
fn plain(whole: &[char], first: usize, length: usize) -> Value {
    let mut swapped = 0;
    let text: String = whole[first..first + length].iter().map(|c| match *c {
        '\t' => ' ',
        c if c < ' ' || matches!(c, '\u{7f}'..='\u{9f}' | '\u{61c}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}') => { swapped += 1; '·' }
        c => c,
    }).collect();
    json!({"text": text, "first": first + 1, "last": first + length, "of": whole.len(), "swapped": swapped})
}

/// `find`: an empty text is found nowhere.
fn find(text: &[char], wanted: &[char], from: usize) -> Option<usize> {
    if wanted.is_empty() || from > text.len() { return None; }
    text[from..].windows(wanted.len()).position(|w| w == wanted).map(|i| i + from)
}
fn sought_at(lowered: &[char], needle: &[char], as_word: bool, as_pattern: bool, place: &str) -> Option<usize> {
    if as_pattern { return pattern_at(lowered, needle, place); }
    let from = if place == "end" { lowered.len().saturating_sub(needle.len()) } else { 0 };
    let at = if as_word { whole_word(lowered, needle, from) } else { find(lowered, needle, from) };
    at.filter(|at| *at == 0 || place != "start")
}
/// The earlier of the first places of two things in a line that is already in lower case.
pub fn either_at(lowered: &[char], needle: &[char], also: &[char], as_word: bool, as_pattern: bool, place: &str) -> Option<usize> {
    let at = |n: &[char]| sought_at(lowered, n, as_word, as_pattern, place);
    let first = at(needle);
    if also.is_empty() { return first; }
    match (first, at(also)) { (Some(a), Some(b)) => Some(a.min(b)), (a, b) => a.or(b) }
}
/// Why a second thing may not be looked for beside the first, or nothing when it may.
pub fn other_fault(sought: &str, second: &str, as_pattern: bool) -> String {
    if second.is_empty() { return String::new(); }
    if second.contains(['\n', '\r']) { return "Type the second word on one line, or leave its box empty. Nothing was opened.".into(); }
    if !(WORD_MIN..=WORD_MAX).contains(&gd::len(second)) { return format!("Type {WORD_MIN} to {WORD_MAX} characters in the second box, or leave it empty. Nothing was opened."); }
    if as_pattern && !pattern_fault(second).is_empty() {
        if second.contains('\\') { return format!("The second box has to hold a pattern too, or nothing. {}", pattern_fault(second)); }
        return format!("The second box has to hold a pattern too, with a ? or a * and at least {WORD_MIN} other characters, or nothing. Nothing was opened.");
    }
    if low(second) == low(sought) { return "The second box holds the same as the first. Type something else in it, or leave it empty. Nothing was opened.".into(); }
    String::new()
}
/// The first place where the needle is not part of a longer word.
pub fn whole_word_at(lowered: &str, needle: &str) -> Option<usize> { whole_word(&lowered.chars().collect::<Vec<_>>(), &needle.chars().collect::<Vec<_>>(), 0) }
fn whole_word(lowered: &[char], needle: &[char], from: usize) -> Option<usize> {
    let (opens, closes) = (word_character(*needle.first()?), word_character(*needle.last()?));
    let mut from = from;
    while let Some(at) = find(lowered, needle, from) {
        let before = opens && at > 0 && word_character(lowered[at - 1]);
        let after = closes && lowered.get(at + needle.len()).is_some_and(|c| word_character(*c));
        if !before && !after { return Some(at); }
        from = at + 1;
    }
    None
}
/// A letter or a digit of any script, the underscore, or a mark that joins to one: what the engine takes
/// inside a Unicode identifier.
pub fn word_character(c: char) -> bool { unicode_ident::is_xid_continue(c) }

/// One place of a pattern: a character that stands for itself, any one character, or any run of them.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Mark { Is(char), One, Run }
/// A pattern by its places. The second answer says whether a backslash stands before anything but a ?, a
/// * or another backslash.
fn marks(pattern: &[char]) -> (Vec<Mark>, bool) {
    let (mut out, mut stray, mut i) = (vec![], false, 0);
    while i < pattern.len() {
        out.push(match (pattern[i], pattern.get(i + 1)) {
            ('\\', Some(c @ ('\\' | '?' | '*'))) => { i += 1; Mark::Is(*c) }
            ('\\', _) => { stray = true; Mark::Is('\\') }
            ('?', _) => Mark::One,
            ('*', _) => Mark::Run,
            (c, _) => Mark::Is(c),
        });
        i += 1;
    }
    (out, stray)
}
/// Why typed characters may not be used as a pattern, or nothing when they may.
pub fn pattern_fault(sought: &str) -> String {
    let (marks, stray) = marks(&sought.chars().collect::<Vec<_>>());
    if stray { return "In a pattern a \\ goes just before a ?, a * or another \\, to look for that character itself. Nothing was opened.".into(); }
    let kept = sought.contains('\\');
    let stands = marks.iter().filter(|m| matches!(m, Mark::One | Mark::Run)).count();
    match (stands, kept) {
        (0, true) => "No ? or * in this pattern stands for other characters. Type one with no \\ before it, or look for the characters as they are with one of the other buttons, where a \\ is only itself. Nothing was opened.".into(),
        (0, false) => "Type a ? or a * in a pattern, or look for the word with one of the other buttons. Nothing was opened.".into(),
        _ if marks.len() - stands >= WORD_MIN => String::new(),
        (_, true) => format!("Type at least {WORD_MIN} characters besides the ? and * that stand for other characters. A ?, a * or a \\ with a \\ before it counts as one. Nothing was opened."),
        _ => format!("Type at least {WORD_MIN} characters besides ? and * in a pattern. Nothing was opened."),
    }
}
/// Where a pattern that `pattern_fault` passes first starts in a line. The pieces between its runs are
/// looked for one after the other, each at the first place it fits, and none again further back.
pub fn pattern_at(lowered: &[char], pattern: &[char], place: &str) -> Option<usize> {
    let marks = marks(pattern).0;
    let from_start = place == "start" && marks.first() != Some(&Mark::Run);
    let to_end = place == "end" && marks.last() != Some(&Mark::Run);
    let pieces: Vec<&[Mark]> = marks.split(|m| *m == Mark::Run).filter(|p| !p.is_empty()).collect();
    let (mut start, mut from) = (None, 0);
    for (i, piece) in pieces.iter().enumerate() {
        if to_end && i == pieces.len() - 1 { from = from.max(lowered.len().saturating_sub(piece.len())); }
        let at = lowered.get(from..)?.windows(piece.len()).position(|w| w.iter().zip(*piece).all(|(c, m)| match m { Mark::Is(k) => k == c, _ => true }))? + from;
        if from_start && i == 0 && at > 0 { return None; }
        start = start.or(Some(at));
        from = at + piece.len();
    }
    start
}
