//! Static checks of one HTML page for the Web Studio: named rules about accessibility, about what a
//! search engine reads, and about what the page would load or run. No files and no network. Rust
//! counterpart of `src/harness/site-rules.js`, which says what the small tokenizer reads and what not.
//!
//! Page content, file names and addresses are untrusted. Every loop only moves forward, so a hostile
//! page costs time in proportion to its size. What a finding quotes is cut short and has its control
//! characters replaced. `SAYS` is the most the whole report may claim.
use crate::link;
use liminal_base::{js, json, Map, Value};
use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::LazyLock;

pub const RULES_VERSION: i64 = 2;
pub const MAX_BYTES: usize = 512 * 1024;
const MAX_FINDINGS: usize = 200;
const QUOTE: usize = 80;
const ADDRESS: usize = 120;
pub const SAYS: &str = "These are named static rules. A page that passes them is not thereby accessible, and nothing here measures contrast, keyboard use, screen readers, speed or search ranking.";

pub struct Rule { pub id: &'static str, pub group: &'static str, pub title: &'static str }
macro_rules! rules { ($($group:literal: $($id:literal $title:literal),+;)+) => { &[$($(Rule { id: $id, group: $group, title: $title }),+),+] } }
pub const RULES: &[Rule] = rules! {
    "accessibility": "html-lang" "The page names its language", "img-alt" "Images have an alt attribute", "control-label" "Form fields have a name", "button-name" "Buttons have a name", "link-name" "Links have a name", "one-h1" "One main heading",
        "heading-order" "No heading level is skipped", "duplicate-id" "No id is used twice", "aria-reference" "Every id a label or ARIA attribute names exists", "tabindex-positive" "No tabindex above 0", "viewport-zoom" "The viewport line allows zoom",
        "iframe-title" "Frames have a title", "table-headers" "Tables have header cells", "main-landmark" "One main part";
    "seo": "title" "One page title", "title-length" "A title of at most 60 characters", "meta-description" "One page description", "meta-description-length" "A description of at most 160 characters", "canonical" "At most one canonical address, given in full",
        "robots-noindex" "Search engines may list the page", "open-graph" "A title and a description for shared links", "local-links" "Local addresses point at files of the site", "fragment-target" "Links into the page have a target",
        "json-ld" "Structured data parses", "img-size" "Images give their width and height";
    "safety": "external-resource" "Nothing loads from outside the site", "script" "No scripts", "form-action" "Forms send to the site itself", "meta-refresh" "No automatic move to another address";
};
fn place(rule: &str) -> usize { RULES.iter().position(|r| r.id == rule).unwrap_or(RULES.len()) }

// The tokenizer
const RAW: &[&str] = &["script", "style", "xmp", "iframe", "noembed", "noframes"]; // text as written
const RCDATA: &[&str] = &["title", "textarea"]; // text, with character references
const VOID: &[&str] = &["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"];
/// The HTML 4 names, as runs of names from one code point up ("-" skips one). The six put in below are
/// there because they spell a quote, a tab, a line break, a colon or a slash: without them
/// "java&Tab;script&colon;" would read as harmless text.
const RUNS: &str = "22 quot|26 amp|3c lt|3e gt|152 OElig oelig|160 Scaron scaron|178 Yuml|192 fnof|2c6 circ|2dc tilde\
    |a0 nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest \
Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig \
agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml\
    |391 Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon Phi Chi Psi Omega\
    |3b1 alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega|3d1 thetasym upsih|3d6 piv\
    |2002 ensp emsp|2009 thinsp|200c zwnj zwj lrm rlm|2013 ndash mdash|2018 lsquo rsquo sbquo - ldquo rdquo bdquo - dagger Dagger bull|2026 hellip|2030 permil|2032 prime Prime|2039 lsaquo rsaquo|203e oline|2044 frasl|20ac euro\
    |2111 image|2118 weierp|211c real|2122 trade|2135 alefsym|2190 larr uarr rarr darr harr|21b5 crarr|21d0 lArr uArr rArr dArr hArr\
    |2200 forall - part exist - empty - nabla isin notin - ni|220f prod - sum minus|2217 lowast|221a radic|221d prop infin|2220 ang|2227 and or cap cup int|2234 there4|223c sim|2245 cong|2248 asymp\
    |2260 ne equiv|2264 le ge|2282 sub sup nsub - sube supe|2295 oplus - otimes|22a5 perp|22c5 sdot|2308 lceil rceil lfloor rfloor|27e8 lang rang|25ca loz|2660 spades|2663 clubs|2665 hearts diams";
static NAMED: LazyLock<HashMap<&'static str, char>> = LazyLock::new(|| {
    let mut t = HashMap::from([("apos", '\''), ("Tab", '\t'), ("NewLine", '\n'), ("colon", ':'), ("sol", '/'), ("bsol", '\\')]);
    for run in RUNS.split('|') {
        let mut names = run.split(' ');
        let start = names.next().and_then(|s| u32::from_str_radix(s, 16).ok()).unwrap_or(0);
        for (k, name) in names.enumerate().filter(|(_, n)| *n != "-") { t.extend(char::from_u32(start + k as u32).map(|c| (name, c))); }
    }
    t
});
static LONGEST: LazyLock<usize> = LazyLock::new(|| NAMED.keys().map(|n| n.len()).max().unwrap_or(0));
fn space(c: u8) -> bool { matches!(c, 32 | 9 | 10 | 12 | 13) }
/// The byte at a place, and 0 past the end.
fn at(b: &[u8], i: usize) -> u8 { b.get(i).copied().unwrap_or(0) }
fn index(b: &[u8], from: usize, c: u8) -> Option<usize> { b.get(from..)?.iter().position(|x| *x == c).map(|i| from + i) }

