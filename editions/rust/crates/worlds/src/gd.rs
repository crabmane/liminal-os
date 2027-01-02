//! What the Godot engine does with a value, where a stored or shown text depends on it. The engine is
//! not in this repository: every rule here is held to it by godot-cases/record_engine.gd.
//! A whole number (`int`) and a decimal one (`float`) are different values, also inside a list or a
//! dictionary. A number too large for a float is refused here; the engine reads it as infinite.
use liminal_base::{js, Map, Value};

/// A failed save in the engine's words (`error_string`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wrong { Unauthorized, OutOfMemory, InvalidData, InvalidParameter }
impl std::fmt::Display for Wrong {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self { Self::Unauthorized => "Unauthorized", Self::OutOfMemory => "Out of memory", Self::InvalidData => "Invalid data", Self::InvalidParameter => "Invalid parameter" })
    }
}

/// `String.num`: at most `decimals` digits behind the point, without the zeros at the end but one.
pub fn num(f: f64, decimals: usize) -> String {
    let text = format!("{f:.*}", decimals.min(32));
    if !text.contains('.') { return text; }
    let short = text.trim_end_matches('0');
    if short.ends_with('.') { format!("{short}0") } else { short.into() }
}
fn number(v: &Value, full: bool) -> String {
    let Some(f) = v.as_f64().filter(|_| v.is_f64()) else { return v.to_string() };
    if f == 0.0 { return "0.0".into(); }
    num(f, (if full { 17 } else { 14 } - f.abs().log10().floor() as i64).max(1) as usize)
}
fn quote(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"), '"' => out.push_str("\\\""), '\u{8}' => out.push_str("\\b"), '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"), '\r' => out.push_str("\\r"), '\t' => out.push_str("\\t"), '\u{b}' => out.push_str("\\v"),
            c => out.push(c),
        }
    }
    out.push('"');
}
/// `JSON.stringify(value, indent)`: keys in the order of their code points.
pub fn stringify(value: &Value, indent: &str) -> String { written(value, indent, true) }
/// `JSON.stringify(value, indent, sort_keys)`.
pub fn written(value: &Value, indent: &str, sorted: bool) -> String {
    fn write(v: &Value, indent: &str, sorted: bool, depth: usize, out: &mut String) {
        let (line, pad) = if indent.is_empty() { ("", String::new()) } else { ("\n", indent.repeat(depth + 1)) };
        match v {
            Value::Null => out.push_str("null"),
            Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
            Value::Number(_) => out.push_str(&number(v, false)),
            Value::String(s) => quote(s, out),
            Value::Array(l) if l.is_empty() => out.push_str("[]"),
            Value::Object(m) if m.is_empty() => out.push_str("{}"),
            Value::Array(l) => {
                out.push('[');
                for (i, v) in l.iter().enumerate() { if i > 0 { out.push(','); } out.push_str(line); out.push_str(&pad); write(v, indent, sorted, depth + 1, out); }
                out.push_str(line); out.push_str(&indent.repeat(depth)); out.push(']');
            }
            Value::Object(m) => {
                let mut rows: Vec<_> = m.iter().collect();
                if sorted { rows.sort_by_key(|(k, _)| *k); }
                out.push('{');
                for (i, (k, v)) in rows.into_iter().enumerate() {
                    if i > 0 { out.push(','); }
                    out.push_str(line); out.push_str(&pad); quote(k, out); out.push_str(if indent.is_empty() { ":" } else { ": " }); write(v, indent, sorted, depth + 1, out);
                }
                out.push_str(line); out.push_str(&indent.repeat(depth)); out.push('}');
            }
        }
    }
    let mut out = String::new();
    write(value, indent, sorted, 0, &mut out);
    out
}

