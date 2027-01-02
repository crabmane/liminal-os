//! What the business offices recorded, in words, for the lists of recent activity. The sentences are
//! those of `eventText` in `src/ui/command-panel.mjs`; no title of a contact or a piece is in them.
use super::parts::{n, plural, s, word};
use liminal_base::Value;

/// `who` is the agent of the event and `task` its task, both already in words.
pub fn office(kind: &str, d: &Value, who: &str, task: &str) -> Option<String> {
    let state = s(d, "state");
    let count = |k: &str, one: &str, many: &str| plural(n(d, k), one, many);
    let layer = || if d["scope"].is_null() { "every layer" } else { s(d, "scope") };
    Some(match kind {
        "agent.class" => format!("{who}{}", if d["classId"].is_null() { " cleared professional class".into() } else { format!(" selected professional class {}", s(d, "classId")) }),
        "office.assigned" => if d["occupantId"].is_null() { "Employee Office vacated".into() } else { format!("{who} assigned to the Employee Office") },
        "crew.pairing" => format!("Pairing of {} and {} {} (a suggestion for future reviews)", s(d, "a"), s(d, "b"), s(d, "status")),
        "memory.updated" => format!("Memory “{}” is now version {}", s(d, "title"), word(&d["version"])),
        "memory.deleted" => format!("{} {} {} deleted", n(d, "count"), s(d, "scope"), if n(d, "count") == 1 { "memory" } else { "memories" }),
        "memory.ingested" => format!("Document “{}” filed as {} {} {}", s(d, "document"), n(d, "count"), s(d, "scope"), if n(d, "count") == 1 { "memory" } else { "memories" }),
        "memory.consolidated" => format!("{} merged", count("removed", "duplicate memory", "duplicate memories")),
        "memory.imported" => format!("{} memories imported, {} skipped", n(d, "added"), n(d, "skipped")),
        "memory.retention" => if d["removed"] == true { format!("Retention rule removed ({} in {})", s(d, "source"), layer()) } else { format!("Retention rule: {} in {} kept {}", s(d, "source"), layer(), count("days", "day", "days")) },
        "memory.expired" => format!("{} {} {} removed by a retention rule ({})", n(d, "count"), s(d, "source"), if n(d, "count") == 1 { "memory" } else { "memories" }, count("days", "day", "days")),
        "memory.summary" => format!("{who} was asked for a summary of {} {} {}", n(d, "count"), s(d, "scope"), if n(d, "count") == 1 { "memory" } else { "memories" }),
        "route.saved" => format!("{who}’s route was saved with {}", count("fallbacks", "fallback", "fallbacks")),
        "route.fallback" => format!("{who} moved from {} to {} · {task}", s(d, "from"), s(d, "to")),
        "provider.health" => format!("{} {} · {}", s(d, "provider"), s(d, "model"), match s(d, "ok") { "yes" => "reachable", "no" => "not reachable", _ => "not asked" }),
        "campaign.saved" => format!("Campaign Desk: a campaign was {}{state}", if ["planned", "running", "finished"].contains(&state) { "marked " } else { "" }),
        "campaign.piece" => format!("Campaign Desk: a piece was {}", state.replacen('_', " ", 1)),
        "campaign.proposal" => match state { "asked" => format!("{who} was asked for a draft of a campaign piece · {task}"), "ready" => format!("{who}’s draft is a proposal waiting for you · {task}"), _ => format!("Campaign Desk: a draft proposal was {state}") },
        "ledger.entry" => format!("Ledger: {} entry was {state}", if d["kind"] == "revenue" { "a revenue" } else { "an expense" }),
        "ledger.recurring" => format!("Ledger: a recurring item was {state}"),
        "ledger.price" => format!("Ledger: your price for {} {} was {}", s(d, "provider"), s(d, "model"), if d["removed"] == true { "removed" } else { "saved" }),
        "crm.contact" => format!("Sales Floor: a contact was {state}"),
        "crm.stage" => format!("Sales Floor: a contact moved from {} to {}", s(d, "from"), s(d, "to")),
        "crm.consent" => format!("Sales Floor: consent recorded as {state}"),
        "crm.entry" => format!("Sales Floor: a {} was added to a contact’s history", s(d, "kind")),
        "crm.draft" => match state { "asked" => format!("{who} was asked for a draft about a contact{} · {task}", if d["offDevice"] == true { " (allowed off this computer)" } else { "" }), "filed" => format!("{who}’s draft was filed on the contact · {task}"), _ => format!("A draft for a contact ended without a report · {task}") },
        "crm.imported" => format!("Sales Floor: {} imported, {} left out", count("added", "contact", "contacts"), n(d, "skipped")),
        "plan.saved" => format!("Plan “{}” saved with {}", s(d, "title"), count("steps", "step", "steps")),
        "plan.state" => format!("A plan is {}", match s(d, "status") { "active" => "running", x => x }),
        "plan.step" => if state == "held" { format!("Plan step {} could not start: {}", word(&d["seq"]), Some(s(d, "reason")).filter(|r| !r.is_empty()).unwrap_or("no reason recorded")) } else { format!("Plan step {} {state}{} · {task}", word(&d["seq"]), if state == "dispatched" { format!(" to {who}") } else { String::new() }) },
        "plan.proposal" => if state == "asked" { format!("{who} was asked for a breakdown of a plan") } else { "A proposed breakdown was accepted".into() },
        "library.filed" => format!("Document “{}” filed in the library ({} taken in earlier)", s(d, "document"), count("count", "part", "parts")),
        "library.revised" => format!("Document “{}” is at revision {} ({})", s(d, "document"), word(&d["revision"]), count("count", "part", "parts")),
        "library.removed" => format!("Document “{}” removed from the library", s(d, "document")),
        "library.retrieved" => format!("{who} was given {}{}{task}{}", count("count", "memory", "memories"), match s(d, "via") { "context" => " at the start of ", "summary" => " to summarize in ", _ => " by recall in " }, if n(d, "documents") > 0 { format!(", from {}", count("documents", "document", "documents")) } else { String::new() }),
        _ => return None,
    })
}