/// Character references: the named ones and every numeric one, with or without its ";".
fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let (mut out, mut done, mut next) = (String::new(), 0, index(b, 0, b'&'));
    while let Some(amp) = next {
        let (mut j, mut char) = (amp + 1, None);
        if at(b, j) == b'#' {
            let hex = at(b, j + 1) | 32 == b'x';
            j += if hex { 2 } else { 1 };
            let (mut code, start) = (0u32, j);
            while let Some(d) = (at(b, j) as char).to_digit(if hex { 16 } else { 10 }) { if code <= 0x10ffff { code = code * if hex { 16 } else { 10 } + d; } j += 1; }
            if j > start {
                if at(b, j) == b';' { j += 1; }
                char = Some(char::from_u32(code).filter(|c| *c != '\0').unwrap_or('\u{fffd}'));
            }
        } else {
            while j <= amp + *LONGEST && at(b, j).is_ascii_alphanumeric() { j += 1; }
            if at(b, j) == b';' { char = NAMED.get(&s[amp + 1..j]).copied(); j += 1; }
        }
        let Some(c) = char else { next = index(b, amp + 1, b'&'); continue }; // not a reference: the "&" stays as it is
        out.push_str(&s[done..amp]);
        out.push(c);
        done = j;
        next = index(b, j, b'&');
    }
    out.push_str(&s[done..]);
    out
}

enum Kind { Text(String), Comment(String), Doctype(String), End(String), Start { name: String, attrs: Map<String, Value>, closed: bool } }
struct Token { kind: Kind, line: usize, from: usize, to: usize }
/// A search that is asked for later and later places, and never looks at the same text twice.
struct Finder<'a> { text: &'a str, mark: &'static str, last: Option<Option<usize>> }
impl Finder<'_> {
    fn at(&mut self, from: usize) -> Option<usize> {
        match self.last { Some(None) => None, Some(Some(l)) if l >= from => Some(l), _ => { let l = self.text.get(from..).and_then(|t| t.find(self.mark)).map(|i| from + i); self.last = Some(l); l } }
    }
}
/// Line numbers for places that are asked for in order.
struct Liner<'a> { text: &'a [u8], line: usize, counted: usize }
impl<'a> Liner<'a> {
    fn new(text: &'a str) -> Self { Self { text: text.as_bytes(), line: 1, counted: 0 } }
    fn at(&mut self, at: usize) -> usize { if at > self.counted { self.line += self.text[self.counted..at].iter().filter(|c| **c == b'\n').count(); self.counted = at; } self.line }
}
struct Scan<'a> { html: &'a str, b: &'a [u8], xml: bool, tokens: Vec<Token>, lines: Liner<'a>, /** The last tag ran into the end of the text before its ">". */ split: bool }
fn scan(html: &str, xml: bool) -> (Vec<Token>, bool) {
    let mut s = Scan { html, b: html.as_bytes(), xml, tokens: Vec::new(), lines: Liner::new(html), split: false };
    s.run();
    (s.tokens, s.split)
}
impl Scan<'_> {
    fn put(&mut self, kind: Kind, from: usize, to: usize) { let line = self.lines.at(from); self.tokens.push(Token { kind, line, from, to }); }
    fn text(&mut self, a: usize, b: usize, raw: bool) { if b > a { let t = &self.html[a..b]; self.put(Kind::Text(if raw { t.into() } else { decode(t) }), a, b); } }
    fn comment(&mut self, lt: usize, a: usize, b: usize, next: usize) -> usize { self.put(Kind::Comment(self.html[a..b].into()), lt, next); next }
    /// Markup a browser treats as a comment: everything up to the next ">".
    fn bogus(&mut self, lt: usize, a: usize) -> usize { let n = self.b.len(); match index(self.b, a, b'>') { Some(gt) => self.comment(lt, a, gt, gt + 1), None => self.comment(lt, a.min(n), n, n) } }
    fn tag(&mut self, lt: usize, start: usize, end: bool) -> usize {
        let (b, n) = (self.b, self.b.len());
        let skip = |mut j: usize, stop: &dyn Fn(u8) -> bool| { while j < n && !stop(b[j]) { j += 1; } j };
        let spaces = |j: usize| skip(j, &|c| !space(c));
        let mut j = skip(start, &|c| space(c) || c == b'/' || c == b'>');
        let name = self.html[start..j].to_ascii_lowercase();
        let (mut attrs, mut closed) = (Map::new(), false);
        loop {
            while j < n { if b[j] == b'/' { closed = at(b, j + 1) == b'>'; } else if !space(b[j]) { break; } j += 1; }
            if j >= n { self.split = true; break; }
            if b[j] == b'>' { j += 1; break; }
            let a = j; // a first "=" belongs to the name
            j = skip(j + 1, &|c| space(c) || matches!(c, b'/' | b'>' | b'='));
            let key = self.html[a..j].to_ascii_lowercase();
            j = spaces(j);
            let mut value = "";
            if at(b, j) == b'=' {
                j = spaces(j + 1);
                let q = at(b, j);
                if q == b'"' || q == b'\'' {
                    let close = index(b, j + 1, q);
                    value = &self.html[j + 1..close.unwrap_or(n)];
                    j = close.map_or(n, |c| c + 1);
                } else {
                    let from = j;
                    j = skip(j, &|c| space(c) || c == b'>');
                    value = &self.html[from..j];
                }
            }
            if !end && !attrs.contains_key(&key) { attrs.insert(key, decode(value).into()); }
        }
        let text = RAW.contains(&&*name) || RCDATA.contains(&&*name);
        let ends = end || !text || self.xml && closed; // in an XML file "/>" ends any element
        self.put(if end { Kind::End(name.clone()) } else { Kind::Start { name: name.clone(), attrs, closed } }, lt, j);
        if ends { return j; }
        // Everything up to this element's own end tag is its text, whatever it looks like.
        let mut e = j;
        loop {
            match self.html[e..].find("</") { Some(i) => e += i, None => { e = n; break; } }
            let after = e + 2 + name.len();
            if b.get(e + 2..after).is_some_and(|t| t.eq_ignore_ascii_case(name.as_bytes())) && (after >= n || space(b[after]) || b[after] == b'/' || b[after] == b'>') { break; }
            e += 2;
        }
        self.text(j, e, RAW.contains(&&*name));
        e
    }
    fn run(&mut self) {
        let (b, n) = (self.b, self.b.len());
        let (mut ends, mut ends_bang) = (Finder { text: self.html, mark: "-->", last: None }, Finder { text: self.html, mark: "--!>", last: None });
        let (mut i, mut loose) = (0, 0); // loose: where the text not yet put out starts
        while let Some(lt) = index(b, i, b'<') {
            let (c, d) = (at(b, lt + 1), at(b, lt + 2));
            if !(c.is_ascii_alphabetic() || c == b'!' || c == b'?' || c == b'/' && lt + 2 < n) { i = lt + 1; continue; } // a "<" by itself is text
            self.text(loose, lt, false);
            i = if c.is_ascii_alphabetic() { self.tag(lt, lt + 1, false) }
            else if c == b'/' { if d.is_ascii_alphabetic() { self.tag(lt, lt + 2, true) } else if d == b'>' { lt + 3 } else { self.bogus(lt, lt + 2) } }
            else if c == b'?' { self.bogus(lt, lt + 1) }
            else if b[lt + 2..].starts_with(b"--") {
                let a = lt + 4;
                if at(b, a) == b'>' { self.comment(lt, a, a, a + 1) }
                else if b[a..].starts_with(b"->") { self.comment(lt, a, a, a + 2) }
                else { match (ends.at(a), ends_bang.at(a)) {
                    (None, None) => self.comment(lt, a, n, n),
                    (Some(e), bang) if bang.is_none_or(|x| e < x) => self.comment(lt, a, e, e + 3),
                    (_, bang) => { let e = bang.unwrap_or(n); self.comment(lt, a, e, e + 4) }
                } }
            } else if b.get(lt + 2..lt + 9).is_some_and(|t| t.eq_ignore_ascii_case(b"doctype")) {
                let gt = index(b, lt + 9, b'>');
                let to = gt.map_or(n, |g| g + 1);
                self.put(Kind::Doctype(js::trim(&self.html[lt + 9..gt.unwrap_or(n)]).into()), lt, to);
                to
            } else { self.bogus(lt, lt + 2) };
            loose = i;
        }
        self.text(loose, n, false);
    }
}
/// The page as tags, text and comments.
pub fn tokenize(html: &str) -> Value {
    scan(html, false).0.into_iter().map(|t| match t.kind {
        Kind::Text(x) => json!({ "type": "text", "text": x, "line": t.line }), Kind::Comment(x) => json!({ "type": "comment", "text": x, "line": t.line }), Kind::Doctype(x) => json!({ "type": "doctype", "text": x, "line": t.line }),
        Kind::End(name) => json!({ "type": "end", "name": name, "line": t.line }), Kind::Start { name, attrs, closed } => json!({ "type": "start", "name": name, "attrs": attrs, "selfClosing": closed, "line": t.line }),
    }).collect()
}

