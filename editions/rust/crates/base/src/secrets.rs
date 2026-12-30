//! What looks like a secret in text, and its masking (the rules of src/harness/tools.js). Secrets that
//! look like keys are masked before tool output is stored or shown to a model; the secret scan looks
//! for the same ones.
use crate::pattern::{Found, Pattern};
use crate::js;
use std::sync::LazyLock;

pub const MASK: &str = "[redacted secret]";
pub static SECRETS: LazyLock<Vec<Pattern>> = LazyLock::new(|| [r"\blmcp_[A-Za-z0-9_-]{43}", r"\bsk-[A-Za-z0-9_-]{20,}", r"\bgh[pousr]_[A-Za-z0-9]{30,}", r"\bgithub_pat_[A-Za-z0-9_]{40,}", r"\bglpat-[A-Za-z0-9_-]{20,}",
    r"\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}", r"\bhf_[A-Za-z0-9]{30,}", r"\bnpm_[A-Za-z0-9]{36}\b", r"\bAKIA[0-9A-Z]{16}\b", r"\bxox[abprs]-[A-Za-z0-9-]{10,}",
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----", r"\bAIza[0-9A-Za-z_-]{35}\b"].map(Pattern::new).into());
/// NAME=value and "name": "value" lines whose name says secret; only the value is masked. The table
/// of cases is in tools.js: a quoted or environment-style value of a secret's name is masked, a weak
/// name (a plural, a count, accesskey) only when its value looks like a token, and code, examples
/// and labels are shown.
struct Rules { camel: Pattern, acronym: Pattern, describes: Pattern, secret: Pattern, shouted: Pattern, plural: Pattern, access: Pattern, not_a_value: Pattern, plain: Pattern, env: Pattern, pair: Pattern,
    call: Pattern, counted: Pattern, indexed: Pattern, dotted: Pattern, under: Pattern, last: Pattern, name_word: Pattern, code: Pattern, path: Pattern }
static RULES: LazyLock<Rules> = LazyLock::new(|| {
    const ARG: &str = r"(?:[A-Za-z_$][\w$]*=)?[A-Za-z_$][\w$.]*(?:\(\))?";
    const REST: &str = r"(?:\.[A-Za-z_$][\w$]*(?:\(\))?)*";
    const KNOWN: &str = r"(?:self|this|settings|config|options|opts|args|params|props|user|request|req|env|process\.env|os\.environ)";
    Rules {
        camel: Pattern::new("([a-z0-9])([A-Z])"), acronym: Pattern::new("([A-Z]+)([A-Z][a-z])"),
        describes: Pattern::new("^(url|uri|path|file|dir|type|name|field|label|length|expiry|expires|expiration|ttl|endpoint|header)$"),
        secret: Pattern::new(r"^(?:[a-z]*(?:password|passwd|secret|apikey)|(?!(?:jsonweb|web|sub|multi|non|pre|end|start|next|last|first|eos|bos|pad|unk|sep|mask|max|min|num|cancel|cancellation|page|nextpage|continuation|design)token)[a-z]*token|(?:db|pg|user|auth|access|refresh|client|api|secret|private)+key)s?\d*$"),
        shouted: Pattern::new(r"(secret|token|passwd|password|apikey)s?\d*$"), plural: Pattern::new(r"s\d*$"), access: Pattern::new(r"^accesskey\d*$"),
        not_a_value: Pattern::any_case(r"^(?:changeme|example.*|your[-_ ].*|placeholder.*|<.*>|\$\{.*\}|\$\(.*|`.*|\$[A-Za-z_]\w*|\{\{.*\}\}|x+|\*+|\.\.\.|\[redacted.*|redacted|\d+(?:\.\d+)?|true|false|null|undefined|none|string|number|boolean|str|int)$"),
        plain: Pattern::new(r"^(?:(?:[\^~]|[<>]=?|=)?v?\d+(?:\.(?:\d+|x|\*)){1,3}(?:[-+][\w.-]+)?|[\^~]\d+|latest|(?:workspace|npm|file|link|git\+\w+):.*|\.\.?\/.*|\p{L}+[?:…])$"),
        env: Pattern::new(r##"^((?:[^\n:=]{1,300}:\d+: )?\uFEFF?[ \t]*(?:-[ \t]+)?(?:export[ \t]+)?)([A-Za-z0-9_.-]{1,80})([ \t]*=[ \t]*|[ \t]*:[ \t]+)("[^"\n]{0,4000}"|'[^'\n]{0,4000}'|[^\s"'#][^\s"']*)(?=[ \t\r]*$|[ \t]+#|(?<=["'])(?:#|[ \t]*[,;)\]}]+[ \t\r]*(?:$|#|\/\/)))"##),
        // The original names the quote by reference; written out, it is these two.
        pair: Pattern::new(r#"(["'])([A-Za-z0-9_. -]{1,80})\1([ \t]*:[ \t]*)(?:"([^"\\\n]{1,4000})"|'([^'\\\n]{1,4000})')"#),
        call: Pattern::new(&format!(r"^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\((?:{ARG}(?:,{ARG})*,?)?\){REST}$")),
        counted: Pattern::new(&format!(r"^[A-Za-z_$]+(?:\.[A-Za-z_$]+)*\((?:{ARG}|\d+)(?:,(?:{ARG}|\d+))*,?\){REST}$")),
        indexed: Pattern::new(&format!(r"^(?:{KNOWN}(?:\.[A-Za-z_$][\w$]*)*\[(?:[A-Za-z_$][\w$]*|\d+)\]|sys\.argv\[\d+\])$")),
        dotted: Pattern::new(r"^(?:[A-Za-z_$][\w$]*\.)+([A-Za-z_$][\w$]*)$"), under: Pattern::new(&format!(r"^{KNOWN}\.")),
        last: Pattern::new(r"^(?:[a-z][A-Za-z_]*|[A-Z_]+)$"),
        name_word: Pattern::new("^(password|passwd|secret|token|apikey|api|key|access|refresh|auth|client|private|db|pg|user|admin)$"),
        code: Pattern::new(r"[()[\]{};,]"), path: Pattern::new(r"^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)+$"),
    }
});
fn chars(s: &str) -> Vec<char> { s.chars().collect() }
fn text(c: &[char]) -> String { c.iter().collect() }
fn words_of(name: &str) -> Vec<String> {
    let two = |f: &Found, s: &[char]| format!("{} {}", f.text(1, s), f.text(2, s));
    RULES.acronym.replace(&RULES.camel.replace(name, two), two).to_lowercase().split(['_', '.', ' ', '-']).filter(|w| !w.is_empty()).map(str::to_owned).collect()
}
#[derive(Clone, Copy, PartialEq)]
enum Name { Full, Weak }
fn shouted(name: &str) -> bool { !name.is_empty() && name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_') }
fn secret_name(name: &str) -> Option<Name> {
    let r = &*RULES;
    let words = words_of(name);
    if r.describes.test(words.last()?) { return None; }
    let hits: Vec<&String> = words.iter().enumerate().filter_map(|(i, w)| {
        if r.secret.test(w) || shouted(name) && r.shouted.test(w) { return Some(w); }
        words.get(i + 1).filter(|next| ["api", "private"].contains(&w.as_str()) && ["key", "keys"].contains(&next.as_str()))
    }).collect();
    if hits.is_empty() { return None; }
    let count = ["max", "min", "num"].contains(&words[0].as_str());
    Some(if !count && hits.iter().any(|w| !r.plural.test(w) && !r.access.test(w)) { Name::Full } else { Name::Weak })
}
fn looks_like_token(v: &str) -> bool { js::len(v) >= 12 && v.chars().any(char::is_alphabetic) && v.chars().any(|c| c.is_ascii_digit()) }
fn real_value(name: &str, v: &str, own: &str) -> bool {
    let Some(kind) = secret_name(name) else { return false };
    !v.is_empty() && !v.chars().any(js::is_space) && !RULES.not_a_value.test(v) && !RULES.plain.test(v) && own.to_lowercase() != name.to_lowercase() && (kind == Name::Full || looks_like_token(v))
}
fn expression(v: &str) -> bool {
    let r = &*RULES;
    if r.call.test(v) || r.counted.test(v) || r.indexed.test(v) { return true; }
    let c = chars(v);
    let Some(last) = r.dotted.find(&c, 0).map(|f| f.text(1, &c)) else { return false };
    r.last.test(&last) && secret_name(&last).is_some() && (r.under.test(v) || words_of(&last).iter().all(|w| r.name_word.test(w)))
}
/// Without the comma, semicolon or unopened bracket that ends the line it sits on.
fn bare(mut v: &str) -> &str {
    let unopened = |v: &str, c: char, open: char| v.ends_with(c) && v.matches(c).count() > v.matches(open).count();
    while v.ends_with([',', ';']) || unopened(v, ')', '(') || unopened(v, ']', '[') || unopened(v, '}', '{') { v = &v[..v.len() - 1]; }
    v
}
/// Where the secret values sit in one line, in characters.
pub fn secret_values(line: &[char]) -> Vec<(usize, usize)> {
    let r = &*RULES;
    let mut found = Vec::new();
    if let Some(m) = r.env.find(line, 0) {
        let [name, sep, whole] = [2, 3, 4].map(|g| m.text(g, line));
        if secret_name(&name).is_some() {
            let (quoted, loud, colon) = (whole.starts_with(['"', '\'']), shouted(&name), sep.contains(':'));
            let spaced = sep.chars().any(js::is_space);
            // Written the way an environment file writes it (NAME=value), any punctuation belongs to the value.
            let file = loud && (colon || !spaced);
            let v = if quoted { &whole[1..whole.len() - 1] } else if file { whole.strip_suffix(';').unwrap_or(&whole) } else { &whole };
            let own = if quoted { v } else { bare(v) };
            let code = !quoted && (expression(own) || !file && (r.code.test(v) || r.path.test(v) || spaced && !loud && !colon));
            // password: string is a type; password: Xk29dLqPz81a is not.
            let typed = colon && !quoted && !loud && !looks_like_token(own);
            if !code && !typed && real_value(&name, v, own) {
                let start = m.at(4).expect("a value").0 + usize::from(quoted);
                found.push((start, start + v.chars().count()));
            }
        }
    }
    for m in r.pair.all(line) {
        let Some((a, b)) = m.at(4).or_else(|| m.at(5)) else { continue };
        let v = text(&line[a..b]);
        if real_value(&m.text(2, line), &v, &v) { found.push((a, b)); }
    }
    found
}
fn mask_line(line: &str) -> String {
    let mut c = chars(line);
    let mut found = secret_values(&c);
    if found.is_empty() { return line.into(); }
    found.sort_by_key(|f| std::cmp::Reverse(f.0));
    for (a, b) in found { let n = c.len(); c.splice(a.min(n)..b.min(n), MASK.chars()); }
    text(&c)
}
pub fn redact(s: &str) -> String {
    let s = SECRETS.iter().fold(s.to_owned(), |t, p| p.replace(&t, |_, _| MASK.into()));
    s.split('\n').map(mask_line).collect::<Vec<_>>().join("\n")
}
/// An agent that writes back what it read would save the mask over the value. True when the file
/// holds something `redact` hides and the new content brings a masked line the file does not have.
pub fn mask_would_replace(current: &str, next: &str) -> bool {
    if !next.contains(MASK) || redact(current) == current { return false; }
    let mut had: Vec<&str> = current.split('\n').map(|l| l.trim_end_matches(js::is_space)).collect();
    next.split('\n').filter(|l| l.contains(MASK)).any(|l| match had.iter().position(|h| *h == l.trim_end_matches(js::is_space)) { Some(i) => { had.remove(i); false } None => true })
}
