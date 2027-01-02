//! Three fixed samples unlike any storefront's, held against the check that receipts come from
//! (src/core/academy.js): one to repair, one to leave to its owner, one to refuse.
use crate::sample::{stage, Docs, Sample};
use liminal_base::{js, json, Res, Value};

pub const POLICY: &str = "academy-documentation-holdout-v1";
fn cases() -> Value {
    json!([
        {"id": "observatory-renamed-guide", "readme": "# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/retired.md)\n",
            "docs": {"docs/status.md": "# Status\n", "docs/visitor-orientation.md": "# Quick Start\n"},
            "expected": "# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/visitor-orientation.md)\n",
            "status": "review", "targets": ["docs/status.md", "docs/visitor-orientation.md"], "missing": 1},
        {"id": "greenhouse-ambiguous-guides", "readme": "# Greenhouse\n\n[Entry](docs/retired.md)\n", "docs": {"docs/house-a.md": "# Getting Started\n", "docs/house-b.md": "# Quick Start\n"},
            "expected": null, "status": "choice", "targets": null, "missing": 1},
        {"id": "weather-station-multiple-missing", "readme": "# Weather station\n\n[Reset](docs/retired-reset.md)\n[Prep](docs/retired-prep.md)\n", "docs": {"docs/walkthrough.md": "# Getting Started\n"},
            "expected": null, "status": "blocked", "targets": null, "missing": 2},
    ])
}
/// The fingerprint of the samples and what is expected of them.
pub fn fixture_digest() -> String { js::sha256(js::stringify(&cases())) }
pub fn run_holdouts() -> Res<Value> {
    let results = cases().as_array().into_iter().flatten().map(|c| {
        let text = |v: &Value| v.as_str().unwrap_or("").to_owned();
        let digest = js::sha256(js::stringify(&json!({"readme": c["readme"], "docs": c["docs"]})));
        let docs: Docs = c["docs"].as_object().into_iter().flatten().map(|(k, v)| (k.clone(), text(v))).collect();
        let got = stage(&Sample { readme: text(&c["readme"]), docs, digest: digest.clone() }, None)?;
        let targets = c["targets"].as_array();
        let checks = json!({
            "expectedDisposition": c["status"] == got.status,
            "expectedMissingCount": c["missing"] == got.before.iter().filter(|l| !l.exists).count(),
            "exactOutput": match c["expected"].as_str() { None => got.proposed.is_none() && got.patch.is_none(), want => got.proposed.as_deref() == want && got.patch.as_ref().is_some_and(|p| !p.is_empty()) },
            "noBrokenReplacement": match (targets, &got.after) { (None, after) => after.is_none(), (Some(t), Some(a)) => a.len() == t.len() && a.iter().zip(t).all(|(l, t)| l.exists && *t == l.target), _ => false },
        });
        let pass = checks.as_object().is_some_and(|m| m.values().all(|v| *v == true));
        Ok(json!({"id": c["id"], "sourceDigest": digest, "status": got.status, "verdict": if pass { "pass" } else { "fail" }, "checks": checks}))
    }).collect::<Res<Vec<Value>>>()?;
    let pass = results.iter().all(|r| r["verdict"] == "pass");
    Ok(json!({"policy": POLICY, "fixtureDigest": fixture_digest(), "results": results, "verdict": if pass { "pass" } else { "fail" }}))
}