// What the rules read
/// Control characters, and the ones that reorder text.
fn unsafe_mark(c: char) -> bool { c < ' ' || matches!(c, '\u{7f}'..='\u{9f}' | '\u{61c}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}') }
/// Text from the page, fit to stand in a sentence: cut, and with nothing that moves the cursor.
fn plain(s: &str, max: usize) -> String {
    let t = js::head(s, max * 2).replace(unsafe_mark, " ");
    if js::len(&t) <= max { t } else { format!("{}…", js::head(&t, max - 1)) }
}
/// The longest start of the page that fits `MAX_BYTES`.
fn first_bytes(s: &str) -> &str { let mut n = s.len().min(MAX_BYTES); while !s.is_char_boundary(n) { n -= 1; } &s[..n] }
/// An address as a browser takes it: tabs and line breaks dropped, spaces and control characters around
/// it trimmed.
fn tidy(v: &str) -> String { v.replace(['\t', '\n', '\r'], "").trim_matches(|c| c <= ' ').into() }
fn scheme(a: &str) -> Option<&str> { let (s, _) = a.split_once(':')?; (s.starts_with(|c: char| c.is_ascii_alphabetic()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"+.-".contains(&b))).then_some(s) }
/// A browser reads a backslash here as a slash.
fn other_host(a: &str) -> bool { a.len() > 1 && a.bytes().take(2).all(|b| b == b'/' || b == b'\\') }
fn outside(a: &str) -> bool { scheme(a).is_some_and(|s| s.eq_ignore_ascii_case("http") || s.eq_ignore_ascii_case("https")) || other_host(a) }
fn scripted(v: &str) -> bool { tidy(v).get(..11).is_some_and(|s| s.eq_ignore_ascii_case("javascript:")) }
const SCRIPT_ADDRESSES: &[&str] = &["href", "src", "xlink:href", "action", "formaction", "data"];
fn words(v: &str) -> impl Iterator<Item = &str> { v.split(js::is_space).filter(|w| !w.is_empty()) }
fn first_part(t: &str) -> String { js::trim(t.split(';').next().unwrap_or("")).to_lowercase() }
fn ld_json(t: &str) -> bool { first_part(t) == "application/ld+json" }
/// JavaScript's `decodeURIComponent`; nothing where it throws.
pub(crate) fn decode_uri(s: &str) -> Option<String> {
    let (b, mut out, mut i) = (s.as_bytes(), Vec::with_capacity(s.len()), 0);
    let escape = |i: usize| s.get(i + 1..i + 3).filter(|h| b[i] == b'%' && h.bytes().all(|c| c.is_ascii_hexdigit())).and_then(|h| u8::from_str_radix(h, 16).ok());
    while i < b.len() {
        if b[i] != b'%' { out.push(b[i]); i += 1; continue; }
        let first = escape(i)?;
        let n = match first.leading_ones() { 0 => 1, k @ 2..=4 => k as usize, _ => return None };
        let from = out.len();
        for k in 0..n { out.push(if i + 3 * k < b.len() { escape(i + 3 * k)? } else { return None }); }
        std::str::from_utf8(&out[from..]).ok()?;
        i += 3 * n;
    }
    String::from_utf8(out).ok()
}
enum Spot { Bad(bool), At { path: String, exact: bool } }
/// Where a local address leads inside the site. Nothing: not a local address, or this page itself.
/// `Bad` says whether a % escape is malformed; otherwise the address leaves the site.
fn locate(addr: &str, folder: &[&str]) -> Option<Spot> {
    if scheme(addr).is_some() || other_host(addr) { return None; }
    let p = addr.split('#').next().unwrap_or("");
    let p = p.split('?').next().unwrap_or("");
    if p.is_empty() { return None; }
    // Decoded once and as a whole, as the preview does before it looks for the file.
    let Some(p) = decode_uri(&p.replace('\\', "/")) else { return Some(Spot::Bad(true)) };
    let mut segments: Vec<&str> = if p.starts_with('/') { Vec::new() } else { folder.to_vec() };
    let mut last = "";
    for part in p.split('/') { last = part; match part { "" | "." => {} ".." => { if segments.pop().is_none() { return Some(Spot::Bad(false)); } } _ => segments.push(part) } }
    let path = segments.join("/");
    Some(if matches!(last, "" | "." | "..") { Spot::At { path: if path.is_empty() { "index.html".into() } else { path + "/index.html" }, exact: true } } else { Spot::At { path, exact: false } })
}
/// The files of the site, and the page or file that is read. A folder is known by a file under it.
struct Site<'a> { all: BTreeSet<&'a str>, folder: Vec<&'a str> }
impl<'a> Site<'a> {
    fn new(files: &'a [String], page: &'a str) -> Self {
        let mut folder: Vec<&str> = page.split('/').collect();
        folder.pop();
        folder.retain(|s| !s.is_empty() && *s != ".");
        Self { all: files.iter().map(String::as_str).chain([page]).collect(), folder }
    }
    fn is_folder(&self, p: &str) -> bool { let under = format!("{p}/"); self.all.range(&*under..).next().is_some_and(|f| f.starts_with(&under)) }
    /// The file a local address lands on: a folder of the site stands for its index.html.
    fn landing(&self, path: String, exact: bool) -> String { if exact || self.all.contains(&*path) || !self.is_folder(&path) { path } else { path + "/index.html" } }
    /// What is wrong with a local address, as a sentence. Nothing: it leads to a file of the site.
    fn missing(&self, value: &str, shown: &dyn Fn() -> String) -> Option<String> {
        match locate(&tidy(value), &self.folder)? {
            Spot::Bad(true) => Some(format!("An address has a malformed % escape: {}.", shown())),
            Spot::Bad(false) => Some(format!("An address points outside the site folder: {}.", shown())),
            Spot::At { path, exact } => { let p = self.landing(path, exact); (!self.all.contains(&*p)).then(|| format!("An address points at a file that is not in the site ({}): {}.", plain(&p, QUOTE), shown())) }
        }
    }
}