/// `JSON.parse`: every number becomes a float, a comma may stand behind the last entry, and a text may
/// hold a line break. None for what the engine refuses.
pub fn parse(text: &str) -> Option<Value> {
    let mut r = Reader { s: text.chars().collect(), at: 0 };
    let first = r.token()?;
    let v = r.value(first, 0)?;
    matches!(r.token()?, Token::End).then_some(v)
}
enum Token { End, Sign(char), Text(String), Number(f64), Word(String) }
struct Reader { s: Vec<char>, at: usize }
impl Reader {
    fn now(&self) -> char { self.s.get(self.at).copied().unwrap_or('\0') }
    fn token(&mut self) -> Option<Token> {
        loop {
            let Some(&c) = self.s.get(self.at) else { return Some(Token::End) };
            match c {
                '\0' => return Some(Token::End),
                '{' | '}' | '[' | ']' | ':' | ',' => { self.at += 1; return Some(Token::Sign(c)); }
                '"' => { self.at += 1; return self.text().map(Token::Text); }
                c if c <= ' ' => self.at += 1,
                '-' | '0'..='9' => return self.number().map(Token::Number),
                c if c.is_ascii_alphabetic() => {
                    let from = self.at;
                    while self.now().is_ascii_alphabetic() { self.at += 1; }
                    return Some(Token::Word(self.s[from..self.at].iter().collect()));
                }
                _ => return None,
            }
        }
    }
    fn number(&mut self) -> Option<f64> {
        let from = self.at;
        if self.now() == '-' { self.at += 1; }
        let mut digits = 0;
        while self.now().is_ascii_digit() { self.at += 1; digits += 1; }
        if self.now() == '.' { self.at += 1; while self.now().is_ascii_digit() { self.at += 1; digits += 1; } }
        if digits == 0 { return None; }
        let mut end = self.at;
        if matches!(self.now(), 'e' | 'E') {
            self.at += 1;
            if matches!(self.now(), '-' | '+') { self.at += 1; }
            if self.now().is_ascii_digit() { while self.now().is_ascii_digit() { self.at += 1; } end = self.at; }
        }
        self.at = end;
        self.s[from..end].iter().collect::<String>().parse().ok().filter(|f: &f64| f.is_finite())
    }
    fn hex(&mut self) -> Option<u32> {
        let mut n = 0;
        for _ in 0..4 { n = n * 16 + self.now().to_digit(16)?; self.at += 1; }
        Some(n)
    }
    fn text(&mut self) -> Option<String> {
        let mut out = String::new();
        loop {
            let c = self.now();
            self.at += 1;
            out.push(match c {
                '\0' => return None,
                '"' => return Some(out),
                '\\' => {
                    let e = self.now();
                    self.at += 1;
                    match e {
                        'b' => '\u{8}', 't' => '\t', 'n' => '\n', 'f' => '\u{c}', 'r' => '\r', '"' | '\\' | '/' => e,
                        'u' => {
                            let mut n = self.hex()?;
                            if n & 0xfffffc00 == 0xd800 {
                                if self.now() != '\\' { return None; }
                                self.at += 1;
                                if self.now() != 'u' { return None; }
                                self.at += 1;
                                let low = self.hex()?;
                                if low & 0xfffffc00 != 0xdc00 { return None; }
                                n = (n << 10) + low - ((0xd800 << 10) + 0xdc00 - 0x10000);
                            }
                            char::from_u32(n)?
                        }
                        _ => return None,
                    }
                }
                c => c,
            });
        }
    }
    fn value(&mut self, first: Token, depth: usize) -> Option<Value> {
        // The engine's own limit is 1024.
        if depth > 1024 { return None; }
        Some(match first {
            Token::Text(s) => Value::from(s),
            Token::Number(f) => Value::from(f),
            Token::Word(w) => match w.as_str() { "true" => Value::Bool(true), "false" => Value::Bool(false), "null" => Value::Null, _ => return None },
            Token::Sign('[') => {
                let mut out = Vec::new();
                let mut comma = false;
                loop {
                    match self.token()? {
                        Token::Sign(']') => return Some(Value::Array(out)),
                        Token::Sign(',') if comma => comma = false,
                        _ if comma => return None,
                        t => { out.push(self.value(t, depth + 1)?); comma = true; }
                    }
                }
            }
            Token::Sign('{') => {
                let mut out = Map::new();
                let mut comma = false;
                loop {
                    match self.token()? {
                        Token::Sign('}') => return Some(Value::Object(out)),
                        Token::Sign(',') if comma => comma = false,
                        Token::Text(k) if !comma => {
                            if !matches!(self.token()?, Token::Sign(':')) { return None; }
                            let t = self.token()?;
                            out.insert(k, self.value(t, depth + 1)?);
                            comma = true;
                        }
                        _ => return None,
                    }
                }
            }
            _ => return None,
        })
    }
}

/// A saved number without a fraction between the two, whole or decimal.
pub fn whole(v: Option<&Value>, low: i64, high: i64) -> Option<i64> {
    v.and_then(Value::as_f64).filter(|f| f.fract() == 0.0 && *f >= low as f64 && *f <= high as f64).map(|f| f as i64)
}
/// `int(value)` of a number that was checked before.
pub fn int(v: &Value) -> i64 { v.as_i64().unwrap_or_else(|| v.as_f64().unwrap_or(0.0) as i64) }
/// `value in [1, 2]`: a list finds only its own kind of number, so the decimal 1.0 is not in it.
pub fn among(v: Option<&Value>, list: &[i64]) -> bool { v.is_some_and(|v| v.as_i64().is_some_and(|n| list.contains(&n))) }
/// `a == b` of two single values: 1 and 1.0 are the same number there.
pub fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a.and_then(Value::as_f64), b.and_then(Value::as_f64)) { (Some(a), Some(b)) => a == b, _ => a.unwrap_or(&Value::Null) == b.unwrap_or(&Value::Null) }
}

