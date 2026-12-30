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
/// JavaScript's default sort order for strings.
pub fn cmp(a: &str, b: &str) -> std::cmp::Ordering { a.encode_utf16().cmp(b.encode_utf16()) }
pub fn sha256(bytes: impl AsRef<[u8]>) -> String {
    Sha256::digest(bytes.as_ref()).iter().fold(String::with_capacity(64), |mut s, b| { let _ = write!(s, "{b:02x}"); s })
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
        assert_eq!(head("a🌃b", 2), "a");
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