struct Finding { rule: &'static str, line: usize, text: String }
/// Findings in the order of the page, each with its group, and no more than `MAX_FINDINGS` of them.
fn listed(mut found: Vec<Finding>) -> Value {
    found.sort_by_key(|f| (f.line, place(f.rule)));
    found.into_iter().take(MAX_FINDINGS).map(|f| json!({ "rule": f.rule, "group": RULES[place(f.rule)].group, "line": f.line, "text": f.text })).collect()
}
/// The candidates of a srcset: an address, then what follows it up to the next comma.
fn candidates(s: &str) -> Vec<&str> {
    let (b, mut out, mut i) = (s.as_bytes(), Vec::new(), 0);
    let n = b.len();
    while i < n {
        while i < n && (space(b[i]) || b[i] == b',') { i += 1; }
        let a = i;
        while i < n && !space(b[i]) { i += 1; }
        let mut e = i;
        if e > a && b[e - 1] == b',' { while e > a && b[e - 1] == b',' { e -= 1; } }
        else { let mut depth = 0; while i < n { match b[i] { b'(' => depth += 1, b')' if depth > 0 => depth -= 1, b',' if depth == 0 => break, _ => {} } i += 1; } }
        if e > a { out.push(&s[a..e]); }
    }
    out
}
/// The address that starts at `j` in a style rule: a quoted one up to its quote, a bare one up to a
/// space, a bracket or a semicolon. With whether its end was found, and where that is.
fn css_address(css: &str, mut j: usize) -> (&str, bool, usize) {
    let b = css.as_bytes();
    let skip = |mut j: usize| { while j < b.len() && b[j] <= 32 { j += 1; } j };
    j = skip(j);
    let q = at(b, j);
    let quoted = q == b'"' || q == b'\'';
    if quoted { j = skip(j + 1); }
    let rest = js::head(&css[j..], 2 * ADDRESS);
    let stop = quoted.then(|| rest.find(q as char)).flatten().or_else(|| rest.find(|c| matches!(c, '"' | '\'' | ')' | ';') || js::is_space(c)));
    let addr = &rest[..stop.unwrap_or(rest.len())];
    (addr, stop.is_some(), j + addr.len() + usize::from(quoted && stop.is_some()))
}
/// The addresses a style rule names, in their order: url(…), @import "…", and the strings of an
/// image-set(…), which -webkit-image-set(…) ends in: the address, where it was found, whether whole.
fn css_addresses(css: &str, mut each: impl FnMut(&str, usize, bool)) {
    let b = css.as_bytes();
    let is = |i: usize, w: &[u8]| b.get(i..i + w.len()).is_some_and(|t| t.eq_ignore_ascii_case(w));
    let mut i = 0;
    while i < b.len() {
        if is(i, b"image-set(") {
            // Read to the bracket that closes the image-set, so that no part of it is read twice.
            let (mut j, mut depth) = (i + 10, 1);
            while j < b.len() && depth > 0 {
                let c = b[j];
                let url = c == b'(' && is(j - 3, b"url");
                if c == b'(' { depth += 1; } else if c == b')' { depth -= 1; }
                if url || c == b'"' || c == b'\'' { let (a, whole, end) = css_address(css, if url { j + 1 } else { j }); each(a, if url { j - 3 } else { j }, whole); j = end.max(j + 1); } else { j += 1; }
            }
            i = j;
        } else if is(i, b"url(") { let (a, whole, _) = css_address(css, i + 4); each(a, i, whole); i += 4; }
        else if is(i, b"@import") {
            let mut j = i + 7;
            while j < b.len() && b[j] <= 32 { j += 1; }
            if matches!(at(b, j), b'"' | b'\'') { let (a, whole, _) = css_address(css, j); each(a, i, whole); } // @import url(…): the url( is found by itself
            i += 7;
        } else { i += 1; }
    }
}

const HEAD: &[&str] = &["html", "head", "title", "meta", "link", "style", "script", "base", "template", "noscript"];
/// The attributes that make a browser fetch a file, and what a finding calls that file.
fn fetches(name: &str) -> &'static [(&'static str, &'static str)] {
    match name {
        "img" => &[("src", "An image")], "script" => &[("src", "A script")], "iframe" => &[("src", "A frame")], "source" => &[("src", "A media source")],
        "video" => &[("src", "A video"), ("poster", "A video poster")], "audio" => &[("src", "A sound")], "track" => &[("src", "A text track")],
        "embed" => &[("src", "An embedded object")], "object" => &[("data", "An embedded object")], "input" => &[("src", "An image button")],
        "image" | "use" | "feimage" => &[("href", "A part of an SVG picture"), ("xlink:href", "A part of an SVG picture")],
        _ => &[],
    }
}
const DATA_SCRIPTS: &[&str] = &["application/json", "text/plain", "text/template", "text/x-template", "text/html"]; // a browser runs none of these
const MAX_FRAMES: usize = 20; // how many frames with a document of their own get a sentence each
const LOADING_RELS: &[&str] = &["stylesheet", "icon", "preload", "modulepreload", "manifest", "prefetch"];
const SCRIPT_TEXT: &str = "This page has a script. The preview draws pages with scripts off, so what the script changes is not in the picture.";
fn load_text(what: &str, addr: &str) -> String { format!("{what} would load from outside the site ({}). The preview does not load it, and a visitor's browser would.", plain(addr, ADDRESS)) }
/// What JavaScript's `parseFloat` reads at the start of a text.
fn parse_float(s: &str) -> Option<f64> {
    let b = s.as_bytes();
    let digits = |mut i: usize| { while at(b, i).is_ascii_digit() { i += 1; } i };
    let start = usize::from(matches!(at(b, 0), b'+' | b'-'));
    let mut end = digits(start);
    let mut any = end > start;
    if at(b, end) == b'.' { let e = digits(end + 1); if e > end + 1 || any { any |= e > end + 1; end = e; } }
    if !any { return None; }
    if at(b, end) | 32 == b'e' { let sign = usize::from(matches!(at(b, end + 1), b'+' | b'-')); let e = digits(end + 1 + sign); if e > end + 1 + sign { end = e; } }
    s[..end].parse().ok()
}

