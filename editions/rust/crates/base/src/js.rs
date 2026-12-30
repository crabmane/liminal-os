//! What JavaScript does that Rust does differently, where the stored data depends on it.
use serde_json::{Number, Value};
use sha2::{Digest, Sha256};
use std::fmt::Write;

/// `JSON.stringify(value)`: 1.0 is written `1`, big and tiny numbers use JavaScript's exponent form.
/// Digests and seals are taken over this text, so it must match byte for byte. (One difference is
/// left to the caller: JavaScript puts integer-like keys such as "7" first in an object.)
pub fn stringify(value: &Value) -> String {
    let mut out = String::new();
    write_value(&mut out, value, None, 0);
    out
}
/// `JSON.stringify(value, null, indent)`.
pub fn pretty(value: &Value, indent: usize) -> String {
    let mut out = String::new();
    write_value(&mut out, value, Some(indent), 0);
    out
}
fn line(out: &mut String, indent: Option<usize>, depth: usize) {
    if let Some(n) = indent { out.push('\n'); out.extend(std::iter::repeat_n(' ', n * depth)); }
}
fn write_value(out: &mut String, value: &Value, indent: Option<usize>, depth: usize) {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&number(n)),
        Value::String(s) => out.push_str(&quote(s)),
        Value::Array(items) if items.is_empty() => out.push_str("[]"),
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 { out.push(','); }
                line(out, indent, depth + 1);
                write_value(out, item, indent, depth + 1);
            }
            line(out, indent, depth);
            out.push(']');
        }
        Value::Object(map) if map.is_empty() => out.push_str("{}"),
        Value::Object(map) => {
            out.push('{');
            for (i, (k, v)) in map.iter().enumerate() {
                if i > 0 { out.push(','); }
                line(out, indent, depth + 1);
                out.push_str(&quote(k));
                out.push(':');
                if indent.is_some() { out.push(' '); }
                write_value(out, v, indent, depth + 1);
            }
            line(out, indent, depth);
            out.push('}');
        }
    }
}
pub fn quote(s: &str) -> String { serde_json::to_string(s).expect("a string always serializes") }
fn number(n: &Number) -> String {
    if let Some(i) = n.as_i64() { if i.unsigned_abs() <= 1 << 53 { return i.to_string(); } }
    n.as_f64().map_or_else(|| "null".into(), num_text)
}
/// `String(n)` for a finite number.
pub fn num_text(f: f64) -> String {
    if !f.is_finite() { return if f.is_nan() { "NaN".into() } else if f > 0.0 { "Infinity".into() } else { "-Infinity".into() }; }
    if f == 0.0 { return "0".into(); }
    let sci = format!("{:e}", f.abs()); // shortest digits that read back as the same number
    let (mantissa, exp) = sci.split_once('e').expect("exponent form");
    let exp: i32 = exp.parse().expect("exponent");
    let mut digits = mantissa.replace('.', "");
    // Two shortest forms can be equally near; JavaScript takes the even one, Rust the larger.
    if digits.ends_with(['1', '3', '5', '7', '9']) && digits.len() > 15 {
        let exact = format!("{:.1100e}", f.abs());
        let exact = exact.split('e').next().unwrap_or("").replace('.', "");
        let (kept, rest) = exact.split_at(digits.len());
        if kept != digits && rest.starts_with('5') && rest[1..].bytes().all(|b| b == b'0') && format!("{}.{}e{exp}", &kept[..1], &kept[1..]).parse() == Ok(f.abs()) { digits = kept.trim_end_matches('0').to_owned(); }
    }
    let n = digits.len() as i32;
    let body = if (0..21).contains(&exp) {
        if n <= exp + 1 { digits + &"0".repeat((exp + 1 - n) as usize) } else { format!("{}.{}", &digits[..exp as usize + 1], &digits[exp as usize + 1..]) }
    } else if (-6..0).contains(&exp) { format!("0.{}{digits}", "0".repeat((-exp - 1) as usize)) }
    else { format!("{}{}{}e{}{}", &digits[..1], if n > 1 { "." } else { "" }, &digits[1..], if exp < 0 { '-' } else { '+' }, exp.abs()) };
    if f < 0.0 { format!("-{body}") } else { body }
}
/// A number the way a JavaScript value holds it: whole numbers stay whole.
pub fn num(f: f64) -> Value {
    if f.fract() == 0.0 && f.abs() <= 9_007_199_254_740_992.0 { Value::from(f as i64) } else { Number::from_f64(f).map_or(Value::Null, Value::Number) }
}
/// `Math.round`: halves go up, also below zero.
pub fn round(f: f64) -> f64 { (f + 0.5).floor() }
/// `Number.isSafeInteger`.
pub fn safe_int(v: &Value) -> Option<i64> {
    let f = v.as_f64()?;
    (f.fract() == 0.0 && f.abs() <= 9_007_199_254_740_991.0).then_some(f as i64)
}
/// `f.toFixed(digits)`: the exact value decides, and exactly halfway goes away from zero.
pub fn fixed(f: f64, digits: usize) -> String {
    if !f.is_finite() || f.abs() >= 1e21 { return num_text(f); }
    let near = format!("{f:.digits$}");
    // Rust takes the even one of two equally near. A tie shows in the exact digits: a five, then nothing.
    let exact = format!("{:.1080}", f.abs());
    let (_, rest) = exact.split_at(exact.find('.').unwrap_or(0) + 1 + digits);
    let text = if rest.starts_with('5') && rest[1..].bytes().all(|b| b == b'0') { format!("{:.digits$}", f + f.signum() * 10f64.powi(-(digits as i32) - 2)) } else { near };
    if f == 0.0 { text.trim_start_matches('-').into() } else { text }
}
/// `String(value)`; a field that is not there is `undefined`.
pub fn string(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(), Some(Value::Null) => "null".into(), Some(Value::String(s)) => s.clone(), Some(Value::Object(_)) => "[object Object]".into(),
        Some(Value::Array(a)) => a.iter().map(|v| if v.is_null() { String::new() } else { string(Some(v)) }).collect::<Vec<_>>().join(","),
        Some(v) => stringify(v),
    }
}
/// `!!value`.
pub fn truthy(v: &Value) -> bool {
    match v { Value::Null => false, Value::Bool(b) => *b, Value::Number(n) => n.as_f64() != Some(0.0), Value::String(s) => !s.is_empty(), _ => true }
}
/// The characters `\s` and `trim()` treat as space.
pub fn is_space(c: char) -> bool { c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}') }
pub fn trim(s: &str) -> &str { s.trim_matches(is_space) }
/// `s.length`: UTF-16 code units.
pub fn len(s: &str) -> usize { s.encode_utf16().count() }
/// `s.slice(0, n)` in UTF-16 units; a character cut in half is left out.
pub fn head(s: &str, n: usize) -> &str {
    let mut units = 0;
    for (at, c) in s.char_indices() { units += c.len_utf16(); if units > n { return &s[..at]; } }
    s
}
/// `s.slice(0, n)` where the text is kept: a character cut in half is U+FFFD, as it reads back.
pub fn cut(s: &str, n: usize) -> String {
    let kept = head(s, n);
    format!("{kept}{}", if kept.len() < s.len() && len(kept) < n { "\u{fffd}" } else { "" })
}
/// `list.sort(order)` for an order that may go in a circle, where the answer depends on how V8
/// sorts (the same up to 63 items) and where `sort_by` may stop the program.
pub fn sort<T>(l: &mut [T], order: impl Fn(&T, &T) -> std::cmp::Ordering) {
    if l.len() < 2 { return; }
    let less = |a: &T, b: &T| order(a, b).is_lt();
    let (falling, mut run) = (less(&l[1], &l[0]), 2);
    while run < l.len() && less(&l[run], &l[run - 1]) == falling { run += 1; }
    if falling { l[..run].reverse(); }
    for i in run..l.len() {
        let (mut lo, mut hi) = (0, i);
        while lo < hi { let mid = lo + (hi - lo) / 2; if less(&l[i], &l[mid]) { hi = mid } else { lo = mid + 1 } }
        l[lo..=i].rotate_right(1);
    }
}
/// `JSON.parse(text)`, or None where JavaScript throws. serde_json also refuses half a surrogate
/// pair (read as U+FFFD here) and numbers past the largest double (null here). Text nested deeper
/// than `DEEPEST` is refused, which JavaScript reads: such a value could not be let go of safely.
pub fn parse(text: &str) -> Option<Value> {
    let mut p = Parser { text, at: 0 };
    let mut open: Vec<(Value, String)> = Vec::new(); // what is being filled, and the key waiting in it
    loop {
        p.space();
        let mut done = if p.eat(b'[') {
            p.space();
            if !p.eat(b']') { open.push((Value::Array(Vec::new()), String::new())); if open.len() > DEEPEST { return None; } continue; }
            Value::Array(Vec::new())
        } else if p.eat(b'{') {
            p.space();
            if !p.eat(b'}') { open.push((Value::Object(serde_json::Map::new()), p.key()?)); if open.len() > DEEPEST { return None; } continue; }
            Value::Object(serde_json::Map::new())
        } else { p.plain()? };
        loop {
            p.space();
            let Some((into, key)) = open.last_mut() else { return (p.at == text.len()).then_some(done) };
            let end = match into {
                Value::Array(items) => { items.push(done); b']' }
                Value::Object(map) => { map.insert(std::mem::take(key), done); b'}' }
                _ => return None,
            };
            if p.eat(b',') { if end == b'}' { *key = p.key()?; } break; }
            if !p.eat(end) { return None; }
            done = open.pop()?.0;
        }
    }
}
const DEEPEST: usize = 1100;
struct Parser<'a> { text: &'a str, at: usize }
impl Parser<'_> {
    fn peek(&self) -> u8 { self.text.as_bytes().get(self.at).copied().unwrap_or(0) }
    fn space(&mut self) { while matches!(self.peek(), b' ' | b'\t' | b'\n' | b'\r') { self.at += 1; } }
    fn eat(&mut self, c: u8) -> bool { let yes = self.peek() == c; self.at += usize::from(yes); yes }
    /// A value that holds no other. A list or an object is built by `parse`, without recursion.
    fn plain(&mut self) -> Option<Value> {
        match self.peek() {
            b'"' => self.string().map(Value::String),
            b'-' | b'0'..=b'9' => self.number(),
            _ => [("null", Value::Null), ("true", true.into()), ("false", false.into())].into_iter()
                .find(|(word, _)| self.text[self.at..].starts_with(word)).map(|(word, v)| { self.at += word.len(); v }),
        }
    }
    fn key(&mut self) -> Option<String> {
        self.space();
        let key = self.string()?;
        self.space();
        self.eat(b':').then_some(key)
    }
    fn digits(&mut self) -> bool { let from = self.at; while self.peek().is_ascii_digit() { self.at += 1; } self.at > from }
    fn number(&mut self) -> Option<Value> {
        let from = self.at;
        self.eat(b'-');
        if !self.eat(b'0') && !self.digits() { return None; }
        if self.eat(b'.') && !self.digits() { return None; }
        if self.eat(b'e') || self.eat(b'E') { let _ = self.eat(b'+') || self.eat(b'-'); if !self.digits() { return None; } }
        self.text[from..self.at].parse().ok().map(num)
    }
    fn hex(&mut self) -> Option<u32> {
        let h = self.text.get(self.at..self.at + 4).filter(|h| h.bytes().all(|c| c.is_ascii_hexdigit()))?;
        self.at += 4;
        u32::from_str_radix(h, 16).ok()
    }
    fn string(&mut self) -> Option<String> {
        if !self.eat(b'"') { return None; }
        let mut out = String::new();
        loop {
            let c = self.text[self.at..].chars().next().filter(|c| *c >= ' ')?;
            self.at += c.len_utf8();
            match c {
                '"' => return Some(out),
                '\\' => {
                    let e = self.peek();
                    self.at += 1;
                    out.push(match e {
                        b'"' | b'\\' | b'/' => char::from(e),
                        b'b' => '\u{8}', b'f' => '\u{c}', b'n' => '\n', b'r' => '\r', b't' => '\t',
                        b'u' => {
                            let mut unit = self.hex()?;
                            if (0xd800..0xdc00).contains(&unit) && self.text[self.at..].starts_with("\\u") {
                                let back = self.at;
                                self.at += 2;
                                let low = self.hex()?;
                                if (0xdc00..0xe000).contains(&low) { unit = 0x10000 + ((unit - 0xd800) << 10) + (low - 0xdc00); } else { self.at = back; }
                            }
                            char::from_u32(unit).unwrap_or('\u{fffd}')
                        }
                        _ => return None,
                    });
                }
                c => out.push(c),
            }
        }
    }
}
/// What `JSON.parse(text)` says when it throws, in the words of V8, or None where the text can be read.
pub fn json_error(text: &str) -> Option<String> {
    if ["undefined", "NaN", "Infinity", "[object Object]"].contains(&text) { return Some(format!("\"{text}\" is not valid JSON")); }
    let units: Vec<u16> = text.encode_utf16().collect();
    let (at, words) = Scan { u: &units, at: 0 }.document().err()?;
    let show = |a: usize, b: usize| String::from_utf16_lossy(&units[a..b.min(units.len())]);
    let words = match words {
        "" => match units.get(at).copied() {
            None => return Some("Unexpected end of JSON input".into()),
            Some(0x22) => "Unexpected string",
            Some(c) if c == 0x2d || (0x30..=0x39).contains(&c) => "Unexpected number",
            Some(c) => {
                let (bad, n) = (String::from_utf16_lossy(&[c]), units.len());
                let near = if n <= 20 { format!("\"{text}\"") } else if at < 10 { format!("\"{}\"...", show(0, at + 10)) } else if at < n - 10 { format!("...\"{}\"...", show(at - 10, at + 10)) } else { format!("...\"{}\"", show(at - 10, n)) };
                return Some(format!("Unexpected token '{bad}', {near} is not valid JSON"));
            }
        },
        words => words,
    };
    let (mut line, mut column, mut i) = (1, 1, 0);
    while i < at {
        if units[i] == 13 && i + 1 < at && units[i + 1] == 10 { i += 1; }
        if matches!(units[i], 10 | 13) { line += 1; column = 1; } else { column += 1; }
        i += 1;
    }
    Some(format!("{words}{} JSON at position {at} (line {line} column {column})", if words.ends_with("after") { "" } else { " in" }))
}
/// Walks JSON text the way V8 does. A refusal is where it stopped and the words for it; no words
/// stand for a character that no rule expected there.
struct Scan<'a> { u: &'a [u16], at: usize }
type Stop = Result<(), (usize, &'static str)>;
impl Scan<'_> {
    fn peek(&self) -> Option<u8> { self.u.get(self.at).map(|c| u8::try_from(*c).unwrap_or(1)) }
    fn space(&mut self) -> Option<u8> { while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) { self.at += 1; } self.peek() }
    fn stop(&self, words: &'static str) -> Stop { Err((self.at, words)) }
    fn document(&mut self) -> Stop {
        let mut open: Vec<u8> = Vec::new();
        loop {
            match self.space() {
                Some(b'[') => { self.at += 1; if self.space() != Some(b']') { open.push(b']'); continue; } self.at += 1; }
                Some(b'{') => {
                    self.at += 1;
                    if self.space() != Some(b'}') { self.key("Expected property name or '}'")?; open.push(b'}'); continue; }
                    self.at += 1;
                }
                Some(b'"') => self.string()?,
                Some(b'-' | b'0'..=b'9') => self.number()?,
                Some(c @ (b't' | b'f' | b'n')) => for want in (match c { b't' => "true", b'f' => "false", _ => "null" }).bytes() { if self.peek() != Some(want) { return self.stop(""); } self.at += 1; },
                _ => return self.stop(""),
            }
            loop {
                let next = self.space();
                let Some(end) = open.last().copied() else { return if next.is_some() { self.stop("Unexpected non-whitespace character after") } else { Ok(()) } };
                if next == Some(b',') {
                    self.at += 1;
                    if end == b'}' { self.space(); self.key("Expected double-quoted property name")?; }
                    break;
                }
                if next != Some(end) { return self.stop(if end == b']' { "Expected ',' or ']' after array element" } else { "Expected ',' or '}' after property value" }); }
                self.at += 1;
                open.pop();
            }
        }
    }
    fn key(&mut self, words: &'static str) -> Stop {
        if self.peek() != Some(b'"') { return self.stop(words); }
        self.string()?;
        if self.space() != Some(b':') { return self.stop("Expected ':' after property name"); }
        self.at += 1;
        Ok(())
    }
    fn string(&mut self) -> Stop {
        self.at += 1;
        loop {
            match self.peek() {
                None => return self.stop("Unterminated string"),
                Some(b'"') => { self.at += 1; return Ok(()); }
                Some(_) if self.u[self.at] < 32 => return self.stop("Bad control character in string literal"),
                Some(b'\\') => {
                    self.at += 1;
                    match self.peek() {
                        None => return self.stop(""),
                        Some(b'u') => for _ in 0..4 { self.at += 1; if !self.peek().is_some_and(|h| h.is_ascii_hexdigit()) { return self.stop("Bad Unicode escape"); } },
                        Some(b'"' | b'\\' | b'/' | b'b' | b'f' | b'n' | b'r' | b't') => {}
                        _ => return self.stop("Bad escaped character"),
                    }
                    self.at += 1;
                }
                _ => self.at += 1,
            }
        }
    }
    fn digits(&mut self) -> bool { let from = self.at; while matches!(self.peek(), Some(b'0'..=b'9')) { self.at += 1; } self.at > from }
    fn number(&mut self) -> Stop {
        if self.peek() == Some(b'-') { self.at += 1; if !matches!(self.peek(), Some(b'0'..=b'9')) { return self.stop("No number after minus sign"); } }
        if self.peek() == Some(b'0') { self.at += 1; if matches!(self.peek(), Some(b'0'..=b'9')) { return self.stop(""); } } else { self.digits(); }
        if self.peek() == Some(b'.') { self.at += 1; if !self.digits() { return self.stop("Unterminated fractional number"); } }
        if matches!(self.peek(), Some(b'e' | b'E')) { self.at += 1; if matches!(self.peek(), Some(b'+' | b'-')) { self.at += 1; } if !self.digits() { return self.stop("Exponent part is missing a number"); } }
        Ok(())
    }
}
const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/// `JSON.parse`, with its refusal.
pub fn read(text: &str) -> crate::Res<Value> { parse(text).ok_or_else(|| crate::Fail(json_error(text).unwrap_or_default())) }
/// `buffer.toString('base64')`.
pub fn to_base64(bytes: &[u8]) -> String {
    bytes.chunks(3).flat_map(|c| {
        let n = c.iter().enumerate().fold(0u32, |n, (i, b)| n | u32::from(*b) << (16 - 8 * i));
        (0..4).map(move |i| if i > c.len() { '=' } else { char::from(BASE64[(n >> (18 - 6 * i) & 63) as usize]) })
    }).collect()
}
/// `Buffer.from(text, 'base64')`: either alphabet, up to the first `=`, anything else passed over.
pub fn from_base64(text: &str) -> Vec<u8> {
    let (mut out, mut held, mut bits) = (Vec::with_capacity(text.len() * 3 / 4), 0u32, 0);
    for c in text.bytes().take_while(|c| *c != b'=') {
        let c = match c { b'-' => b'+', b'_' => b'/', c => c };
        let Some(v) = BASE64.iter().position(|b| *b == c) else { continue };
        held = held << 6 | v as u32;
        bits += 6;
        if bits >= 8 { bits -= 8; out.push((held >> bits) as u8); }
    }
    out
}
/// `buffer.toString('base64url')`: no padding.
pub fn to_base64url(bytes: &[u8]) -> String { to_base64(bytes).trim_end_matches('=').replace('+', "-").replace('/', "_") }
/// JavaScript's default sort order for strings.
pub fn cmp(a: &str, b: &str) -> std::cmp::Ordering { a.encode_utf16().cmp(b.encode_utf16()) }
pub fn sha256(bytes: impl AsRef<[u8]>) -> String { let mut s = Sha::default(); s.add(bytes.as_ref()); s.hex() }
/// The same hash of bytes that come in pieces.
#[derive(Default)]
pub struct Sha(Sha256);
impl Sha {
    pub fn add(&mut self, piece: &[u8]) { self.0.update(piece); }
    pub fn hex(self) -> String { self.0.finalize().iter().fold(String::with_capacity(64), |mut s, b| { let _ = write!(s, "{b:02x}"); s }) }
}

