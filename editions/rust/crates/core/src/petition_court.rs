//! Petition Court: inhabitants petition, the operator rules, the settlement sites what was approved.
//!
//! An original LIMINAL OS simulation layered on recorded colony state. Petitions are generated
//! only from records in the snapshot handed in, and every petition cites those records. Nothing
//! here dispatches real work, grants a permission, or touches a real balance: an approved
//! petition becomes a court project (queued, then complete only on recorded evidence), the levy
//! runs over the household balances in the snapshot (unknown stays unknown, never zero), and
//! ruling is human-only. Advisor notes are deterministic rules over the same records, labelled
//! as rule-based advice.
//!
//! Persistence (Sovereign District S1 foundation, partial): `CourtStore` keeps one court's
//! state per project in the colony save (`colony.db` tables `court_state` and the append-only
//! `court_audit`), with a revision guard so a stale sitting cannot overwrite a newer one.
//! This is a foundation slice only: it does not by itself satisfy the S1 criteria in the
//! Sovereign roadmap (no decision is bound to a world revision, no real dispatch, money or
//! permission follows from a ruling, and the court remains a simulation).
use crate::colony::Colony;
use liminal_base::{fail, json, Clock, Db, Res, Value};
use std::rc::Rc;

/// Who is acting. Agents may petition; only a human may rule.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Actor {
    Human(String),
    Agent(String),
}
impl Actor {
    fn name(&self) -> &str {
        match self { Actor::Human(n) | Actor::Agent(n) => n }
    }
    fn kind(&self) -> &'static str {
        match self { Actor::Human(_) => "human", Actor::Agent(_) => "agent" }
    }
}

/// The petition kinds the court hears. Original LIMINAL OS kinds; tier unlocks are noted in
/// `Court::tier`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    NewRoom,
    ExpandRoom,
    Dispute,
    ScheduleChange,
    BudgetRequest,
    BrokenFacility,
    QuietHours,
    Admission,
    Appeal,
    FestivalDay,
    Shortage,
    Demolition,
}
impl Kind {
    pub fn id(self) -> &'static str {
        match self {
            Kind::NewRoom => "new-room",
            Kind::ExpandRoom => "expand-room",
            Kind::Dispute => "dispute",
            Kind::ScheduleChange => "schedule-change",
            Kind::BudgetRequest => "budget-request",
            Kind::BrokenFacility => "broken-facility",
            Kind::QuietHours => "quiet-hours",
            Kind::Admission => "admission",
            Kind::Appeal => "appeal",
            Kind::FestivalDay => "festival-day",
            Kind::Shortage => "shortage",
            Kind::Demolition => "demolition",
        }
    }
    /// The kind a stored id names, or nothing: an unknown id is refused on restore, never
    /// silently mapped to a kind it is not.
    pub fn from_id(id: &str) -> Option<Kind> { Kind::ALL.iter().copied().find(|k| k.id() == id) }
    /// Every kind, for listings and tests.
    pub const ALL: [Kind; 12] = [
        Kind::NewRoom, Kind::ExpandRoom, Kind::Dispute, Kind::ScheduleChange, Kind::BudgetRequest,
        Kind::BrokenFacility, Kind::QuietHours, Kind::Admission, Kind::Appeal, Kind::FestivalDay,
        Kind::Shortage, Kind::Demolition,
    ];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ruling {
    Approve,
    Deny,
    Defer,
}
impl Ruling {
    pub fn id(self) -> &'static str {
        match self { Ruling::Approve => "approve", Ruling::Deny => "deny", Ruling::Defer => "defer" }
    }
}

#[derive(Clone, Debug)]
struct Petition {
    id: String,
    kind: Kind,
    petitioner: String,
    title: String,
    evidence: Vec<String>,
    cost_estimate_cents: Option<i64>,
    status: &'static str, // queued | approved | denied | deferred
    revisit: Option<String>,
    created_tick: i64,
}
impl Petition {
    fn json(&self) -> Value {
        json!({
            "id": self.id, "kind": self.kind.id(), "petitioner": self.petitioner,
            "title": self.title, "evidence": self.evidence,
            "costEstimateCents": self.cost_estimate_cents, "costIsEstimate": true,
            "status": self.status, "revisit": self.revisit, "createdTick": self.created_tick,
        })
    }
}

#[derive(Clone, Debug)]
struct Project {
    id: String,
    petition_id: String,
    title: String,
    status: &'static str, // queued | blocked | complete
    site: Option<String>,
    site_reason: Option<String>,
    blocked_reason: Option<String>,
    completion_evidence: Option<String>,
}
impl Project {
    fn json(&self) -> Value {
        json!({
            "id": self.id, "petitionId": self.petition_id, "title": self.title,
            "status": self.status, "site": self.site, "siteReason": self.site_reason,
            "blockedReason": self.blocked_reason, "completionEvidence": self.completion_evidence,
        })
    }
}

#[derive(Clone, Debug)]
struct Household {
    id: String,
    balance_cents: Option<i64>,
    arrears_cents: i64,
}

/// The court. Deterministic: the same snapshot and rulings always produce the same court.
#[derive(Clone, Debug, Default)]
pub struct Court {
    petitions: Vec<Petition>,
    projects: Vec<Project>,
    audit: Vec<Value>,
    households: Vec<Household>,
    sites: Vec<String>,
    levy_rate_bps: i64,
    levy_cycles: i64,
    standing: i64,
    population: i64,
    seq: i64,
}

fn text(v: &Value, k: &str) -> String { v[k].as_str().unwrap_or("").to_owned() }
fn num(v: &Value, k: &str) -> i64 { v[k].as_i64().or_else(|| v[k].as_f64().map(|f| f as i64)).unwrap_or(0) }
fn rows<'a>(v: &'a Value, k: &str) -> &'a [Value] { v[k].as_array().map_or(&[], Vec::as_slice) }

