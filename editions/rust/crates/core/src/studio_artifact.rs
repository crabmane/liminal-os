//! The release card of a studio's current promotion, one page of evidence for local review, ported from
//! src/core/studio-artifact.js. Its page is release_card.html, word for word.
use crate::{ecosystem::Ecosystem, mall::Mall};
use liminal_base::{clock::iso_of, fail, js, Fail, Res, Value};

const PAGE: &str = include_str!("release_card.html");
const CHECKS: [(&str, &str); 5] = [
    ("patchReview", "Patch review recorded"), ("validPatchFingerprint", "Patch fingerprint present"), ("exactlyOneMissingBefore", "Exactly one missing documentation link before"),
    ("allLinksFoundAfter", "All documentation links present afterwards"), ("unchangedKnownLinks", "Other known links unchanged"),
];
pub struct ReleaseCard { pub html: String, pub filename: String, pub sha256: String, pub studio: String, pub evaluation: i64, pub receipt: i64 }

fn escape(t: &str) -> String { t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&#39;") }
fn hex(b: u8) -> bool { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) }
fn is_uuid(t: &str) -> bool { t.len() == 36 && t.bytes().enumerate().all(|(i, b)| if matches!(i, 8 | 13 | 18 | 23) { b == b'-' } else { hex(b) }) }
fn is_hex(v: &Value) -> bool { v.as_str().is_some_and(|t| t.len() == 64 && t.bytes().all(hex)) }
fn text(v: &Value) -> &str { v.as_str().unwrap_or("") }
fn first<'a>(list: &'a Value, fits: impl Fn(&Value) -> bool) -> Option<&'a Value> { list.as_array()?.iter().find(|x| fits(x)) }

/// The card of the evaluation the studio has promoted now. The evidence is read again from its receipt.
pub fn release_card(ecosystem: &Ecosystem, mall: &Mall, studio: &Value, evaluation: &Value) -> Res<ReleaseCard> {
    let (Some(id), Some(number)) = (studio.as_str().filter(|t| is_uuid(t)), js::safe_int(evaluation).filter(|n| *n >= 1)) else { fail!("Invalid local studio or evaluation.") };
    let all = ecosystem.summary()?;
    let Some(studio) = first(&all["studios"], |s| s["id"] == id).filter(|s| js::safe_int(&s["activeEvaluation"]) == Some(number)) else { fail!("Only the studio’s current promoted evaluation can produce a release card.") };
    let Some(item) = first(&studio["evaluations"], |e| js::safe_int(&e["id"]) == Some(number)).filter(|e| {
        e["studio"] == id && e["verdict"] == "pass" && e["policy"] == "documentation-handoff-v1" && CHECKS.iter().all(|(k, _)| e["details"]["checks"][*k] == true)
    }) else { fail!("A passing documentation handoff evaluation is required.") };
    let link = first(&studio["links"], |l| l["receipt"] == item["receipt"]);
    let evidence = ecosystem.evidence(mall, studio.as_object().ok_or_else(|| Fail::new("Unknown studio."))?, &item["receipt"])?;
    let Some(link) = link.filter(|l| {
        is_hex(&l["digest"]) && l["digest"] == item["details"]["linkedDigest"] && l["digest"] == js::sha256(js::stringify(&evidence)) && evidence["id"] == item["receipt"] && evidence["project"] == studio["project"]
            && evidence["status"] == "review" && is_hex(&evidence["sourceDigest"]) && is_hex(&evidence["patchDigest"])
    }) else { fail!("The linked Closing Shift source receipt is no longer valid for this studio.") };
    let Some(decision) = first(&studio["decisions"], |d| d["evaluation"] == item["id"]) else { fail!("The current promotion has no recorded decision.") };
    let when = |v: &Value| v.as_f64().and_then(iso_of).ok_or_else(|| Fail::new("Invalid time value"));
    let (evaluated, selected) = (when(&item["at"])?, when(&decision["at"])?);
    let mut after = evidence["after"].as_array().into_iter().flatten().enumerate();
    let Some((_, change)) = after.find(|(i, x)| evidence["before"][*i]["exists"] == false && x["exists"] == true) else { fail!("No single verified documentation handoff was found.") };
    let Some(previous) = first(&evidence["before"], |x| x["line"] == change["line"] && x["exists"] != true) else { fail!("No matching original link evidence was found.") };
    let mode = match text(&evidence["mode"]) { "scripted-offline" => "Deterministic local check", "scheduled-offline" => "Scheduled deterministic local check", "local-ollama" => "Local Ollama with deterministic verification", m => m };
    let fill = |name: &str| match name {
        "label" => escape(text(&studio["label"])), "evaluation" => item["id"].to_string(), "line" => change["line"].to_string(), "was" => escape(text(&previous["target"])), "now" => escape(text(&change["target"])),
        "checks" => CHECKS.iter().map(|(_, label)| format!("<li>{label}: Pass</li>")).collect(), "mode" => escape(mode), "receipt" => evidence["id"].to_string(), "policy" => escape(text(&item["policy"])),
        "evaluated" => evaluated.clone(), "decision" => decision["id"].to_string(), "kind" => escape(text(&decision["kind"])), "selected" => selected.clone(),
        "source" => text(&evidence["sourceDigest"]).into(), "linked" => text(&link["digest"]).into(), "patch" => text(&evidence["patchDigest"]).into(), _ => String::new(),
    };
    // In one pass, so that a label which looks like a place in the page stays a label.
    let mut parts = PAGE.split("[[");
    let mut html = parts.next().unwrap_or("").to_owned();
    for part in parts { if let Some((name, rest)) = part.split_once("]]") { html.push_str(&fill(name)); html.push_str(rest); } }
    Ok(ReleaseCard { sha256: js::sha256(&html), filename: format!("studio-release-{}-evaluation-{number}.html", &id[..8]), studio: id.into(), evaluation: number, receipt: js::safe_int(&item["receipt"]).unwrap_or(0), html })
}