/// `Number(value)`.
pub fn to_number(v: &Value) -> f64 {
    fn text(v: &Value) -> Option<String> {
        Some(match v {
            Value::Null => String::new(),
            Value::String(s) => s.clone(),
            Value::Number(n) => num_text(n.as_f64()?),
            Value::Array(a) => match a.as_slice() { [] => String::new(), [one] => text(one)?, _ => return None },
            _ => return None,
        })
    }
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        v => text(v).map_or(f64::NAN, |t| {
            let t = trim(&t);
            let radix = |r| u32::from_str_radix(&t[2..], r).map_or(f64::NAN, f64::from);
            match t.get(..2) {
                _ if t.is_empty() => 0.0,
                Some("0x" | "0X") if !t[2..].starts_with('+') => radix(16),
                Some("0o" | "0O") if !t[2..].starts_with('+') => radix(8),
                Some("0b" | "0B") if !t[2..].starts_with('+') => radix(2),
                _ if t.bytes().all(|c| c.is_ascii_digit() || matches!(c, b'+' | b'-' | b'.' | b'e' | b'E')) => t.parse().unwrap_or(f64::NAN),
                _ => f64::NAN,
            }
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn numbers_read_as_javascript_writes_them() {
        for (f, want) in [(1.0, "1"), (-0.0, "0"), (1e21, "1e+21"), (1e-7, "1e-7"), (1.5e-7, "1.5e-7"), (0.000001, "0.000001"),
            (0.1 + 0.2, "0.30000000000000004"), (123456789012345680000.0, "123456789012345680000"), (5e-324, "5e-324"), (-197.10000610351562, "-197.10000610351562")] {
            assert_eq!(num_text(f), want);
        }
        assert_eq!(stringify(&json!({"b": 2.0, "a": [1, null, "é\n\u{1}"]})), "{\"b\":2,\"a\":[1,null,\"é\\n\\u0001\"]}");
        assert_eq!(pretty(&json!({"a": [1], "b": {}}), 2), "{\n  \"a\": [\n    1\n  ],\n  \"b\": {}\n}");
        assert_eq!([round(-2.5), round(2.5)], [-2.0, 3.0]);
        for (f, n, want) in [(0.25, 1, "0.3"), (0.35, 1, "0.3"), (-0.25, 1, "-0.3"), (2.5, 0, "3"), (1.005, 2, "1.00"), (0.0, 1, "0.0"), (99.95, 1, "100.0"), (12.0, 1, "12.0"), (-0.01, 1, "-0.0"), (0.125, 2, "0.13")] { assert_eq!(fixed(f, n), want, "{f}"); }
        assert_eq!(head("a🌃b", 2), "a");
        assert_eq!([cut("a🌃b", 2), cut("a🌃b", 3), cut("a", 2)], ["a\u{fffd}", "a🌃", "a"]);
    }
    #[test]
    fn text_is_read_as_javascript_reads_it() {
        for (text, want) in [(r#" {"b":1.0,"a":[1e999,-0,"\ud83c\udf03\ud800x\ud800\u0041\/"],"b":2} "#, json!({"b": 2, "a": [null, 0, "🌃\u{fffd}x\u{fffd}A/"]})), ("[]", json!([])), ("-1.5e+2", json!(-150))] {
            assert_eq!(parse(text), Some(want), "{text}");
        }
        for text in ["", "{", "01", "1.", ".5", "+1", "1e", "[1,]", "{\"a\":1,}", "{a:1}", "'a'", "\"\t\"", "\"\\x\"", "\"\\u12g4\"", "\"\\ud800\\u12\"", "nul", "1 2", "\u{feff}1", "NaN", "\"é"] { assert_eq!(parse(text), None, "{text}"); }
        assert!(parse(&format!("{}{}", "[".repeat(DEEPEST), "]".repeat(DEEPEST))).is_some());
        assert_eq!(parse(&format!("{}{}", "[".repeat(100_000), "]".repeat(100_000))), None);
    }
}
