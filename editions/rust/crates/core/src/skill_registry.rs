//! The skills registry (src/core/skill-registry.js): procedure texts published as pinned versions that
//! never change, so a run can always say exactly which text it loaded. Every text is looked through.
//! A finding names the kind and the line, never the value; one of high severity quarantines the
//! version until a person approves it. No time is made up: without a clock it is null.
//! An address whose name has letters outside ASCII is not translated here, so it counts as outside this
//! computer and as not on any list. A date given as text is read only as `toISOString` writes it.
use crate::display::to_number;
use crate::net_log::Address;
use liminal_base::pattern::Pattern;
use liminal_base::{clock, fail, js, json, plain, Clock, Fail, Map, Res, Value};
use std::cmp::Ordering;
use std::sync::LazyLock;

type Row = Map<String, Value>;
struct Rules { placeholder: Pattern, assignment: Pattern, tokens: Vec<(&'static str, Pattern)>, destructive: Vec<(&'static str, Pattern)>, url: Pattern, posts: Pattern, sensitive: Pattern, fetches: Pattern, dotted: Pattern }
static RULES: LazyLock<Rules> = LazyLock::new(|| Rules {
    placeholder: Pattern::any_case(r"^(?:\$\{[^}]*\}|<[^>]*>|\{\{[^}]*\}\}|your[-_ ].*|example.*|placeholder.*|changeme|redacted|\[redacted\]|x+|\*+|null|undefined|none|string|number|boolean|str|int|process\.env\..*|env\..*|os\.environ.*)$"),
    assignment: Pattern::any_case(r#"\b(api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|secret(?:[_-]?key)?|password|passwd|private[_-]?key|token)\b\s*[:=]\s*(?:"([^"]+)"|'([^']+)'|([^\s,;&]+))"#),
    tokens: vec![("private-key-block", Pattern::new("-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----")), ("known-token-format", Pattern::new(r"\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}\b")), ("known-token-format", Pattern::new(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b")),
        ("known-token-format", Pattern::new(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")), ("known-token-format", Pattern::new(r"\bAKIA[0-9A-Z]{16}\b")), ("known-token-format", Pattern::new(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b")),
        ("known-token-format", Pattern::new(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")), ("bearer-token", Pattern::any_case(r"\bBearer\s+(?!\$\{|<)[A-Za-z0-9._-]{16,}"))],
    destructive: vec![("rm-rf", Pattern::any_case(r"\brm\s+(?:-[a-z]*r[a-z]*f[a-z]*\b|-[a-z]*f[a-z]*r[a-z]*\b|-[a-z]*r\b[^|;&]*\s-[a-z]*f\b|-[a-z]*f\b[^|;&]*\s-[a-z]*r\b|--recursive\b[^|;&]*--force\b|--force\b[^|;&]*--recursive\b)")),
        ("mkfs", Pattern::any_case(r"\bmkfs(?:\.[a-z0-9]+)?\b")), ("dd-to-device", Pattern::any_case(r"\bdd\b[^|;&]*\bof=\/dev\/")), ("write-to-device", Pattern::any_case(r">\s*\/dev\/(?:sd[a-z]|nvme\d|hd[a-z]|disk\d)")),
        ("pipe-to-shell", Pattern::any_case(r"\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b"))],
    url: Pattern::any_case(r#"https?:\/\/[^\s'"`)\]}>]+"#),
    posts: Pattern::any_case(r"(?:-X\s*POST\b|--request\s+POST\b|--data(?:-binary|-raw|-urlencode)?\b|--post-data\b|--post-file\b|\s-d(?:\s|@|=)|\s-F(?:\s|@|=)|--form\b)"),
    sensitive: Pattern::new(r"(\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|process\.env|os\.environ|\.env\b|@(?:\/|~|\.|\S+\.(?:json|txt|pem|key|env|csv|db|sqlite))\b|\$\(\s*env\s*\)|`env`)"),
    fetches: Pattern::any_case(r"\b(?:curl|wget)\b"), dotted: Pattern::new(r"^[A-Za-z_$][\w$]*(\.[\w$]+)+$"),
});
fn lines(text: &str) -> Vec<&str> {
    let mut l: Vec<&str> = text.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).collect();
    if l.last() == Some(&"") { l.pop(); }
    l
}
fn allowed(url: &str, host: &str, list: &[Value]) -> bool {
    list.iter().any(|entry| {
        let entry = js::string(Some(entry));
        let rule = js::trim(&entry);
        if rule.is_empty() { return false; }
        if rule.contains("://") { return url.starts_with(rule); }
        let rule = rule.to_lowercase();
        match rule.strip_prefix('*').filter(|r| r.starts_with('.')) { Some(end) => host.ends_with(end) && host.len() > end.len(), None => host == rule }
    })
}
/// `[{kind, pattern, severity, line, message}]`. `allowlist` holds hosts, `*.example.com` and address
/// beginnings; without one the addresses are not checked, and nothing says that they were.
pub fn scan_skill_text(text: &str, allowlist: &Value) -> Res<Vec<Value>> {
    let list = match allowlist { Value::Null => None, Value::Array(l) => Some(l), _ => fail!("scanSkillText: allowlist must be an array or null") };
    let r = &*RULES;
    let mut found: Vec<Value> = Vec::new();
    for (i, line) in lines(text).into_iter().enumerate() {
        let mut add = |kind: &str, pattern: &str, severity: &str, message: &str, host: Option<&str>| {
            if found.iter().rev().take_while(|f| f["line"] == i + 1).any(|f| f["kind"] == kind && f["pattern"] == pattern) { return; }
            let mut f = json!({"kind": kind, "pattern": pattern, "severity": severity, "line": i + 1, "message": message});
            if let Some(h) = host { f["host"] = h.into(); }
            found.push(f);
        };
        let c: Vec<char> = line.chars().collect();
        for m in r.assignment.all(&c) {
            let quoted = m.at(2).or(m.at(3)).is_some();
            let raw = [2, 3, 4].into_iter().find(|g| m.at(*g).is_some()).map_or(String::new(), |g| m.text(g, &c));
            let value = raw.trim_end_matches([')', ']']);
            if value.is_empty() || r.placeholder.test(&raw) || r.placeholder.test(value) { continue; }
            // An unquoted reference is no value: token = config.token, token = getToken(). A value with a
            // digit, or a long one, is.
            if !quoted && (value.contains('(') || r.dotted.test(value) || !value.bytes().any(|b| b.is_ascii_digit()) && js::len(value) < 16 && !value.contains(['-', '/', '+', '='])) { continue; }
            add("hardcoded-secret", "secret-assignment", "high", "Hardcoded secret assignment (value withheld). Use an environment variable or secret store.", None);
        }
        for (name, p) in &r.tokens { if p.find(&c, 0).is_some() { add("hardcoded-secret", name, "high", "Recognizable credential material in text (value withheld).", None); } }
        for (name, p) in &r.destructive { if p.find(&c, 0).is_some() { add("destructive-command", name, "high", &format!("Destructive shell command pattern ({name})."), None); } }
        for m in r.url.all(&c) {
            let all = m.text(0, &c);
            let url = all.trim_end_matches(['.', ',', ';', ':']);
            let host = Address::read(url).map(|a| a.host.to_lowercase());
            let outside = match &host { Some(h) => !(h == "localhost" || h == "127.0.0.1" || h.ends_with(".local")), None => !url.is_ascii() || url.contains('%') };
            if outside && r.fetches.find(&c, 0).is_some() {
                let (sends, sensitive) = (r.posts.find(&c, 0).is_some(), r.sensitive.find(&c, 0).is_some());
                if sends && sensitive { add("exfiltration", "post-env-or-data-to-external-url", "high", "curl/wget sends environment or file data to an external URL (URL withheld).", None); }
                else if sends { add("exfiltration", "post-to-external-url", "medium", "curl/wget POSTs data to an external URL (URL withheld). Verify the destination.", None); }
                else if sensitive && url.contains('$') { add("exfiltration", "secret-in-url", "high", "Environment value interpolated into an external URL (URL withheld).", None); }
            }
            if let Some(list) = list {
                match &host {
                    None => add("non-allowlisted-url", "url-not-allowlisted", "medium", "URL could not be parsed, so it cannot be verified against the allowlist.", None),
                    Some(h) if !allowed(url, h, list) => add("non-allowlisted-url", "url-not-allowlisted", "medium", &format!("URL host is not on the allowlist: {h}"), Some(h)),
                    _ => {}
                }
            }
        }
    }
    found.sort_by(|a, b| a["line"].as_u64().cmp(&b["line"].as_u64()).then_with(|| plain::by_name(a["kind"].as_str().unwrap_or(""), b["kind"].as_str().unwrap_or(""))));
    Ok(found)
}
/// 1.10.0 comes after 1.9.0. What is not dotted numbers goes by the order of words.
pub fn compare_versions(a: &str, b: &str) -> Ordering {
    let parse = |v: &str| v.strip_prefix(['v', 'V']).unwrap_or(v).split('-').next().unwrap_or("").split('.').map(|p| if !p.is_empty() && p.bytes().all(|c| c.is_ascii_digit()) { p.parse::<f64>().ok() } else { None }).collect::<Option<Vec<f64>>>();
    if let (Some(x), Some(y)) = (parse(a), parse(b)) {
        for i in 0..x.len().max(y.len()) {
            let at = |l: &[f64]| l.get(i).copied().unwrap_or(0.0);
            match at(&x).partial_cmp(&at(&y)) { Some(Ordering::Equal) | None => {} Some(o) => return o }
        }
    }
    plain::by_name(a, b)
}
/// The lines only in the new text, and those only in the old.
fn diff_lines<'a>(old: &'a str, new: &'a str) -> (Vec<&'a str>, Vec<&'a str>) {
    let (a, b) = (lines(old), lines(new));
    let (mut added, mut removed) = (Vec::new(), Vec::new());
    if a.len() * b.len() > 4_000_000 {
        // Counted, not lined up: the numbers stay right without the memory for a table.
        let mut order: Vec<(&str, usize)> = Vec::new();
        let mut at = std::collections::HashMap::new();
        for l in a { let i = *at.entry(l).or_insert_with(|| { order.push((l, 0)); order.len() - 1 }); order[i].1 += 1; }
        for l in b { match at.get(l) { Some(i) if order[*i].1 > 0 => order[*i].1 -= 1, _ => added.push(l) } }
        for (l, n) in order { removed.extend(std::iter::repeat_n(l, n)); }
        return (added, removed);
    }
    let w = b.len() + 1;
    let mut same = vec![0u32; (a.len() + 1) * w];
    for i in (0..a.len()).rev() { for j in (0..b.len()).rev() { same[i * w + j] = if a[i] == b[j] { same[(i + 1) * w + j + 1] + 1 } else { same[(i + 1) * w + j].max(same[i * w + j + 1]) }; } }
    let (mut i, mut j) = (0, 0);
    while i < a.len() && j < b.len() {
        if a[i] == b[j] { i += 1; j += 1; } else if same[(i + 1) * w + j] >= same[i * w + j + 1] { removed.push(a[i]); i += 1; } else { added.push(b[j]); j += 1; }
    }
    removed.extend(&a[i..]);
    added.extend(&b[j..]);
    (added, removed)
}

fn filled<'a>(v: Option<&'a Value>, field: &str) -> Res<&'a str> { v.and_then(Value::as_str).filter(|s| !js::trim(s).is_empty()).ok_or_else(|| Fail(format!("{field} must be a non-empty string"))) }
/// `String(value)`, which must not be empty. What is not there is refused.
fn worded(v: Option<&Value>, field: &str) -> Res<String> { let s = v.map(|v| js::string(Some(v))); filled(s.clone().map(Value::from).as_ref(), field)?; Ok(s.unwrap_or_default()) }
fn stamp(now: Option<&Value>, clock: Option<&Clock>) -> Res<Value> {
    let ms = match now {
        None => clock.map(|c| c.now() as f64),
        Some(Value::Null) => None,
        Some(Value::Number(n)) => n.as_f64(),
        Some(Value::String(s)) => match clock::from_iso(s) { Some(ms) => Some(ms as f64), None => fail!("now: unparseable date string") },
        Some(_) => fail!("now: expected function, Date, number, or ISO string"),
    };
    ms.map_or(Ok(Value::Null), |ms| clock::iso_of(ms).map(Value::from).ok_or_else(|| Fail::new("Invalid time value")))
}
fn text<'a>(r: &'a Row, k: &str) -> &'a str { r.get(k).and_then(Value::as_str).unwrap_or("") }
fn seq(r: &Row) -> f64 { r.get("seq").map_or(f64::NAN, to_number) }
fn by_seq(a: &Row, b: &Row) -> Ordering { seq(a).partial_cmp(&seq(b)).unwrap_or(Ordering::Equal) }
fn high(findings: &Value) -> bool { findings.as_array().is_some_and(|l| l.iter().any(|f| f["severity"] == "high")) }

pub struct SkillRegistry { allowlist: Value, clock: Option<Clock>, skills: Vec<Row>, runs: Vec<Row>, seq: f64 }
impl SkillRegistry {
    /// `options` is `{allowlist}`.
    pub fn new(options: &Value, clock: Option<Clock>) -> Res<Self> { Self::build(options, clock, &Value::Null) }
    fn build(options: &Value, clock: Option<Clock>, saved: &Value) -> Res<Self> {
        if !options.is_object() && !options.is_array() { fail!("createSkillRegistry: options must be an object"); }
        let allowlist = options.get("allowlist").or_else(|| saved.get("allowlist")).cloned().unwrap_or_default();
        if !allowlist.is_null() && !allowlist.as_array().is_some_and(|l| l.iter().all(Value::is_string)) { fail!("createSkillRegistry: allowlist must be an array of strings or null"); }
        let mut r = Self { allowlist, clock, skills: Vec::new(), runs: Vec::new(), seq: 0.0 };
        let rows = |k: &str| saved[k].as_array().into_iter().flatten().filter_map(Value::as_object).cloned();
        for mut s in rows("skills") {
            // One that claims approval over a high finding, with nobody named as approving it, is back in
            // quarantine.
            if high(&s["findings"]) && s["status"] == "approved" && !s.get("approvedBy").is_some_and(js::truthy) { s.insert("status".into(), "quarantined".into()); }
            if seq(&s) > r.seq { r.seq = seq(&s); }
            match r.at(text(&s, "name"), text(&s, "version")) { Some(i) => r.skills[i] = s, None => r.skills.push(s) }
        }
        for run in rows("runs") { if seq(&run) > r.seq { r.seq = seq(&run); } r.runs.push(run); }
        if let Some(n) = saved["seq"].as_f64().filter(|n| *n > r.seq) { r.seq = n; }
        Ok(r)
    }
    /// Opens what `json` gave, as text or as a value.
    pub fn from_json(data: &Value, options: &Value, clock: Option<Clock>) -> Res<Self> {
        let data = match data { Value::String(s) => &js::read(s)?, v => v };
        let (Some(skills), Some(_)) = (data["skills"].as_array(), data["runs"].as_array()) else { fail!("fromJSON: expected a skill-registry object with skills[] and runs[]") };
        if !skills.iter().all(|r| ["name", "version", "text"].iter().all(|k| r[*k].is_string()) && r["findings"].is_array() && ["approved", "quarantined"].iter().any(|s| r["status"] == *s)) { fail!("fromJSON: malformed skill record"); }
        Self::build(options, clock, data)
    }
    fn at(&self, name: &str, version: &str) -> Option<usize> { self.skills.iter().position(|s| text(s, "name") == name && text(s, "version") == version) }
    fn next(&mut self) -> Value { self.seq += 1.0; js::num(self.seq) }
    fn view(r: &Row) -> Row { ["name", "version", "text", "author", "status", "findings", "hash", "publishedAt", "approvedBy", "approvedAt"].iter().filter_map(|k| Some(((*k).to_owned(), r.get(*k)?.clone()))).collect() }
    fn told(mut r: Row, again: bool) -> Value { r.insert("idempotent".into(), again.into()); r.into() }
    /// `input` is `{name, version, text, author, allowlist, now}`. The same text again changes nothing.
    pub fn publish(&mut self, input: &Value) -> Res<Value> {
        let name = filled(input.get("name"), "publish: name")?;
        let version = worded(input.get("version").filter(|v| !v.is_null()), "publish: version")?;
        let Some(body) = input["text"].as_str().filter(|t| !js::trim(t).is_empty()) else { fail!("publish: text must be a non-empty string") };
        let author = match input.get("author") { None | Some(Value::Null) => "unknown".into(), Some(a) if a == "" => "unknown".into(), a => worded(a, "publish: author")? };
        if let Some(i) = self.at(name, &version) {
            if text(&self.skills[i], "text") == body { return Ok(Self::told(Self::view(&self.skills[i]), true)); }
            fail!("publish: {name}@{version} already exists with different text; versions are immutable, publish a new version");
        }
        let findings = Value::from(scan_skill_text(body, input.get("allowlist").unwrap_or(&self.allowlist))?);
        let status = if high(&findings) { "quarantined" } else { "approved" };
        let at = stamp(input.get("now"), self.clock.as_ref())?;
        let Value::Object(r) = json!({"name": name, "version": version, "text": body, "author": author, "status": status, "findings": findings, "hash": js::sha256(body), "publishedAt": at, "approvedBy": null, "approvedAt": null, "seq": self.next()}) else { unreachable!("an object") };
        let said = Self::view(&r);
        self.skills.push(r);
        Ok(Self::told(said, false))
    }
    /// The first approval by a person stands. `options` is `{by, now}`.
    pub fn approve(&mut self, name: &Value, version: Option<&Value>, options: &Value) -> Res<Value> {
        let name = filled(Some(name), "approve: name")?;
        let version = worded(version, "approve: version")?;
        let Some(i) = self.at(name, &version) else { fail!("approve: no such skill version {name}@{version}") };
        let r = &mut self.skills[i];
        if r["status"] == "approved" && r.get("approvedBy").is_some_and(js::truthy) { return Ok(Self::view(r).into()); }
        let by = Some(&options["by"]).filter(|b| !b.is_null() && *b != "").map_or("unknown".into(), |b| js::string(Some(b)));
        r.insert("status".into(), "approved".into());
        r.insert("approvedBy".into(), by.into());
        let at = stamp(options.get("now"), self.clock.as_ref())?; // as in the original, a time that cannot be read is refused after the approval
        r.insert("approvedAt".into(), at);
        Ok(Self::view(r).into())
    }
    fn versions(&self, name: &str) -> Vec<&Row> {
        let mut l: Vec<&Row> = self.skills.iter().filter(|s| text(s, "name") == name).collect();
        js::sort(&mut l, |a, b| compare_versions(text(a, "version"), text(b, "version")).then_with(|| by_seq(a, b)));
        l
    }
    fn latest(&self, name: &str) -> Option<&Row> { self.versions(name).into_iter().rfind(|r| r["status"] == "approved") }
    /// The newest approved version, or the named one whatever its status.
    pub fn get(&self, name: &Value, version: Option<&Value>) -> Res<Option<Value>> {
        let name = filled(Some(name), "get: name")?;
        let r = match version.filter(|v| !v.is_null()) { Some(v) => self.at(name, &js::string(Some(v))).map(|i| &self.skills[i]), None => self.latest(name) };
        Ok(r.map(|r| Self::view(r).into()))
    }
    pub fn list(&self, name: Option<&str>) -> Vec<Value> {
        let rows = match name {
            Some(n) => self.versions(n),
            None => { let mut l: Vec<&Row> = self.skills.iter().collect(); js::sort(&mut l, |a, b| plain::by_name(text(a, "name"), text(b, "name")).then_with(|| compare_versions(text(a, "version"), text(b, "version")))); l }
        };
        rows.into_iter().map(|r| Self::view(r).into()).collect()
    }
    /// Notes which version a run loaded: `{runId, name, version, now}`. Nothing in quarantine is loaded.
    pub fn stamp_run(&mut self, input: &Value) -> Res<Value> {
        let run = worded(input.get("runId"), "stampRun: runId")?;
        let name = filled(input.get("name"), "stampRun: name")?;
        let r = match input.get("version").filter(|v| !v.is_null()) {
            Some(v) => { let v = js::string(Some(v)); match self.at(name, &v) { Some(i) => &self.skills[i], None => fail!("stampRun: no such skill version {name}@{v}") } }
            None => match self.latest(name) { Some(r) => r, None => fail!("stampRun: {name} has no approved version to load (unknown or quarantined)") },
        };
        let version = text(r, "version").to_owned();
        if r["status"] != "approved" { fail!("stampRun: {name}@{version} is quarantined and cannot be loaded until approved"); }
        if let Some(had) = self.runs.iter().rfind(|r| r["runId"] == run) {
            if had["name"] == name && had["version"] == version { return Ok(Self::told(had.clone(), true)); }
            fail!("stampRun: run {run} already recorded as loading {}@{}", js::string(had.get("name")), js::string(had.get("version")));
        }
        let hash = r.get("hash").cloned();
        let at = stamp(input.get("now"), self.clock.as_ref())?;
        let mut made = Row::new();
        for (k, v) in [("runId", Some(run.into())), ("name", Some(name.into())), ("version", Some(version.into())), ("hash", hash), ("stampedAt", Some(at))] { if let Some(v) = v { made.insert(k.into(), v); } }
        let said = made.clone();
        made.insert("seq".into(), self.next());
        self.runs.push(made);
        Ok(Self::told(said, false))
    }
    pub fn runs_for(&self, name: &Value) -> Res<Vec<Value>> {
        let name = filled(Some(name), "runsFor: name")?;
        let mut l: Vec<&Row> = self.runs.iter().filter(|r| r["name"] == name).collect();
        l.sort_by(|a, b| by_seq(a, b));
        Ok(l.into_iter().map(|r| { let mut r = r.clone(); r.shift_remove("seq"); r.into() }).collect())
    }
    pub fn diff(&self, name: &Value, from: &Value, to: &Value) -> Res<Value> {
        let name = filled(Some(name), "diff: name")?;
        let find = |v: &Value| { let v = js::string(Some(v)); self.at(name, &v).map(|i| &self.skills[i]).ok_or_else(|| Fail(format!("diff: no such skill version {name}@{v}"))) };
        let (a, b) = (find(from)?, find(to)?);
        let (added, removed) = diff_lines(text(a, "text"), text(b, "text"));
        Ok(json!({"name": name, "fromVersion": a["version"], "toVersion": b["version"], "addedCount": added.len(), "removedCount": removed.len(), "added": added, "removed": removed, "addedLines": added, "removedLines": removed}))
    }
    pub fn json(&self) -> Value {
        let mut l: Vec<&Row> = self.skills.iter().collect();
        l.sort_by(|a, b| by_seq(a, b));
        let skills: Vec<Value> = l.into_iter().map(|r| { let mut v = Self::view(r); if let Some(n) = r.get("seq") { v.insert("seq".into(), n.clone()); } v.into() }).collect();
        json!({"format": "liminal-skill-registry", "version": 1, "allowlist": self.allowlist, "seq": js::num(self.seq), "skills": skills, "runs": self.runs})
    }
}