impl Court {
    pub fn new() -> Self { Self::default() }

    fn log(&mut self, tick: i64, actor: &Actor, action: &str, petition_id: &str, detail: &str) {
        self.seq += 1;
        self.audit.push(json!({
            "seq": self.seq, "tick": tick, "actor": actor.name(), "actorKind": actor.kind(),
            "action": action, "petitionId": petition_id, "detail": detail,
        }));
    }

    fn queue(&mut self, kind: Kind, petitioner: &str, title: String, evidence: Vec<String>, cost: Option<i64>, tick: i64) -> bool {
        if evidence.is_empty() || petitioner.is_empty() { return false; }
        let open = self.petitions.iter().any(|p| p.kind == kind && p.petitioner == petitioner && (p.status == "queued" || p.status == "deferred"));
        if open { return false; }
        let id = format!("petition-{}", self.petitions.len() + 1);
        self.petitions.push(Petition { id, kind, petitioner: petitioner.into(), title, evidence, cost_estimate_cents: cost, status: "queued", revisit: None, created_tick: tick });
        true
    }

    /// Generate petitions from a recorded-state snapshot:
    /// `{tick, crew:[{id,label,role,faction,energy,mood,social,duty,job}],
    ///   factions:[{id,name,members}], relations:[{a,b,value}],
    ///   resources:{rations,power,parts}, households:[{id,balanceCents|null}], sites:[name]}`.
    /// An empty snapshot generates nothing. Answers how many petitions were newly queued.
    pub fn generate(&mut self, snapshot: &Value) -> usize {
        let tick = num(snapshot, "tick");
        let crew = rows(snapshot, "crew");
        self.population = crew.len() as i64;
        let sites: Vec<String> = rows(snapshot, "sites").iter().filter_map(|s| s.as_str().map(str::to_owned)).filter(|s| !s.is_empty()).collect();
        if !sites.is_empty() { self.sites = sites; }
        let households: Vec<Household> = rows(snapshot, "households").iter().filter_map(|h| {
            let id = text(h, "id");
            if id.is_empty() { return None; }
            let balance = if h["balanceCents"].is_null() { None } else { h["balanceCents"].as_i64() };
            let arrears = self.households.iter().find(|old| old.id == id).map_or(0, |old| old.arrears_cents);
            Some(Household { id, balance_cents: balance, arrears_cents: arrears })
        }).collect();
        if !households.is_empty() { self.households = households; }

        let before = self.petitions.len();
        let r = &snapshot["resources"];
        let (rations, power, parts) = (num(r, "rations"), num(r, "power"), num(r, "parts"));
        let has_resources = r.is_object();
        for m in crew {
            let (id, label, job, faction) = (text(m, "id"), text(m, "label"), text(m, "job"), text(m, "faction"));
            if id.is_empty() { continue; }
            let who = if label.is_empty() { id.clone() } else { label.clone() };
            if job == "auto" || job.is_empty() {
                self.queue(Kind::NewRoom, &id, format!("{who} asks for a workshop of their own"),
                    vec![format!("crew {id} has no assigned job (job recorded as {:?}) at tick {tick}", if job.is_empty() { "none" } else { &job })], Some(12_000), tick);
            }
            if num(m, "energy") < 30 {
                self.queue(Kind::ScheduleChange, &id, format!("{who} asks for a lighter schedule"),
                    vec![format!("crew {id} energy recorded at {} at tick {tick}", num(m, "energy"))], None, tick);
            }
            if num(m, "mood") < -20 {
                self.queue(Kind::FestivalDay, &id, format!("{who} asks for a festival day in the concourse"),
                    vec![format!("crew {id} mood recorded at {} at tick {tick}", num(m, "mood"))], Some(3_000), tick);
            }
            if num(m, "social") < 20 {
                self.queue(Kind::QuietHours, &id, format!("{who} asks for quiet hours after close"),
                    vec![format!("crew {id} social recorded at {} at tick {tick}", num(m, "social"))], None, tick);
            }
            if faction.is_empty() {
                self.queue(Kind::Admission, &id, format!("{who} asks to be admitted to a faction"),
                    vec![format!("crew {id} has no faction recorded at tick {tick}")], None, tick);
            }
        }
        for rel in rows(snapshot, "relations") {
            let (a, b, value) = (text(rel, "a"), text(rel, "b"), num(rel, "value"));
            if a.is_empty() || b.is_empty() { continue; }
            if value < 0 {
                self.queue(Kind::Dispute, &a, format!("{a} and {b} ask the court to settle their dispute"),
                    vec![format!("relation {a}/{b} recorded at {value} at tick {tick}")], None, tick);
            }
            if value <= -50 {
                self.queue(Kind::Demolition, &a, format!("{a} asks to relocate away from {b}"),
                    vec![format!("relation {a}/{b} recorded at {value} at tick {tick}")], Some(8_000), tick);
            }
        }
        if has_resources && !crew.is_empty() {
            if rations < crew.len() as i64 * 10 {
                self.queue(Kind::Shortage, "colony", "The colony reports a ration shortage".into(),
                    vec![format!("rations recorded at {rations} for {} crew at tick {tick}", crew.len())], Some(5_000), tick);
            }
            if power < 20 {
                self.queue(Kind::BrokenFacility, "colony", "The colony reports the generator failing".into(),
                    vec![format!("power recorded at {power} at tick {tick}")], Some(9_000), tick);
            }
            if parts < 10 {
                self.queue(Kind::BudgetRequest, "colony", "The colony asks for a parts budget".into(),
                    vec![format!("parts recorded at {parts} at tick {tick}")], Some(6_000), tick);
            }
        }
        for f in rows(snapshot, "factions") {
            let (id, name) = (text(f, "id"), text(f, "name"));
            if !id.is_empty() && num(f, "members") == 0 {
                self.queue(Kind::Admission, &id, format!("{} asks for new members to be admitted", if name.is_empty() { &id } else { &name }),
                    vec![format!("faction {id} recorded with 0 members at tick {tick}")], None, tick);
            }
        }
        // An appeal exists only where a denial is on record.
        let denied: Vec<(String, String)> = self.petitions.iter().filter(|p| p.status == "denied").map(|p| (p.id.clone(), p.petitioner.clone())).collect();
        for (pid, petitioner) in denied {
            self.queue(Kind::Appeal, &petitioner, format!("{petitioner} appeals the ruling on {pid}"),
                vec![format!("petition {pid} stands denied in the court audit")], None, tick);
        }
        // Expansion follows a completed project, never time alone.
        let done: Vec<String> = self.projects.iter().filter(|p| p.status == "complete").map(|p| p.id.clone()).collect();
        for pid in done {
            self.queue(Kind::ExpandRoom, "colony", "The colony asks to expand the finished work".into(),
                vec![format!("project {pid} stands complete on recorded evidence")], Some(15_000), tick);
        }
        self.petitions.len() - before
    }

