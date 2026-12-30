//! exact_text.gd: text that is kept exactly as it is, written so that it can be read back, and shown
//! with everything that cannot be seen. Its `save` and `keep_private` write files and are left out:
//! this edition never writes a Godot profile.
use crate::classes::{self as c, has};
use crate::gd;
use liminal_base::Value;

/// JSON for any reader. The engine writes U+000B as \v, which is not JSON, and leaves other control
/// characters as they are.
pub fn json(value: &Value, indent: &str) -> String {
    let raw = repaired(&gd::stringify(value, indent));
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() { if ch < ' ' && ch != '\n' { out.push_str(&format!("\\u{:04x}", ch as u32)); } else { out.push(ch); } }
    out
}
/// An unescaped \v, which only the engine writes, as the number JSON knows.
pub fn repaired(raw: &str) -> String {
    if !raw.contains("\\v") { return raw.into(); }
    let mut out = String::with_capacity(raw.len());
    let mut open = false;
    for ch in raw.chars() {
        if open && ch == 'v' { out.push_str("u000b"); } else { out.push(ch); }
        open = ch == '\\' && !open;
    }
    out
}
/// A saved number with this value, whole or decimal.
pub fn is_number(value: Option<&Value>, wanted: i64) -> bool { value.and_then(Value::as_f64) == Some(wanted as f64) }

fn picture(ch: char) -> bool { has(c::SO, ch) || matches!(ch, '\u{203c}' | '\u{2049}' | '\u{2139}' | '\u{2194}' | '\u{25fb}'..='\u{25fe}' | '\u{2934}' | '\u{2935}' | '\u{3030}') }
/// Where a character stands that a reader does not see. Left alone are a line break of any system, the
/// format marks of a few scripts that are drawn, the three flags spelled with tags, the selector that
/// picks the form of a Han character, and joiners and selectors where they join or choose something.
fn hidden(s: &[char]) -> Vec<usize> {
    const TAGS: [&str; 3] = ["\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}", "\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}", "\u{1f3f4}\u{e0067}\u{e0062}\u{e0077}\u{e006c}\u{e0073}\u{e007f}"];
    let mut out = Vec::new();
    let mut i = 0;
    while i < s.len() {
        if TAGS.iter().any(|t| s[i..].iter().copied().take(7).eq(t.chars())) { i += 7; continue; }
        let ch = s[i];
        let before = i.checked_sub(1).map(|i| s[i]);
        let next = s.get(i + 1).copied();
        let was = |f: &dyn Fn(char) -> bool| before.is_some_and(f);
        let hid = match ch {
            '\u{e0100}'..='\u{e01ef}' if was(&|p| has(c::HAN, p)) => false,
            '\r' => next != Some('\n'),
            '\u{200c}' | '\u{200d}' => !(was(&|p| has(c::JOINS, p))
                || ch == '\u{200c}' && was(&|p| [c::L, c::M, c::N, c::P].iter().any(|k| has(k, p))) && next.is_some_and(|n| has(c::ARABIC, n))
                || ch == '\u{200d}' && was(&|p| has(c::SO, p) || matches!(p, '\u{1f3fb}'..='\u{1f3ff}' | '\u{fe0f}')) && next.is_some_and(|n| has(c::SO, n) || n == '\u{2194}')),
            '\u{fe0e}' | '\u{fe0f}' => !was(&picture) && next != Some('\u{20e3}'),
            '\n' | '\t' | '\u{600}'..='\u{605}' | '\u{6dd}' | '\u{70f}' | '\u{890}' | '\u{891}' | '\u{8e2}' | '\u{110bd}' | '\u{110cd}' => false,
            '\u{2028}' | '\u{2029}' | '\u{34f}' | '\u{115f}' | '\u{1160}' | '\u{17b4}' | '\u{17b5}' | '\u{180b}'..='\u{180f}' | '\u{2065}' | '\u{2800}' | '\u{3164}' | '\u{fe00}'..='\u{fe0d}' | '\u{ffa0}' | '\u{fff0}'..='\u{fffc}' | '\u{e0000}'..='\u{e0fff}' => true,
            _ => has(c::CC, ch) || has(c::CF, ch),
        };
        if hid { out.push(i); }
        i += 1;
    }
    out
}
pub fn unseen(contents: &str) -> usize { hidden(&contents.chars().collect::<Vec<_>>()).len() }
/// The text with each character that cannot be seen written as its number, like [U+200B].
pub fn shown(contents: &str) -> String {
    let s: Vec<char> = contents.chars().collect();
    let mut hid = hidden(&s).into_iter().peekable();
    let mut out = String::with_capacity(contents.len());
    for (i, ch) in s.iter().enumerate() { if hid.next_if_eq(&i).is_some() { out.push_str(&format!("[U+{:04X}]", *ch as u32)); } else { out.push(*ch); } }
    out
}
/// What to say beside a text shown this way, or nothing.
pub fn warning(contents: &str) -> String {
    match unseen(contents) {
        0 => String::new(),
        n => format!("This text has {} that cannot be seen. Here {} written as a number, like [U+200B]. The text itself keeps them.",
            if n == 1 { "1 character".into() } else { format!("{n} characters") }, if n == 1 { "it is" } else { "each is" }),
    }
}