/// One open element.
#[derive(Default)]
struct Open { name: String, k: usize, line: usize, table: bool, th: bool, wants: &'static str, named: usize, title: bool, head: bool, ld: bool, text: String }
struct Page<'a> {
    source: &'a str, spans: Vec<(usize, usize)>, found: Vec<Finding>, limits: Vec<String>, stack: Vec<Open>, open: HashMap<String, usize>, tables: Vec<usize>, titles: Vec<Open>,
    /// Goes up with each text and each image that has alt text: a link compares it at its two ends.
    named: usize,
}
impl Page<'_> {
    fn add(&mut self, rule: &'static str, line: usize, text: impl Into<String>) { self.found.push(Finding { rule, line, text: text.into() }); }
    fn quote(&self, k: usize) -> String { let (a, b) = self.spans[k]; plain(&self.source[a..b], QUOTE) }
    fn loads(&mut self, line: usize, what: &str, value: &str) { let a = tidy(value); if outside(&a) { self.add("external-resource", line, load_text(what, &a)); } }
    fn local(&mut self, site: &Site<'_>, k: usize, line: usize, value: &str) { if let Some(t) = site.missing(value, &|| self.quote(k)) { self.add("local-links", line, t); } }
    fn close(&mut self, f: Open) {
        let q = |p: &Self| p.quote(f.k);
        if f.table && !f.th { let t = format!("A table has no header cells: {}.", q(self)); self.add("table-headers", f.line, t); }
        if f.wants == "link-name" && self.named == f.named { let t = format!("A link has no text, aria-label or title: {}.", q(self)); self.add("link-name", f.line, t); }
        if f.wants == "button-name" && self.named == f.named { let t = format!("A button has no text, aria-label or title: {}.", q(self)); self.add("button-name", f.line, t); }
        if f.ld && js::parse(&f.text).is_none() { let t = format!("A JSON-LD block does not parse as JSON: {}.", q(self)); self.add("json-ld", f.line, t); }
        if f.title { self.titles.push(f); }
    }
    fn pop(&mut self) -> Option<String> {
        let f = self.stack.pop()?;
        if self.tables.last() == Some(&self.stack.len()) { self.tables.pop(); }
        if let Some(n) = self.open.get_mut(&f.name) { *n -= 1; }
        let name = f.name.clone();
        self.close(f);
        Some(name)
    }
    fn is_open(&self, name: &str) -> bool { self.open.get(name).is_some_and(|n| *n > 0) }
    fn shut(&mut self, name: &str) { if self.is_open(name) { while self.pop().is_some_and(|n| n != name) {} } }
}

/// Checks one page of a site whose files are `files`.
pub fn check(html: &str, page: &str, files: &[String]) -> Value {
    let page = if page.is_empty() { "index.html" } else { page };
    let source = first_bytes(html);
    let cut = source.len() < html.len();
    let (mut tokens, split) = scan(source, false);
    if cut && split { tokens.pop(); } // a tag the cut went through says nothing about the page
    let site = Site::new(files, page);
    let here = site.folder.iter().copied().chain(page.rsplit('/').next()).collect::<Vec<_>>().join("/");
    let mut p = Page { source, spans: tokens.iter().map(|t| (t.from, t.to)).collect(), found: Vec::new(), limits: Vec::new(), stack: Vec::new(), open: HashMap::new(), tables: Vec::new(), titles: Vec::new(), named: 0 };
    if cut { p.limits.push(format!("Only the first {} KB of this page were read, so make the page smaller to have all of it checked.", MAX_BYTES / 1024)); }

    let (mut ids, mut anchors, mut labelled) = (HashSet::<String>::new(), HashSet::<String>::new(), HashSet::<String>::new());
    let (mut refs, mut jumps, mut fields) = (Vec::<(usize, usize, &str, String)>::new(), Vec::<(usize, usize, String)>::new(), Vec::<(usize, usize, Option<String>)>::new()); // judged at the end, when every id is known
    let (mut descriptions, mut og) = (Vec::<(usize, usize, String)>::new(), HashSet::<String>::new());
    let (mut in_head, mut html_seen, mut based) = (true, false, false);
    let (mut h1, mut level, mut mains, mut viewports, mut canonicals, mut frames) = (0, 0, 0, 0, 0, 0);

    for (k, t) in tokens.into_iter().enumerate() {
        let line = t.line;
        let (name, attrs, closed) = match t.kind {
            Kind::Text(text) => {
                let top = p.stack.last().map_or(String::new(), |f| f.name.clone());
                if top == "style" {
                    let mut rows = Liner::new(&text);
                    css_addresses(&text, |a, hit, _| if outside(a) { let row = line + rows.at(hit) - 1; p.found.push(Finding { rule: "external-resource", line: row, text: load_text("A style rule", a) }); });
                }
                if !RAW.contains(&&*top) && !js::trim(&text).is_empty() { p.named += 1; if !RCDATA.contains(&&*top) { in_head = false; } }
                if let Some(f) = p.stack.last_mut().filter(|f| f.title || f.ld) { f.text = text; }
                continue;
            }
            // Not after </head>: a browser still puts a title that follows it into the head.
            Kind::End(name) => { if name == "body" || name == "html" { in_head = false; } p.shut(&name); continue; }
            Kind::Start { name, attrs, closed } => (name, attrs, closed),
            _ => continue,
        };
        let val = |key: &str| attrs.get(key).and_then(Value::as_str);
        let said = |key: &str| js::trim(val(key).unwrap_or(""));
        let foreign = p.is_open("svg") || p.is_open("math");
        let mut f = Open { name: name.clone(), k, line, ..Open::default() };
        if in_head && !HEAD.contains(&&*name) { in_head = false; }

        if name == "html" && !html_seen {
            html_seen = true;
            if said("lang").is_empty() { let t = format!("The html element has no lang attribute: {}.", p.quote(k)); p.add("html-lang", line, t); }
        }
        let id = val("id").filter(|i| !i.is_empty());
        if let Some(i) = id { if !ids.insert(i.into()) { let t = format!("The id \"{}\" is used more than once: {}.", plain(i, 40), p.quote(k)); p.add("duplicate-id", line, t); } }
        for key in ["aria-labelledby", "aria-describedby", "aria-controls"] { refs.extend(words(said(key)).map(|r| (k, line, key, r.to_owned()))); }
        let index = said("tabindex");
        if index.strip_prefix('+').unwrap_or(index).bytes().take_while(u8::is_ascii_digit).any(|b| b != b'0') { let t = format!("An element has a tabindex above 0: {}.", p.quote(k)); p.add("tabindex-positive", line, t); }
        let role = said("role").to_lowercase();
        if name == "main" || words(&role).any(|r| r == "main") {
            mains += 1;
            if mains > 1 { let t = format!("The page has more than one main part: {}.", p.quote(k)); p.add("main-landmark", line, t); }
        }
        let href = val("href");
        let jump = tidy(href.unwrap_or(""));
        match jump.find('#') {
            Some(0) if jump.len() > 1 => jumps.push((k, line, jump[1..].into())),
            // The page's own file before the "#" is the same jump, written the long way.
            Some(h) if h > 0 && h + 1 < jump.len() && (name == "a" || name == "area") => if let Some(Spot::At { path, exact }) = locate(&jump, &site.folder) { if site.landing(path, exact) == here { jumps.push((k, line, jump[h + 1..].into())); } },
            _ => {}
        }

        let kind = if name == "script" { first_part(said("type")) } else { String::new() };
        let handled = attrs.keys().any(|a| a.starts_with("on")) || SCRIPT_ADDRESSES.iter().any(|a| scripted(val(a).unwrap_or("")));
        if DATA_SCRIPTS.contains(&&*kind) && !handled { p.add("script", line, format!("This page has a script element that holds data (type {kind}). A browser does not run it, but check that it is what you mean.")); }
        else if handled || name == "script" && !ld_json(said("type")) { p.add("script", line, SCRIPT_TEXT); }
        css_addresses(val("style").unwrap_or(""), |a, _, _| if outside(a) { p.found.push(Finding { rule: "external-resource", line, text: load_text("A style rule", a) }); });
        for (key, what) in fetches(&name) {
            let Some(v) = val(key).filter(|_| name != "input" || said("type").to_lowercase() == "image") else { continue };
            p.loads(line, what, v);
            p.local(&site, k, line, v);
        }
        if let Some(v) = val("background") { p.loads(line, "A background image", v); p.local(&site, k, line, v); }
        if let Some(v) = href.filter(|_| matches!(&*name, "a" | "area" | "link")) { p.local(&site, k, line, v); }
        if name == "img" || name == "source" { for one in candidates(val("srcset").unwrap_or("")) { p.loads(line, if name == "img" { "An image" } else { "A media source" }, one); p.local(&site, k, line, one); } }
        let action = tidy(val(if name == "form" { "action" } else { "formaction" }).unwrap_or(""));
        if (scheme(&action).is_some() || other_host(&action)) && !scripted(&action) { p.add("form-action", line, format!("This form sends what is typed to {}.", plain(&link::form_host(&action), ADDRESS))); }
        else if !action.is_empty() { p.local(&site, k, line, &action); }
        // A frame with a document of its own: that document is not part of what was read.
        let framed = match &*name { "iframe" | "embed" => val("src"), "object" => val("data"), _ => None }.unwrap_or("");
        if name == "iframe" && val("srcdoc").is_some() || tidy(framed).get(..5).is_some_and(|s| s.eq_ignore_ascii_case("data:")) {
            frames += 1;
            if frames <= MAX_FRAMES { p.limits.push(format!("A frame on line {line} carries its own document, which was not read.")); }
        }

        let label = !(said("aria-label").is_empty() && said("title").is_empty());
        let unnamed = !label && said("aria-labelledby").is_empty();
        let input = said("type").to_lowercase();
        if (name == "select" || name == "textarea" || name == "input" && !matches!(&*input, "hidden" | "submit" | "reset" | "button" | "image")) && !p.is_open("label") && unnamed { fields.push((k, line, id.map(Into::into))); }

        match &*name {
            "img" => {
                if val("alt").is_none() { let t = format!("An image has no alt attribute: {}.", p.quote(k)); p.add("img-alt", line, t); }
                if !said("alt").is_empty() { p.named += 1; }
                if !["width", "height"].iter().all(|d| !said(d).is_empty() && said(d).bytes().all(|b| b.is_ascii_digit())) { let t = format!("An image has no width and height given as whole numbers: {}.", p.quote(k)); p.add("img-size", line, t); }
            }
            "area" => if val("alt").is_none() { let t = format!("An area of an image map has no alt attribute: {}.", p.quote(k)); p.add("img-alt", line, t); },
            "input" => {
                if input == "image" && val("alt").is_none() { let t = format!("An image button has no alt attribute: {}.", p.quote(k)); p.add("img-alt", line, t); }
                if input == "button" && said("value").is_empty() && said("aria-label").is_empty() { let t = format!("A button has no value or aria-label: {}.", p.quote(k)); p.add("button-name", line, t); }
            }
            "button" => if unnamed { f.wants = "button-name"; },
            "a" => {
                if let Some(n) = val("name").filter(|n| !n.is_empty()) { anchors.insert(n.into()); }
                if href.is_some() && unnamed { f.wants = "link-name"; }
            }
            "label" => if !said("for").is_empty() { labelled.insert(said("for").into()); refs.push((k, line, "for", said("for").into())); },
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                let now = i32::from(name.as_bytes()[1] - b'0');
                if now == 1 { h1 += 1; if h1 > 1 { let t = format!("The page has more than one h1 heading: {}.", p.quote(k)); p.add("one-h1", line, t); } }
                if level > 0 && now > level + 1 { let t = format!("A heading jumps from level {level} to level {now}: {}.", p.quote(k)); p.add("heading-order", line, t); }
                level = now;
            }
            "iframe" => if said("title").is_empty() { let t = format!("A frame has no title: {}.", p.quote(k)); p.add("iframe-title", line, t); },
            "table" => f.table = !words(&role).any(|r| r == "presentation" || r == "none"),
            "th" => if let Some(i) = p.tables.last() { p.stack[*i].th = true; },
            // An SVG picture has a title of its own, which is not the page's.
            "title" => if !foreign { f.title = true; f.head = in_head; },
            "script" => f.ld = ld_json(said("type")),
            "base" => based = based || href.is_some(),
            "link" => {
                let rel = said("rel").to_lowercase();
                let rels: Vec<&str> = words(&rel).collect();
                if rels.iter().any(|r| LOADING_RELS.contains(r)) { p.loads(line, "A linked file", href.unwrap_or("")); }
                else if rels.iter().any(|r| *r == "dns-prefetch" || *r == "preconnect") && outside(&jump) {
                    p.add("external-resource", line, format!("A link element names another host ({}). The preview does not contact it, and a visitor's browser would ask for that name or connect to it.", plain(&jump, ADDRESS)));
                }
                if rels.contains(&"canonical") {
                    canonicals += 1;
                    if canonicals > 1 { let t = format!("The page has more than one canonical address: {}.", p.quote(k)); p.add("canonical", line, t); }
                    let full = scheme(&jump).filter(|s| s.eq_ignore_ascii_case("http") || s.eq_ignore_ascii_case("https")).and_then(|s| jump[s.len() + 1..].strip_prefix("//")).is_some_and(|r| !r.is_empty() && !r.starts_with(['/', '\\']));
                    if !full { let t = format!("The canonical address is not a full http or https address: {}.", p.quote(k)); p.add("canonical", line, t); }
                }
            }
            "meta" => {
                let (kind, property, content) = (said("name").to_lowercase(), said("property").to_lowercase(), val("content").unwrap_or(""));
                if said("http-equiv").to_lowercase() == "refresh" { p.add("meta-refresh", line, "This page asks the browser to load another address by itself."); }
                if matches!(&*kind, "robots" | "googlebot" | "bingbot") { if let Some(r) = content.split(',').map(|t| js::trim(t).to_lowercase()).find(|t| t == "noindex" || t == "none") { p.add("robots-noindex", line, format!("This page asks search engines not to list it ({r}). Keep that only if you mean it.")); } }
                if kind == "description" { descriptions.push((k, line, content.into())); }
                if property == "og:title" || property == "og:description" {
                    if js::trim(content).is_empty() { let t = format!("The {property} meta element has no content: {}.", p.quote(k)); p.add("open-graph", line, t); }
                    og.insert(property);
                }
                if kind == "viewport" {
                    viewports += 1;
                    let set = content.replace(js::is_space, "").to_lowercase();
                    if set.contains("user-scalable=no") || set.contains("user-scalable=0") || set.find("maximum-scale=").and_then(|m| parse_float(js::head(&set[m + 14..], 26))).is_some_and(|n| n < 2.0) {
                        let t = format!("The viewport line keeps people from zooming in: {}.", p.quote(k)); p.add("viewport-zoom", line, t);
                    }
                }
            }
            _ => {}
        }

        // A label on something inside a link or a button names that link or button, and not itself.
        if label { p.named += 1; }
        f.named = p.named;
        // A browser takes "/>" as the end only inside SVG and MathML.
        if VOID.contains(&&*name) || closed && (foreign || name == "svg" || name == "math") { p.close(f); continue; }
        if name == "table" { p.tables.push(p.stack.len()); }
        p.stack.push(f);
        *p.open.entry(name).or_default() += 1;
    }
    // What the page never closed. Of a cut page, the part that was not read may close it.
    if !cut { while p.pop().is_some() {} }
    if frames > MAX_FRAMES { p.limits.push(format!("{} more frames carry their own documents, which were not read.", frames - MAX_FRAMES)); }

    // Of a cut page, the id that a reference names, and what the page lacks, may be in the part that was not read.
    if cut { refs.clear(); jumps.clear(); }
    for (k, line, key, r) in refs.into_iter().filter(|r| !ids.contains(&r.3)) {
        let t = format!("{} names the id \"{}\", and no element has that id: {}.", if key == "for" { "A label".into() } else { format!("An {key} attribute") }, plain(&r, 40), p.quote(k));
        p.add("aria-reference", line, t);
    }
    let mut targets: HashMap<String, bool> = HashMap::new(); // one lookup for each target, however many links name it
    for (k, line, to) in jumps {
        // A browser scrolls to the top for "#top" when nothing has that id.
        let there = *targets.entry(to.clone()).or_insert_with(|| to.to_lowercase() == "top" || [Some(to.clone()), decode_uri(&to)].iter().flatten().any(|i| ids.contains(i) || anchors.contains(i)));
        if !there { let t = format!("A link points at \"#{}\", and nothing on the page has that id: {}.", plain(&to, 40), p.quote(k)); p.add("fragment-target", line, t); }
    }
    for (k, line, id) in fields { if !id.is_some_and(|i| cut || labelled.contains(&i)) { let t = format!("A form field has no label, aria-label or title: {}.", p.quote(k)); p.add("control-label", line, t); } }

    let titles = std::mem::take(&mut p.titles);
    let lacks = |p: &mut Page<'_>, yes: bool, rule: &'static str, text: &str| if yes && !cut { p.add(rule, 1, text); };
    lacks(&mut p, !html_seen, "html-lang", "The page has no html element, so it does not name its language.");
    lacks(&mut p, h1 == 0, "one-h1", "The page has no h1 heading.");
    lacks(&mut p, mains == 0, "main-landmark", "The page has no main part.");
    lacks(&mut p, viewports == 0, "viewport-zoom", "The page has no viewport line, so phones draw it zoomed out.");
    lacks(&mut p, titles.is_empty(), "title", "The page has no title in its head.");
    for x in titles.iter().filter(|x| !x.head) { let t = format!("A title is outside the head: {}.", p.quote(x.k)); p.add("title", x.line, t); }
    let heads: Vec<&Open> = titles.iter().filter(|x| x.head).collect();
    for x in heads.iter().skip(1) { let t = format!("The page has more than one title: {}.", p.quote(x.k)); p.add("title", x.line, t); }
    if let Some(x) = heads.first() {
        let n = words(&x.text).collect::<Vec<_>>().join(" ").chars().count();
        if n == 0 { let t = format!("The page title is empty: {}.", p.quote(x.k)); p.add("title", x.line, t); }
        if n > 60 { let t = format!("The page title has {n} characters, which is more than 60: {}.", p.quote(x.k)); p.add("title-length", x.line, t); }
    }
    lacks(&mut p, descriptions.is_empty(), "meta-description", "The page has no meta description.");
    for (k, line, _) in descriptions.iter().skip(1) { let t = format!("The page has more than one meta description: {}.", p.quote(*k)); p.add("meta-description", *line, t); }
    if let Some((k, line, text)) = descriptions.first() {
        let n = js::trim(text).chars().count();
        if n == 0 { let t = format!("The meta description is empty: {}.", p.quote(*k)); p.add("meta-description", *line, t); }
        if n > 160 { let t = format!("The meta description has {n} characters, which is more than 160: {}.", p.quote(*k)); p.add("meta-description-length", *line, t); }
    }
    for key in ["og:title", "og:description"] { lacks(&mut p, !og.contains(key), "open-graph", &format!("The page has no {key} meta element.")); }
    if based { p.limits.push("This page has a base element, which changes where its addresses point, and the addresses were read as if it were not there.".into()); }

    // Of a cut page a rule has passed only when nothing in the part that was not read can fail it: only the
    // first html element is asked for a language, and only the first title and description are measured.
    let decided = |r: &str| !cut || match r { "html-lang" => html_seen, "title-length" => !in_head, "meta-description-length" => !descriptions.is_empty(), _ => false };
    let failed: HashSet<&str> = p.found.iter().map(|x| x.rule).collect();
    let (passed, not_read): (Vec<&str>, Vec<&str>) = RULES.iter().map(|r| r.id).filter(|r| !failed.contains(r)).partition(|r| decided(r));
    let total = p.found.len();
    json!({ "rulesVersion": RULES_VERSION, "page": page, "findings": listed(p.found), "total": total, "cut": cut, "passed": passed, "notRead": not_read, "limits": p.limits })
}

