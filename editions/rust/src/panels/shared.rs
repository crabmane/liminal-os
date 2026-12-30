//! What several offices say and do alike: files at a path the owner types, characters that cannot be
//! seen in a text, and which agents have a model off this computer.
use super::parts::*;
use crate::session::Desk;
use liminal_base::{fail, files, Res, Value};
use liminal_harness::{Harness, How};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

// Files the owner names

pub fn whole(path: &str) -> Res<PathBuf> {
    let t = path.trim();
    let p = Path::new(t);
    if t.is_empty() || !p.is_absolute() || p.file_name().is_none() { fail!("Type the whole path of the file, from the top folder down to its name."); }
    Ok(p.into())
}
/// Reads a file the owner named, if it is one and no larger than `max`; else the words of `refusal`.
pub fn read(path: &str, max: u64, refusal: &str) -> Res<Vec<u8>> {
    let p = whole(path)?;
    let Some(m) = std::fs::metadata(&p).ok().filter(|m| m.is_file()) else { fail!("There is no such file at that path.") };
    if m.len() > max { fail!("{refusal}"); }
    let mut out = Vec::new();
    std::fs::File::open(&p)?.take(max + 1).read_to_end(&mut out)?;
    if out.len() as u64 > max { fail!("{refusal}"); }
    Ok(out)
}
/// Writes a file that is not there yet, for its owner's eyes only. Nothing is ever overwritten.
pub fn save(path: &str, text: impl AsRef<[u8]>, what: &str) -> Res<()> {
    let p = whole(path)?;
    if std::fs::symlink_metadata(&p).is_ok() { fail!("Choose a new file name; nothing was overwritten."); }
    let made = files::create_private(&p).and_then(|()| Ok(std::fs::OpenOptions::new().append(true).open(&p)?.write_all(text.as_ref())?));
    if made.is_err() { fail!("Could not {what}."); }
    Ok(())
}

/// Does something that may read or copy a large file on a thread of its own, with its own hold of the
/// harness, so the window stays free. What it did comes back under `key`, as the sentence to show.
pub fn away(d: &mut Desk, key: &str, work: impl FnOnce(&Harness) -> Res<String> + Send + 'static) -> Res<()> {
    let (folder, clock) = (d.stores().folder.join("harness"), d.clock.clone());
    d.errand(key, move || Ok(work(&Harness::open(&folder, clock, How { expire: false, attach: true })?)?.into()))
}
/// That sentence, once.
pub fn done(d: &mut Desk, key: &str) -> Option<Res<String>> { Some(d.back(key)?.map(|x| word(&x))) }

// Text as it is read