/// `strip_edges`: everything up to the space goes, a no-break space stays.
pub fn strip(s: &str) -> &str { s.trim_matches(|c: char| c <= ' ') }
/// `length()` counts code points.
pub fn len(s: &str) -> usize { s.chars().count() }
/// The upper case of one letter, as the engine has it: one for one, so ß stays.
pub fn upper(c: char) -> char { let mut up = c.to_uppercase(); match (up.next(), up.next()) { (Some(u), None) => u, _ => c } }
/// `to_lower()`, one for one as well.
pub fn lower(c: char) -> char { c.to_lowercase().next().unwrap_or(c) }
/// `a.nocasecmp_to(b) == 0`.
pub fn same_name(a: &str, b: &str) -> bool { a.chars().map(upper).eq(b.chars().map(upper)) }
/// `findn`: where a text stands in another one, whatever the case, counted in characters.
pub fn findn(text: &[char], wanted: &[char]) -> Option<usize> {
    let low = |c: &char| lower(*c);
    (!wanted.is_empty()).then(|| text.windows(wanted.len()).position(|w| w.iter().map(low).eq(wanted.iter().map(low)))).flatten()
}
/// The text of bytes that `get_string_from_utf8` gives back whole. It drops the mark some editors put
/// first, so bytes with that mark are not such a text.
pub fn utf8(bytes: &[u8]) -> Option<&str> { if bytes.starts_with(b"\xef\xbb\xbf") { None } else { std::str::from_utf8(bytes).ok() } }
/// Bytes as the engine makes a text of them when it does not ask: a BOM is dropped, and what is no UTF-8
/// has a mark in its place.
pub fn shown(bytes: &[u8]) -> String { String::from_utf8_lossy(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes)).into_owned() }
/// `sha256_text()`.
pub fn sha256(s: &str) -> String { js::sha256(s) }
/// A field of a dictionary as text, or nothing.
pub fn text<'a>(row: &'a Value, key: &str) -> &'a str { row.get(key).and_then(Value::as_str).unwrap_or("") }
pub fn map(v: &Value) -> &Map<String, Value> {
    static NONE: std::sync::OnceLock<Map<String, Value>> = std::sync::OnceLock::new();
    v.as_object().unwrap_or_else(|| NONE.get_or_init(Map::new))
}

/// `sort_custom`: the engine's introsort. Equal rows keep their order only in a list of up to sixteen.
/// Its heap sort for a list that defeats the pivot is not ported; such a list is sorted stably.
pub fn sort<T: Clone>(l: &mut [T], less: impl Fn(&T, &T) -> bool) {
    const SMALL: usize = 16;
    fn insert<T: Clone>(l: &mut [T], from: usize, to: usize, less: &impl Fn(&T, &T) -> bool) {
        for i in from + 1..to {
            let mut at = i;
            while at > from && less(&l[at], &l[at - 1]) { l.swap(at, at - 1); at -= 1; }
        }
    }
    fn part<T: Clone>(l: &mut [T], first: usize, mut last: usize, mut depth: usize, less: &impl Fn(&T, &T) -> bool) -> bool {
        while last - first > SMALL {
            if depth == 0 { return false; }
            depth -= 1;
            let (a, b, c) = (&l[first], &l[first + (last - first) / 2], &l[last - 1]);
            let pivot = if less(a, b) { if less(b, c) { b } else if less(a, c) { c } else { a } } else if less(a, c) { a } else if less(b, c) { c } else { b }.clone();
            let (mut i, mut j) = (first, last);
            let cut = loop {
                while less(&l[i], &pivot) { i += 1; }
                j -= 1;
                while less(&pivot, &l[j]) { j -= 1; }
                if i >= j { break i; }
                l.swap(i, j);
                i += 1;
            };
            if !part(l, cut, last, depth, less) { return false; }
            last = cut;
        }
        true
    }
    let n = l.len();
    if n < 2 { return; }
    if !part(l, 0, n, n.ilog2() as usize * 2, &less) {
        l.sort_by(|a, b| if less(a, b) { std::cmp::Ordering::Less } else if less(b, a) { std::cmp::Ordering::Greater } else { std::cmp::Ordering::Equal });
        return;
    }
    insert(l, 0, n, &less);
}