/// A stylesheet file: what it would load from another site, and the local files it names that the site
/// does not have. Its addresses are read against the stylesheet's own folder.
pub fn check_style(css: &str, file: &str, files: &[String]) -> Value {
    let file = if file.is_empty() { "style.css" } else { file };
    let source = first_bytes(css);
    let cut = source.len() < css.len();
    let limits = if cut { vec![format!("Only the first {} KB of this stylesheet were read, so make the file smaller to have all of it checked.", MAX_BYTES / 1024)] } else { Vec::new() };
    let (site, mut lines, mut found) = (Site::new(files, file), Liner::new(source), Vec::new());
    css_addresses(source, |addr, at, ended| {
        let shown = || plain(js::head(&source[at..], 2 * QUOTE).split('\n').next().unwrap_or(""), QUOTE);
        if outside(addr) { found.push(Finding { rule: "external-resource", line: lines.at(at), text: load_text("A style rule", addr) }); return; }
        // An address that the end of the file cut short names no file yet.
        if let Some(text) = ended.then(|| site.missing(addr, &shown)).flatten() { found.push(Finding { rule: "local-links", line: lines.at(at), text }); }
    });
    let total = found.len();
    json!({ "rulesVersion": RULES_VERSION, "file": file, "findings": listed(found), "total": total, "cut": cut, "limits": limits })
}