/// One line of plain words, as community_layout.gd asks of a notice: nothing that ends the quotation it
/// is shown in, one space at a time, nothing unseen, and no letters piled up. The refused patterns are
/// checked at every place of the text.
pub fn plain_words(words: &str) -> bool {
    let s: Vec<char> = words.chars().collect();
    let any = |ks: &[c::Class], ch: Option<char>| ch.is_some_and(|ch| ks.iter().any(|k| has(k, ch)));
    let joiner = |ch: char| matches!(ch, '\u{200c}' | '\u{200d}');
    let quote = |ch: char| matches!(ch, '\'' | '`' | '\u{b4}' | '\u{2b9}' | '\u{2bb}'..='\u{2bd}' | '\u{2c8}' | '\u{2ca}' | '\u{2cb}' | '\u{5f3}' | '\u{2018}'..='\u{201b}' | '\u{2032}' | '\u{2035}' | '\u{275b}' | '\u{275c}' | '\u{ff07}' | '\u{ff40}');
    let piled = |ch: char| matches!(ch, '\u{300}'..='\u{36f}' | '\u{1ab0}'..='\u{1aff}' | '\u{1dc0}'..='\u{1dff}' | '\u{20d0}'..='\u{20ff}' | '\u{fe20}'..='\u{fe2f}');
    let run = |i: usize, n: usize, f: &dyn Fn(char) -> bool| s.len() - i >= n && s[i..i + n].iter().all(|ch| f(*ch));
    let refused = |i: usize| {
        let ch = s[i];
        let (before, next) = (i.checked_sub(1).map(|i| s[i]), s.get(i + 1).copied());
        any(&[c::CC, c::CO, c::CN], Some(ch)) || matches!(ch, '\u{2028}' | '\u{2029}' | '\u{34f}' | '\u{115f}' | '\u{1160}' | '\u{17b4}' | '\u{17b5}' | '\u{180b}'..='\u{180f}' | '\u{2800}' | '\u{3164}' | '\u{fe00}'..='\u{fe0e}' | '\u{ffa0}' | '\u{fffc}' | '\u{e0100}'..='\u{e01ef}')
            || !joiner(ch) && has(c::CF, ch)
            || ch == '\u{fe0f}' && !any(&[c::SO, c::SM, c::PO, c::ND], before)
            || joiner(ch) && (!any(&[c::L, c::M, c::SO, c::SK], before) || any(&[c::LATIN], before) || !any(&[c::L, c::M, c::SO], next))
            || matches!(ch, '"' | '\u{201c}'..='\u{201f}' | '\u{2ba}' | '\u{2dd}' | '\u{2ee}' | '\u{2f5}' | '\u{2f6}' | '\u{5f4}' | '\u{2033}' | '\u{2034}' | '\u{2036}' | '\u{2037}' | '\u{2057}' | '\u{275d}' | '\u{275e}' | '\u{2760}' | '\u{3003}' | '\u{301d}'..='\u{301f}' | '\u{ff02}' | '\u{1f676}'..='\u{1f678}')
            || run(i, 2, &quote)
            || has(c::ZS, ch) && (!matches!(ch, ' ' | '\u{a0}' | '\u{202f}' | '\u{3000}') || any(&[c::ZS], next))
            || has(c::M, ch) && (before.is_none() || any(&[c::ZS], before))
            || run(i, 4, &piled) || run(i, 9, &|ch| has(c::M, ch))
    };
    !(0..s.len()).any(refused) && s.iter().any(|ch| has(c::L, *ch) || has(c::N, *ch))
}