    /// Two deterministic advisor notes over the petition's own evidence. Rule-based advice,
    /// labelled as such; never presented as a model judgement.
    pub fn advisors(&self, petition_id: &str) -> Res<Value> {
        let p = self.petitions.iter().find(|p| p.id == petition_id).ok_or_else(|| liminal_base::Fail(format!("no petition {petition_id}")))?;
        let steward = match p.cost_estimate_cents {
            Some(c) if c > 10_000 => format!("Steward (rule-based): the estimate is {c} cents; the ledger feels that. Defer unless the evidence is urgent."),
            Some(c) => format!("Steward (rule-based): the estimate is {c} cents, within a modest levy cycle."),
            None => "Steward (rule-based): no cost estimate; this ruling spends standing, not money.".into(),
        };
        let chaplain: String = match p.kind {
            Kind::Dispute | Kind::Demolition => "Chaplain (rule-based): a recorded dispute left sitting hardens. Hear both sides soon.".into(),
            Kind::FestivalDay | Kind::QuietHours | Kind::ScheduleChange => "Chaplain (rule-based): the evidence is a recorded need, not a whim. Morale is cheaper kept than mended.".into(),
            _ if self.standing < 0 => "Chaplain (rule-based): standing is already negative; another denial will be remembered.".into(),
            _ => "Chaplain (rule-based): nothing in the evidence warns against granting this.".into(),
        };
        Ok(json!({"petitionId": p.id, "adviceKind": "rule-based", "steward": steward, "chaplain": chaplain}))
    }

    /// Rule on a queued or deferred petition. Human-only: an agent actor is refused with a
    /// 403-style error, enforced here in the core, not only in the panel.
    pub fn rule(&mut self, actor: &Actor, petition_id: &str, ruling: Ruling, tick: i64) -> Res<Value> {
        if let Actor::Agent(name) = actor {
            fail!("403: agent {name} may petition but never rule; ruling is human-only");
        }
        let at = self.petitions.iter().position(|p| p.id == petition_id).ok_or_else(|| liminal_base::Fail(format!("no petition {petition_id}")))?;
        if self.petitions[at].status != "queued" && self.petitions[at].status != "deferred" {
            fail!("petition {petition_id} is already {}; it cannot be ruled again", self.petitions[at].status);
        }
        let mut project = None;
        match ruling {
            Ruling::Approve => {
                self.petitions[at].status = "approved";
                self.petitions[at].revisit = None;
                self.standing += 1;
                // The operator approves what; the settlement decides where, from recorded
                // sites only. No recorded site means blocked with the real reason.
                let title = self.petitions[at].title.clone();
                let (status, site, reason, blocked) = if self.sites.is_empty() {
                    ("blocked", None, None, Some("no recorded site is available for autonomous siting".to_owned()))
                } else {
                    let pick = self.petitions[at].id.bytes().fold(0usize, |a, b| a + b as usize) % self.sites.len();
                    let site = self.sites[pick].clone();
                    ("queued", Some(site.clone()), Some(format!("sited at {site} by the settlement from {} recorded sites", self.sites.len())), None)
                };
                let made = Project {
                    id: format!("project-{}", self.projects.len() + 1),
                    petition_id: petition_id.into(), title, status,
                    site, site_reason: reason, blocked_reason: blocked, completion_evidence: None,
                };
                project = Some(made.json());
                self.projects.push(made);
            }
            Ruling::Deny => {
                self.petitions[at].status = "denied";
                self.petitions[at].revisit = None;
                self.standing -= 2;
            }
            Ruling::Defer => {
                self.petitions[at].status = "deferred";
                self.petitions[at].revisit = Some(format!("revisit at tick {} or when the cited records change", tick + 3));
            }
        }
        self.log(tick, actor, ruling.id(), petition_id, &format!("standing now {}", self.standing));
        Ok(json!({"petition": self.petitions[at].json(), "project": project, "standing": self.standing}))
    }

    /// Complete a queued project, only on recorded evidence. Queued is not done.
    pub fn complete_project(&mut self, actor: &Actor, project_id: &str, evidence: &str, tick: i64) -> Res<Value> {
        if evidence.trim().is_empty() { fail!("completion needs recorded evidence; queued is not done"); }
        let at = self.projects.iter().position(|p| p.id == project_id).ok_or_else(|| liminal_base::Fail(format!("no project {project_id}")))?;
        if self.projects[at].status == "blocked" {
            fail!("project {project_id} is blocked: {}", self.projects[at].blocked_reason.as_deref().unwrap_or("no reason recorded"));
        }
        if self.projects[at].status == "complete" { fail!("project {project_id} is already complete"); }
        self.projects[at].status = "complete";
        self.projects[at].completion_evidence = Some(evidence.into());
        let petition_id = self.projects[at].petition_id.clone();
        self.log(tick, actor, "complete", &petition_id, evidence);
        Ok(self.projects[at].json())
    }