/// An SVG file: what in it would run, and what it would load from another site. It is read with the
/// tokenizer of the page, with "/>" as the end of any element.
pub fn check_svg(svg: &str, file: &str) -> Value {
    let file = if file.is_empty() { "image.svg" } else { file };
    let source = first_bytes(svg);
    let cut = source.len() < svg.len();
    let mut limits = if cut { vec![format!("Only the first {} KB of this picture were read, so make the file smaller to have all of it checked.", MAX_BYTES / 1024)] } else { Vec::new() };
    if source.as_bytes().windows(8).any(|w| w.eq_ignore_ascii_case(b"<!entity")) { limits.push("This picture declares entities of its own, which were read as written and not put in their places.".into()); }
    let (mut tokens, split) = scan(source, true);
    if cut && split { tokens.pop(); }
    let (mut found, mut styled) = (Vec::new(), false);
    for t in tokens {
        let line = t.line;
        let quote = || plain(&source[t.from..t.to], QUOTE);
        let was = std::mem::take(&mut styled);
        match t.kind {
            Kind::Text(text) if was => { let mut rows = Liner::new(&text); css_addresses(&text, |a, at, _| if outside(a) { found.push(Finding { rule: "external-resource", line: line + rows.at(at) - 1, text: load_text("A style rule", a) }); }); }
            Kind::Start { name, attrs, closed } => {
                styled = name == "style" && !closed;
                let val = |k: &str| attrs.get(k).and_then(Value::as_str).unwrap_or("");
                let says = if name == "script" { "a script element" } else if attrs.keys().any(|k| k.starts_with("on")) { "an element with an attribute that holds a script" } else if SCRIPT_ADDRESSES.iter().any(|k| scripted(val(k))) { "an address that runs a script" } else { "" };
                if !says.is_empty() { found.push(Finding { rule: "script", line, text: format!("This picture has {says}: {}.", quote()) }); }
                if matches!(&*name, "image" | "use" | "feimage") { for (key, what) in fetches(&name) { let a = tidy(val(key)); if outside(&a) { found.push(Finding { rule: "external-resource", line, text: load_text(what, &a) }); } } }
                css_addresses(val("style"), |a, _, _| if outside(a) { found.push(Finding { rule: "external-resource", line, text: load_text("A style rule", a) }); });
            }
            _ => {}
        }
    }
    let total = found.len();
    json!({ "rulesVersion": RULES_VERSION, "file": file, "findings": listed(found), "total": total, "cut": cut, "limits": limits })
}
