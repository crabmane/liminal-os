//! demo_check.gd: the bundled Arcade link check. It reads no file: one fixed text, one fixed answer.
use crate::gd;
use liminal_base::{json, Value};

const FILES: [(&str, &str); 2] = [("README.md", "[Opening guide](docs/missing.md)"), ("docs/opening.md", "# Opening guide")];
pub const ORIGINAL: &str = "[Opening guide](docs/missing.md)";
pub const DRAFT: &str = "[Opening guide](docs/opening.md)";

pub fn approval() -> String {
    let files: liminal_base::Map<String, Value> = FILES.iter().map(|(k, v)| (k.to_string(), json!(v))).collect();
    gd::sha256(&gd::stringify(&json!([files, ORIGINAL, DRAFT]), ""))
}
pub fn check(link: &str) -> bool {
    link.split_once("](").and_then(|(_, to)| to.strip_suffix(')')).is_some_and(|to| FILES.iter().any(|(name, _)| *name == to))
}
/// The answer, or nothing for another approval. `now` is the local time as the engine writes it.
pub fn run(fingerprint: &str, now: &str) -> Value {
    if fingerprint != approval() { return json!({}); }
    json!({"kind": "Scoped offline fixture (not AI)", "original": ORIGINAL, "draft": DRAFT, "original_passed": check(ORIGINAL), "draft_passed": check(DRAFT), "at": now, "approval": fingerprint})
}