    /// Set the levy rate in basis points (500 = 5%). Operator-set; bounded.
    pub fn set_levy_rate(&mut self, actor: &Actor, bps: i64, tick: i64) -> Res<Value> {
        if let Actor::Agent(name) = actor { fail!("403: agent {name} may not set the levy; it is human-only"); }
        if !(0..=10_000).contains(&bps) { fail!("levy rate must be 0..=10000 basis points"); }
        self.levy_rate_bps = bps;
        self.log(tick, actor, "levy-rate", "", &format!("rate set to {bps} bps"));
        Ok(json!({"levyRateBps": bps}))
    }

    /// One levy cycle over recorded household balances. Unknown balance stays unknown: it is
    /// listed, never treated as zero, and no arrears are invented for it.
    pub fn run_levy(&mut self, actor: &Actor, tick: i64) -> Res<Value> {
        if let Actor::Agent(name) = actor { fail!("403: agent {name} may not run the levy; it is human-only"); }
        let mut projected: i64 = 0;
        let mut collected: i64 = 0;
        let mut unknown: Vec<String> = Vec::new();
        for h in &mut self.households {
            match h.balance_cents {
                None => unknown.push(h.id.clone()),
                Some(balance) => {
                    let due = balance.max(0) * self.levy_rate_bps / 10_000;
                    projected += due;
                    let paid = due.min(balance.max(0));
                    collected += paid;
                    h.arrears_cents += due - paid;
                    h.balance_cents = Some(balance - paid);
                }
            }
        }
        self.levy_cycles += 1;
        self.log(tick, actor, "levy", "", &format!("projected {projected} collected {collected} unknown {}", unknown.len()));
        Ok(json!({
            "cycle": self.levy_cycles, "rateBps": self.levy_rate_bps,
            "projectedCents": projected, "collectedCents": collected,
            "unknownHouseholds": unknown,
            "households": self.households.iter().map(|h| json!({"id": h.id, "balanceCents": h.balance_cents, "arrearsCents": h.arrears_cents})).collect::<Vec<_>>(),
            "pressure": self.pressure(),
        }))
    }

    /// "Pushing too far" as a computed indicator from stated rules — arrears ratio, denied
    /// rate, standing — bounded 0..=100. Labelled computed, never measured sentiment.
    pub fn pressure(&self) -> Value {
        let known: Vec<&Household> = self.households.iter().filter(|h| h.balance_cents.is_some()).collect();
        let arrears: i64 = known.iter().map(|h| h.arrears_cents).sum();
        let balances: i64 = known.iter().filter_map(|h| h.balance_cents).sum();
        let arrears_ratio = if balances + arrears > 0 { arrears as f64 / (balances + arrears) as f64 } else { 0.0 };
        let ruled = self.petitions.iter().filter(|p| p.status == "approved" || p.status == "denied").count();
        let denied = self.petitions.iter().filter(|p| p.status == "denied").count();
        let denied_rate = if ruled > 0 { denied as f64 / ruled as f64 } else { 0.0 };
        let standing_term = if self.standing < 0 { (-self.standing).min(10) as f64 / 10.0 } else { 0.0 };
        let score = ((arrears_ratio * 50.0) + (denied_rate * 30.0) + (standing_term * 20.0)).round().clamp(0.0, 100.0) as i64;
        json!({
            "score": score, "kind": "computed-indicator",
            "arrearsRatio": arrears_ratio, "deniedRate": denied_rate, "standing": self.standing,
            "unknownHouseholds": self.households.iter().filter(|h| h.balance_cents.is_none()).count(),
        })
    }

    /// Settlement tier from recorded milestones only; never granted by time alone.
    pub fn tier(&self) -> Value {
        let completed = self.projects.iter().filter(|p| p.status == "complete").count() as i64;
        let (name, next) = if self.population >= 8 && completed >= 3 && self.levy_cycles >= 3 {
            ("Grand Hall", None)
        } else if self.population >= 3 && completed >= 1 && self.levy_cycles >= 1 {
            ("Concourse", Some(json!({"tier": "Grand Hall", "population": [self.population, 8], "completedProjects": [completed, 3], "levyCycles": [self.levy_cycles, 3]})))
        } else {
            ("Kiosk Row", Some(json!({"tier": "Concourse", "population": [self.population, 3], "completedProjects": [completed, 1], "levyCycles": [self.levy_cycles, 1]})))
        };
        json!({"tier": name, "population": self.population, "completedProjects": completed, "levyCycles": self.levy_cycles, "next": next})
    }

    /// The whole court as the panel shows it. Empty queue says so; cadence is manual convene
    /// (no in-world court clock is recorded), labelled unavailable rather than invented.
    pub fn state(&self) -> Value {
        let queued: Vec<Value> = self.petitions.iter().filter(|p| p.status == "queued" || p.status == "deferred").map(Petition::json).collect();
        json!({
            "simulation": true,
            "cadence": "unavailable (manual convene only; no in-world court clock is recorded)",
            "queue": queued,
            "queueNote": if queued.is_empty() { "no petitions" } else { "" },
            "petitions": self.petitions.iter().map(Petition::json).collect::<Vec<_>>(),
            "projects": self.projects.iter().map(Project::json).collect::<Vec<_>>(),
            "audit": self.audit,
            "standing": self.standing,
            "levyRateBps": self.levy_rate_bps,
            "pressure": self.pressure(),
            "tier": self.tier(),
            "kinds": Kind::ALL.iter().map(|k| k.id()).collect::<Vec<_>>(),
        })
    }
}

