//! The sample check of src/core/shift.js: finds the one broken guide link of a README and stages
//! the repair as a patch. Pure text in, plain facts out; nothing is written.
use liminal_base::{fail, js, json, Map, Res, Value};

pub type Docs = std::collections::BTreeMap<String, String>;
#[derive(Clone, Debug)]
pub struct Sample { pub readme: String, pub docs: Docs, pub digest: String }
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Link { pub line: usize, pub target: String, pub exists: bool, pub offset: usize }
#[derive(Clone, Debug)]
pub struct Staged {
    pub digest: String, pub before: Vec<Link>, pub after: Option<Vec<Link>>, pub candidates: Vec<String>,
    pub patch: Option<String>, pub proposed: Option<String>, pub status: &'static str,
}

/// `docs/[a-z][a-z0-9-]{0,60}.md` at the start of `s`; answers its length.
fn leaf(s: &str) -> Option<usize> {
    let b = s.strip_prefix("docs/")?.as_bytes();
    if !b.first()?.is_ascii_lowercase() { return None; }
    let n = 1 + b[1..].iter().take_while(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || **c == b'-').count();
    (n <= 61 && b[n..].starts_with(b".md")).then_some(5 + n + 3)
}
pub fn is_leaf(s: &str) -> bool { leaf(s) == Some(s.len()) }
pub fn is_opening_guide(text: &str) -> bool {
    let first = text.split('\n').next().unwrap_or("");
    ["# Getting Started", "# Quick Start"].iter().any(|t| first.strip_prefix(t).is_some_and(|rest| rest.chars().all(js::is_space)))
}
/// Every `[label](docs/x.md)` that is not an image, with where its target starts (UTF-16 units).
pub fn check(readme: &str, docs: &Docs) -> Vec<Link> {
    let mut out = Vec::new();
    for (i, line) in readme.split('\n').enumerate() {
        let mut at = 0;
        while let Some(open) = line[at..].find('[').map(|n| at + n) {
            let end = line[open + 1..].find(']').map(|n| open + 1 + n);
            let found = end.filter(|&e| e > open + 1 && !line[..open].ends_with('!') && line[e + 1..].starts_with('('))
                .and_then(|e| leaf(&line[e + 2..]).filter(|n| line[e + 2 + n..].starts_with(')')).map(|n| (e + 2, n)));
            let Some((start, n)) = found else { at = open + 1; continue };
            let target = line[start..start + n].to_owned();
            out.push(Link { line: i + 1, exists: docs.contains_key(&target), target, offset: js::len(&line[..start]) });
            at = start + n + 1;
        }
    }
    out
}
pub fn stage(s: &Sample, choice: Option<&str>) -> Res<Staged> {
    let before = check(&s.readme, &s.docs);
    let broken: Vec<&Link> = before.iter().filter(|l| !l.exists).collect();
    let candidates: Vec<String> = s.docs.iter().filter(|(_, t)| is_opening_guide(t)).map(|(k, _)| k.clone()).collect();
    let base = |status, after| Staged { digest: s.digest.clone(), before: before.clone(), after, candidates: candidates.clone(), patch: None, proposed: None, status };
    if broken.len() != 1 || candidates.is_empty() { return Ok(base("blocked", None)); }
    if choice.is_some_and(|c| !candidates.iter().any(|x| x == c)) { fail!("That guide is not an approved candidate."); }
    if candidates.len() > 1 && choice.is_none() { return Ok(base("choice", None)); }
    let target = choice.unwrap_or(&candidates[0]);
    let mut lines: Vec<String> = s.readme.split('\n').map(str::to_owned).collect();
    let (at, old) = (broken[0].line - 1, lines[broken[0].line - 1].clone());
    let start = js::head(&old, broken[0].offset).len();
    lines[at] = format!("{}{target}{}", &old[..start], &old[start + broken[0].target.len()..]);
    let proposed = lines.join("\n");
    let after = check(&proposed, &s.docs);
    if before.len() != after.len() || after.iter().any(|l| !l.exists) || s.readme == proposed { return Ok(base("blocked", Some(after))); }
    let patch = patch(&lines, &old, at);
    Ok(Staged { after: Some(after), proposed: Some(proposed), patch: Some(patch), ..base("review", None) })
}
/// A one-line unified diff with a line of context either side, `lines` being the repaired README.
pub(crate) fn patch(lines: &[String], old: &str, at: usize) -> String {
    let lead = (at > 0).then(|| format!(" {}", lines[at - 1]));
    let tail = (at + 1 < lines.len() - 1).then(|| format!(" {}", lines[at + 1]));
    let span = format!("{},{}", at + 1 - usize::from(lead.is_some()), usize::from(lead.is_some()) + usize::from(tail.is_some()) + 1);
    let mut p = vec!["diff --git a/README.md b/README.md".to_owned(), "--- a/README.md".into(), "+++ b/README.md".into(), format!("@@ -{span} +{span} @@")];
    p.extend(lead);
    p.push(format!("-{old}"));
    p.push(format!("+{}", lines[at]));
    p.extend(tail);
    p.push(String::new());
    p.join("\n")
}
fn links(l: &[Link]) -> Value { l.iter().map(|l| json!({"line": l.line, "target": l.target, "exists": l.exists, "offset": l.offset})).collect() }
impl Staged {
    /// What a receipt keeps: everything but the draft text, in the order the other editions write it.
    pub fn evidence(&self) -> Map<String, Value> {
        let v = json!({"digest": self.digest, "before": links(&self.before), "after": self.after.as_deref().map(links),
            "candidates": self.candidates, "patch": self.patch, "status": self.status});
        match v { Value::Object(m) => m, _ => unreachable!() }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// The fixture Electron and Godot are both held to.
    #[test]
    fn matches_the_shared_fixture() {
        let f: Value = serde_json::from_str(include_str!("../../../../godot/tests/fixtures/guide-parity.json")).unwrap();
        let cases = f["cases"].as_array().unwrap();
        assert_eq!(cases.len(), 269);
        let listed = |l: &[Link]| -> Value { l.iter().map(|l| json!([l.line, l.target, l.exists, l.offset])).collect() };
        for c in cases {
            let (t, g, p) = (c[0].as_u64().unwrap() as usize, c[1].as_u64().unwrap() as usize, c[2].as_u64().unwrap() as usize);
            let docs = f["guides"][g].as_object().unwrap().iter().map(|(k, v)| (k.clone(), v.as_str().unwrap().to_owned())).collect();
            let s = Sample { readme: f["texts"][t].as_str().unwrap().into(), docs, digest: "fixture".into() };
            let made = match stage(&s, f["choices"][p].as_str()) {
                Ok(m) => json!([m.status, listed(&m.before), m.after.as_deref().map(listed), m.candidates, m.patch, m.proposed]),
                Err(e) => { assert_eq!(e.0, "That guide is not an approved candidate."); Value::Null }
            };
            assert_eq!(made, c[3], "case {t} {g} {p}");
        }
    }
}