fn unseen(c: char) -> bool { !matches!(c, '\t' | '\n' | '\r') && c.is_control() || matches!(c as u32, 0xAD | 0x34F | 0x61C | 0x115F..=0x1160 | 0x17B4..=0x17B5 | 0x180B..=0x180F | 0x200B..=0x200F | 0x2028..=0x202E | 0x2060..=0x206F | 0x2800 | 0x3164 | 0xFE00..=0xFE0F | 0xFEFF | 0xFFA0 | 0xFFF0..=0xFFFB | 0x1BCA0..=0x1BCA3 | 0x1D173..=0x1D17A | 0xE0000..=0xE0FFF) }
fn picture(c: char) -> bool { matches!(c as u32, 0xA9 | 0xAE | 0x203C | 0x2049 | 0x2122 | 0x2139 | 0x2190..=0x2BFF | 0x3030 | 0x303D | 0x3297 | 0x3299 | 0x1F000..=0x1FAFF) }
fn joins(c: char) -> bool { matches!(c as u32, 0x600..=0x7FF | 0x900..=0xDFF | 0x1000..=0x109F | 0x1780..=0x17FF | 0x1800..=0x18AF) }
fn right(c: char) -> bool { matches!(c as u32, 0x590..=0x7FF | 0xFB1D..=0xFDFF | 0xFE70..=0xFEFE) }
/// A text with every character that shows nothing, or turns its direction, written as its code, and
/// how many there are. What writing needs is left: joiners inside a picture or after a letter that joins,
/// the sign that a character is a picture, a direction mark in a line of right-to-left words.
pub fn visible(t: &str) -> (String, usize) {
    let all: Vec<char> = t.chars().collect();
    let (mut out, mut hidden) = (String::new(), 0);
    for (i, &c) in all.iter().enumerate() {
        let (before, after) = (i.checked_sub(1).map(|j| all[j]), all.get(i + 1).copied());
        let line = || all[..i].iter().rev().take_while(|c| **c != '\n').chain(all[i..].iter().take_while(|c| **c != '\n')).any(|c| right(*c));
        let lone_return = c == '\r' && after != Some('\n');
        let needed = match c {
            '\u{200c}' | '\u{200d}' => before.is_some_and(joins) || c == '\u{200d}' && before.is_some_and(|b| picture(b) || b == '\u{fe0f}') && after.is_some_and(picture),
            '\u{fe0e}' | '\u{fe0f}' => before.is_some_and(picture) || before.is_some_and(|b| b.is_ascii_digit() || b == '#' || b == '*') && after == Some('\u{20e3}'),
            '\u{200e}' | '\u{200f}' | '\u{61c}' => line() && !before.is_some_and(|b| matches!(b, '\u{200e}' | '\u{200f}' | '\u{61c}')),
            _ => false,
        };
        if (unseen(c) || lone_return) && !needed { hidden += 1; out += &format!("\\u{{{:x}}}", c as u32); } else { out.push(c); }
    }
    (out, hidden)
}
/// Said under such a text, and again where it is approved.
pub fn hidden_word(t: &str, approving: bool) -> Option<String> {
    let n = visible(t).1;
    let one = n == 1;
    (n > 0).then(|| format!("{n}{} in this text cannot be seen or {} its direction. {} written above as a code that begins with \\u.{}", if one { " character" } else { " characters" }, if one { "changes" } else { "change" }, if one { "It is" } else { "Each is" },
        if approving { format!(" Your approval is for the text with {} in it.", if one { "it" } else { "them" }) } else { String::new() }))
}
/// A text of several lines as it was written, with what cannot be seen named.
pub fn text(ui: &mut eframe::egui::Ui, t: &str) { exact(ui, &visible(t).0); if let Some(w) = hidden_word(t, false) { ui.label(w); } }

// Which agents have a model off this computer

pub const SCRIPTED: &str = " (scripted, not AI)";
pub fn robot(on: bool) -> &'static str { if on { SCRIPTED } else { "" } }
/// The first model of an agent's route that is off this computer. A setting that is refused cannot be placed, so it counts.
pub fn off<'a>(routes: &'a [Value], agent: &str) -> Option<&'a Value> {
    let r = routes.iter().find(|r| r["agentId"] == agent)?;
    std::iter::once(&r["primary"]).chain(list(r, "fallbacks")).find(|p| p["where"] != "here" || !p["problem"].is_null())
}
pub fn agent_word(name: &str, scripted: bool, off: Option<&Value>) -> String { format!("{name}{}{}", robot(scripted), match off { None => "", Some(o) if !o["problem"].is_null() => " (a model setting this build refuses)", _ => " (a model off this computer)" }) }
/// Where the words handed to an agent would go, said before it is asked.
pub fn goes_word(off: Option<&Value>, handed: &str) -> String {
    match off { None => String::new(), Some(o) if !o["problem"].is_null() => "This agent has a model setting this build refuses, so where it runs cannot be told. Fix it in the Model Lab before you ask.".into(), Some(o) => format!("This agent has a model {} ({}). When that model is used, {handed} are sent there.", s(o, "place"), s(o, "label")) }
}