fn opt_num(v: &Value, k: &str) -> Option<i64> {
    if v[k].is_null() { None } else { v[k].as_i64().or_else(|| v[k].as_f64().map(|f| f as i64)) }
}
fn opt_text(v: &Value, k: &str) -> Option<String> { v[k].as_str().map(str::to_owned) }
fn petition_status(s: &str) -> Res<&'static str> {
    match s {
        "queued" => Ok("queued"), "approved" => Ok("approved"),
        "denied" => Ok("denied"), "deferred" => Ok("deferred"),
        other => Err(liminal_base::Fail(format!("court state holds an unknown petition status {other:?}"))),
    }
}
fn project_status(s: &str) -> Res<&'static str> {
    match s {
        "queued" => Ok("queued"), "blocked" => Ok("blocked"), "complete" => Ok("complete"),
        other => Err(liminal_base::Fail(format!("court state holds an unknown project status {other:?}"))),
    }
}

impl Court {
    /// Nothing has been heard yet: no petitions, projects or audit. Such a court is not
    /// persisted; an empty project has no court row at all.
    pub fn is_empty(&self) -> bool { self.petitions.is_empty() && self.projects.is_empty() && self.audit.is_empty() }
    /// The last audit sequence issued; the next entry continues from here, across sittings.
    pub fn seq(&self) -> i64 { self.seq }

    /// The court's persistable body, versioned. The audit is not in here: it lives in the
    /// append-only `court_audit` table and is handed back to `restore` separately, so the
    /// two cannot quietly disagree about what was ruled. An unknown household balance is
    /// written as null, never zero.
    pub fn body(&self) -> Value {
        json!({
            "version": 1,
            "petitions": self.petitions.iter().map(Petition::json).collect::<Vec<_>>(),
            "projects": self.projects.iter().map(Project::json).collect::<Vec<_>>(),
            "households": self.households.iter().map(|h| json!({
                "id": h.id, "balanceCents": h.balance_cents, "arrearsCents": h.arrears_cents,
            })).collect::<Vec<_>>(),
            "sites": self.sites,
            "levyRateBps": self.levy_rate_bps, "levyCycles": self.levy_cycles,
            "standing": self.standing, "population": self.population, "seq": self.seq,
        })
    }

    /// A court read back from its stored body and audit. Unknown kinds or statuses are
    /// refused rather than guessed; the sequence continues past every stored entry, so a
    /// restored court never reissues an audit number.
    pub fn restore(body: &Value, audit: Vec<Value>) -> Res<Court> {
        if body["version"].as_i64() != Some(1) {
            fail!("court state version {:?} is not understood; the court was left as stored", body["version"]);
        }
        let mut petitions = Vec::new();
        for p in rows(body, "petitions") {
            let (id, kind_id) = (text(p, "id"), text(p, "kind"));
            if id.is_empty() || petitions.iter().any(|old: &Petition| old.id == id) {
                fail!("court state holds a petition with no id, or the same id twice: {id:?}");
            }
            let Some(kind) = Kind::from_id(&kind_id) else {
                fail!("court state holds an unknown petition kind {kind_id:?}; the court was left as stored");
            };
            petitions.push(Petition {
                id, kind, petitioner: text(p, "petitioner"), title: text(p, "title"),
                evidence: rows(p, "evidence").iter().filter_map(|e| e.as_str().map(str::to_owned)).collect(),
                cost_estimate_cents: opt_num(p, "costEstimateCents"),
                status: petition_status(&text(p, "status"))?,
                revisit: opt_text(p, "revisit"), created_tick: num(p, "createdTick"),
            });
        }
        let mut projects = Vec::new();
        for p in rows(body, "projects") {
            projects.push(Project {
                id: text(p, "id"), petition_id: text(p, "petitionId"), title: text(p, "title"),
                status: project_status(&text(p, "status"))?,
                site: opt_text(p, "site"), site_reason: opt_text(p, "siteReason"),
                blocked_reason: opt_text(p, "blockedReason"),
                completion_evidence: opt_text(p, "completionEvidence"),
            });
        }
        let households = rows(body, "households").iter().filter_map(|h| {
            let id = text(h, "id");
            (!id.is_empty()).then(|| Household { id, balance_cents: opt_num(h, "balanceCents"), arrears_cents: num(h, "arrearsCents") })
        }).collect();
        let mut last = 0;
        for entry in &audit {
            let seq = num(entry, "seq");
            if seq <= last { fail!("court audit is out of order at seq {seq}; the court was left as stored"); }
            last = seq;
        }
        Ok(Court {
            petitions, projects, audit, households,
            sites: rows(body, "sites").iter().filter_map(|s| s.as_str().map(str::to_owned)).collect(),
            levy_rate_bps: num(body, "levyRateBps"), levy_cycles: num(body, "levyCycles"),
            standing: num(body, "standing"), population: num(body, "population"),
            seq: num(body, "seq").max(last),
        })
    }
}

/// One court's state per project, kept in the colony save beside the colony it petitions
/// about. Shares the colony's open file, as `CrewLife` does; the whole-file backup of
/// `colony.db` therefore carries the court with no backup change. A save names the revision
/// it read (`None` for a project with no court yet) and is refused when the stored revision
/// has moved, so two sittings cannot silently overwrite each other. Audit rows are only
/// ever appended, keyed by `(project, seq)`.
pub struct CourtStore { colony: Rc<Colony>, clock: Clock }

impl CourtStore {
    pub fn open(colony: Rc<Colony>, clock: Clock) -> Res<Self> {
        colony.db().exec("
      CREATE TABLE IF NOT EXISTS court_state(project TEXT PRIMARY KEY, body TEXT NOT NULL,
        revision INTEGER NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS court_audit(project TEXT NOT NULL, seq INTEGER NOT NULL,
        body TEXT NOT NULL, PRIMARY KEY(project,seq));
    ")?;
        Ok(Self { colony, clock })
    }
    fn db(&self) -> &Db { self.colony.db() }

    /// The stored revision for a project, or nothing where no court has been kept.
    pub fn revision(&self, project: &str) -> Res<Option<i64>> {
        let row = self.db().get("SELECT revision FROM court_state WHERE project=?", &[project.into()])?;
        Ok(row.map(|r| r["revision"].as_i64().unwrap_or(0)))
    }
    /// The append-only audit as stored, in sequence order.
    pub fn audit(&self, project: &str) -> Res<Vec<Value>> {
        let mut out = Vec::new();
        for row in self.db().all("SELECT body FROM court_audit WHERE project=? ORDER BY seq", &[project.into()])? {
            let body = row["body"].as_str().unwrap_or("");
            out.push(serde_json::from_str(body).map_err(|e| liminal_base::Fail(format!("court audit for {project} could not be read: {e}")))?);
        }
        Ok(out)
    }
    /// The court kept for a project and the revision it was read at, or nothing: an empty
    /// project has no court, and none is invented for it.
    pub fn load(&self, project: &str) -> Res<Option<(Court, i64)>> {
        let Some(row) = self.db().get("SELECT body,revision FROM court_state WHERE project=?", &[project.into()])? else { return Ok(None) };
        let body: Value = serde_json::from_str(row["body"].as_str().unwrap_or(""))
            .map_err(|e| liminal_base::Fail(format!("court state for {project} could not be read: {e}")))?;
        let court = Court::restore(&body, self.audit(project)?)?;
        Ok(Some((court, row["revision"].as_i64().unwrap_or(0))))
    }
    /// Keeps a court for a project, answering the new revision. `expected` is the revision
    /// the caller read (`None` when the project had no court); a mismatch is refused and
    /// nothing is written. New audit entries are appended in the same transaction; a court
    /// that does not carry the stored audit history is refused rather than truncating it.
    pub fn save(&self, project: &str, court: &Court, expected: Option<i64>) -> Res<i64> {
        if project.is_empty() { fail!("a court is kept for a named project"); }
        let body = court.body().to_string();
        let now = self.clock.now();
        self.db().transaction(|| {
            let current = self.revision(project)?;
            let agreed = match (expected, current) { (None, None) => true, (Some(e), Some(c)) => e == c, _ => false };
            if !agreed {
                let show = |r: Option<i64>| r.map_or_else(|| "none".to_owned(), |r| r.to_string());
                fail!("court state for {project} changed since it was read (expected revision {}, found {}); reload before saving", show(expected), show(current));
            }
            let kept = self.db().int("SELECT COALESCE(MAX(seq),0) n FROM court_audit WHERE project=?", &[project.into()])?;
            let carried = court.audit.iter().filter(|a| num(a, "seq") <= kept).count() as i64;
            if carried != kept {
                fail!("this court does not carry the {kept} audit entries already kept for {project}; reload before saving");
            }
            let revision = current.unwrap_or(0) + 1;
            self.db().run("INSERT INTO court_state(project,body,revision,updated) VALUES(?,?,?,?) \
                ON CONFLICT(project) DO UPDATE SET body=excluded.body, revision=excluded.revision, updated=excluded.updated",
                &[project.into(), body.into(), revision.into(), now.into()])?;
            for entry in court.audit.iter().filter(|a| num(a, "seq") > kept) {
                self.db().run("INSERT INTO court_audit(project,seq,body) VALUES(?,?,?)",
                    &[project.into(), num(entry, "seq").into(), entry.to_string().into()])?;
            }
            Ok(revision)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot() -> Value {
        json!({
            "tick": 10,
            "crew": [
                {"id": "crew-1", "label": "Ana", "role": "Builder", "faction": "", "energy": 10, "mood": -40, "social": 5, "duty": "rest", "job": "auto"},
                {"id": "crew-2", "label": "Bo", "role": "Reviewer", "faction": "lantern", "energy": 80, "mood": 10, "social": 60, "duty": "job", "job": "generator"}
            ],
            "factions": [{"id": "lantern", "name": "Lantern Guild", "members": 1}, {"id": "tidewater", "name": "Tidewater Circle", "members": 0}],
            "relations": [{"a": "lantern", "b": "tidewater", "value": -60}],
            "resources": {"rations": 5, "power": 3, "parts": 2},
            "households": [{"id": "lantern", "balanceCents": 10000}, {"id": "tidewater", "balanceCents": null}],
            "sites": ["Central District", "Residential District"]
        })
    }
    fn human() -> Actor { Actor::Human("operator".into()) }

    #[test]
    fn empty_state_generates_nothing() {
        let mut c = Court::new();
        assert_eq!(c.generate(&json!({})), 0);
        assert_eq!(c.state()["queueNote"], "no petitions");
    }

    #[test]
    fn generation_cites_records_and_covers_kinds() {
        let mut c = Court::new();
        let made = c.generate(&snapshot());
        assert!(made >= 10, "made {made}");
        let kinds: Vec<&str> = c.petitions.iter().map(|p| p.kind.id()).collect();
        for want in ["new-room", "dispute", "schedule-change", "budget-request", "broken-facility", "quiet-hours", "admission", "festival-day", "shortage", "demolition"] {
            assert!(kinds.contains(&want), "missing {want} in {kinds:?}");
        }
        assert!(c.petitions.iter().all(|p| !p.evidence.is_empty()));
        // Generating again from the same records queues no duplicates.
        assert_eq!(c.generate(&snapshot()), 0);
    }

    #[test]
    fn agent_may_not_rule_or_levy() {
        let mut c = Court::new();
        c.generate(&snapshot());
        let id = c.petitions[0].id.clone();
        let agent = Actor::Agent("crew-1".into());
        assert!(c.rule(&agent, &id, Ruling::Approve, 11).unwrap_err().0.contains("403"));
        assert!(c.set_levy_rate(&agent, 500, 11).is_err());
        assert!(c.run_levy(&agent, 11).is_err());
    }

    #[test]
    fn approve_sites_project_deny_and_defer_record() {
        let mut c = Court::new();
        c.generate(&snapshot());
        let ids: Vec<String> = c.petitions.iter().take(3).map(|p| p.id.clone()).collect();
        let out = c.rule(&human(), &ids[0], Ruling::Approve, 11).unwrap();
        assert_eq!(out["project"]["status"], "queued");
        assert!(out["project"]["site"].is_string());
        c.rule(&human(), &ids[1], Ruling::Deny, 11).unwrap();
        let deferred = c.rule(&human(), &ids[2], Ruling::Defer, 11).unwrap();
        assert_eq!(deferred["petition"]["status"], "deferred");
        assert!(deferred["petition"]["revisit"].as_str().unwrap().contains("tick 14"));
        assert_eq!(c.audit.len(), 3);
        // A denial on record generates an appeal on the next generation.
        assert!(c.generate(&snapshot()) >= 1);
        assert!(c.petitions.iter().any(|p| p.kind == Kind::Appeal));
    }

    #[test]
    fn approve_without_sites_blocks_honestly() {
        let mut c = Court::new();
        let mut snap = snapshot();
        snap["sites"] = json!([]);
        c.generate(&snap);
        let id = c.petitions[0].id.clone();
        let out = c.rule(&human(), &id, Ruling::Approve, 11).unwrap();
        assert_eq!(out["project"]["status"], "blocked");
        assert!(out["project"]["blockedReason"].as_str().unwrap().contains("no recorded site"));
        let pid = out["project"]["id"].as_str().unwrap().to_owned();
        assert!(c.complete_project(&human(), &pid, "done", 12).is_err());
    }

    #[test]
    fn completion_needs_evidence_then_unlocks_expansion() {
        let mut c = Court::new();
        c.generate(&snapshot());
        let id = c.petitions[0].id.clone();
        let out = c.rule(&human(), &id, Ruling::Approve, 11).unwrap();
        let pid = out["project"]["id"].as_str().unwrap().to_owned();
        assert!(c.complete_project(&human(), &pid, "  ", 12).is_err());
        assert_eq!(c.complete_project(&human(), &pid, "workshop photographed open", 12).unwrap()["status"], "complete");
        c.generate(&snapshot());
        assert!(c.petitions.iter().any(|p| p.kind == Kind::ExpandRoom));
    }

    #[test]
    fn levy_unknown_balance_is_never_zero() {
        let mut c = Court::new();
        c.generate(&snapshot());
        c.set_levy_rate(&human(), 500, 11).unwrap();
        let out = c.run_levy(&human(), 12).unwrap();
        assert_eq!(out["projectedCents"], 500);
        assert_eq!(out["collectedCents"], 500);
        assert_eq!(out["unknownHouseholds"], json!(["tidewater"]));
        assert_eq!(out["households"][1]["balanceCents"], Value::Null);
        assert_eq!(out["households"][1]["arrearsCents"], 0);
    }

    #[test]
    fn pressure_is_bounded_and_tier_needs_milestones() {
        let mut c = Court::new();
        c.generate(&snapshot());
        assert_eq!(c.tier()["tier"], "Kiosk Row");
        let score = c.pressure()["score"].as_i64().unwrap();
        assert!((0..=100).contains(&score));
        assert_eq!(c.pressure()["kind"], "computed-indicator");
    }

    #[test]
    fn advisors_are_labelled_rule_based() {
        let mut c = Court::new();
        c.generate(&snapshot());
        let id = c.petitions[0].id.clone();
        let a = c.advisors(&id).unwrap();
        assert_eq!(a["adviceKind"], "rule-based");
        assert!(a["steward"].as_str().unwrap().contains("rule-based"));
    }

    #[test]
    fn end_to_end_court_day() {
        // Seed records -> petitions -> convene -> approve/deny/defer -> complete on
        // evidence -> levy cycle -> tier progress shown.
        let mut c = Court::new();
        assert!(c.generate(&snapshot()) >= 10);
        let ids: Vec<String> = c.petitions.iter().take(3).map(|p| p.id.clone()).collect();
        let approved = c.rule(&human(), &ids[0], Ruling::Approve, 11).unwrap();
        c.rule(&human(), &ids[1], Ruling::Deny, 11).unwrap();
        c.rule(&human(), &ids[2], Ruling::Defer, 11).unwrap();
        let pid = approved["project"]["id"].as_str().unwrap().to_owned();
        c.complete_project(&human(), &pid, "opened and photographed", 12).unwrap();
        c.set_levy_rate(&human(), 500, 12).unwrap();
        let levy = c.run_levy(&human(), 13).unwrap();
        assert_eq!(levy["collectedCents"], 500);
        let state = c.state();
        assert_eq!(state["tier"]["completedProjects"], 1);
        assert_eq!(state["tier"]["levyCycles"], 1);
        assert!(state["audit"].as_array().unwrap().len() >= 5);
    }

    fn store() -> (CourtStore, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("liminal-court-{}", liminal_base::ids::uuid()));
        let colony = Rc::new(Colony::open(&dir, Clock::fixed(1_700_000_000_000)).unwrap());
        (CourtStore::open(colony, Clock::fixed(1_700_000_000_000)).unwrap(), dir)
    }
    fn heard_court() -> Court {
        let mut c = Court::new();
        c.generate(&snapshot());
        let ids: Vec<String> = c.petitions.iter().take(3).map(|p| p.id.clone()).collect();
        let approved = c.rule(&human(), &ids[0], Ruling::Approve, 11).unwrap();
        c.rule(&human(), &ids[1], Ruling::Deny, 11).unwrap();
        c.rule(&human(), &ids[2], Ruling::Defer, 11).unwrap();
        let pid = approved["project"]["id"].as_str().unwrap().to_owned();
        c.complete_project(&human(), &pid, "opened and photographed", 12).unwrap();
        c.set_levy_rate(&human(), 500, 12).unwrap();
        c.run_levy(&human(), 13).unwrap();
        c
    }

    #[test]
    fn persisted_court_round_trips() {
        for kind in Kind::ALL { assert_eq!(Kind::from_id(kind.id()), Some(kind)); }
        assert_eq!(Kind::from_id("not-a-kind"), None);
        let (store, dir) = store();
        let court = heard_court();
        assert_eq!(store.save("proj-a", &court, None).unwrap(), 1);
        let (mut back, revision) = store.load("proj-a").unwrap().unwrap();
        assert_eq!(revision, 1);
        assert_eq!(back.state()["petitions"], court.state()["petitions"]);
        assert_eq!(back.state()["projects"], court.state()["projects"]);
        assert_eq!(back.state()["audit"], court.state()["audit"]);
        assert_eq!(back.standing, court.standing);
        assert_eq!(back.seq(), court.seq());
        assert_eq!(back.tier(), court.tier());
        // Kinds and statuses came back as themselves, not as text that merely looks right.
        assert_eq!(back.petitions[0].kind, court.petitions[0].kind);
        assert_eq!(back.petitions[0].status, "approved");
        assert_eq!(back.petitions[1].status, "denied");
        assert_eq!(back.petitions[2].status, "deferred");
        assert_eq!(back.projects[0].status, "complete");
        // The unknown balance is still unknown after the round trip, never zero.
        let levy = back.run_levy(&human(), 14).unwrap();
        assert_eq!(levy["unknownHouseholds"], json!(["tidewater"]));
        assert_eq!(levy["households"][1]["balanceCents"], Value::Null);
        let raw = store.db().value("SELECT body FROM court_state WHERE project=?", &["proj-a".into()]).unwrap();
        assert!(raw.as_str().unwrap().contains("\"balanceCents\":null"), "unknown balance stored as null: {raw}");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn courts_are_kept_per_project() {
        let (store, dir) = store();
        store.save("proj-a", &heard_court(), None).unwrap();
        assert!(store.load("proj-b").unwrap().is_none());
        let mut other = Court::new();
        other.generate(&snapshot());
        store.save("proj-b", &other, None).unwrap();
        let (a, _) = store.load("proj-a").unwrap().unwrap();
        let (b, _) = store.load("proj-b").unwrap().unwrap();
        assert!(a.standing != 0 && b.standing == 0);
        assert!(!store.audit("proj-a").unwrap().is_empty());
        assert!(store.audit("proj-b").unwrap().is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn stale_revision_save_is_refused() {
        let (store, dir) = store();
        let court = heard_court();
        assert_eq!(store.save("proj-a", &court, None).unwrap(), 1);
        // A sitting that never read the stored court cannot overwrite it.
        assert!(store.save("proj-a", &Court::new(), None).unwrap_err().0.contains("changed since it was read"));
        let (mut back, revision) = store.load("proj-a").unwrap().unwrap();
        let queued = back.petitions.iter().find(|p| p.status == "queued").unwrap().id.clone();
        back.rule(&human(), &queued, Ruling::Deny, 14).unwrap();
        assert_eq!(store.save("proj-a", &back, Some(revision)).unwrap(), 2);
        // The same expected revision a second time is stale, and writes nothing.
        assert!(store.save("proj-a", &back, Some(revision)).unwrap_err().0.contains("changed since it was read"));
        assert_eq!(store.revision("proj-a").unwrap(), Some(2));
        let (kept, _) = store.load("proj-a").unwrap().unwrap();
        assert_eq!(kept.standing, back.standing);
        assert_eq!(kept.audit.len(), back.audit.len());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn audit_sequence_continues_after_restore() {
        let (store, dir) = store();
        let court = heard_court();
        let first = court.seq();
        store.save("proj-a", &court, None).unwrap();
        let (mut back, revision) = store.load("proj-a").unwrap().unwrap();
        let queued = back.petitions.iter().find(|p| p.status == "queued").unwrap().id.clone();
        back.rule(&human(), &queued, Ruling::Approve, 14).unwrap();
        assert_eq!(back.seq(), first + 1);
        store.save("proj-a", &back, Some(revision)).unwrap();
        let audit = store.audit("proj-a").unwrap();
        let seqs: Vec<i64> = audit.iter().map(|a| num(a, "seq")).collect();
        assert_eq!(seqs, (1..=first + 1).collect::<Vec<_>>());
        let (again, _) = store.load("proj-a").unwrap().unwrap();
        assert_eq!(again.seq(), first + 1);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn empty_project_has_no_court() {
        let (store, dir) = store();
        assert!(Court::new().is_empty());
        assert!(store.load("never-convened").unwrap().is_none());
        assert_eq!(store.revision("never-convened").unwrap(), None);
        assert!(store.audit("never-convened").unwrap().is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn restore_refuses_unknown_kind_status_and_version() {
        let court = heard_court();
        let mut body = court.body();
        body["petitions"][0]["kind"] = json!("royal-decree");
        assert!(Court::restore(&body, vec![]).unwrap_err().0.contains("unknown petition kind"));
        let mut body = court.body();
        body["petitions"][0]["status"] = json!("royally-approved");
        assert!(Court::restore(&body, vec![]).unwrap_err().0.contains("unknown petition status"));
        let mut body = court.body();
        body["version"] = json!(99);
        assert!(Court::restore(&body, vec![]).is_err());
    }
}
