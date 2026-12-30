//! The Station Finder and its calculator: what "Find a tool" on the desk finds, in which order, and what it
//! answers itself. Navigation only: a query never becomes an action. Counterpart of
//! `src/ui/station-finder.mjs` and `src/ui/calculator.mjs`.
use crate::app::{App, View, QUIET};
use crate::theme::shade as ink;
use crate::maps::members;
use eframe::egui::{self, RichText, Ui};
use liminal_base::js;
use liminal_base::unicode::bare;
use liminal_colony::data::{district, district_of, plan_ride, ride_card, routes_from, District, Member, Ride, DISTRICTS};

// Sums

const NESTING: usize = 32;
const LONG: usize = 256;
const MALFORMED: &str = "Enter a valid arithmetic expression.";
const TOO_LONG: &str = "Use at most 256 characters.";
const NESTED: &str = "Use at most 32 nested parentheses or unary signs.";
const ZERO: &str = "Cannot divide by zero.";
const OVER: &str = "The number is outside the supported range (absolute value at most 1e100).";
const UNDER: &str = "The value is too small to represent.";
type Sum = Result<f64, &'static str>;
fn bounded(v: f64) -> Sum { if !v.is_finite() || v.abs() > 1e100 { Err(OVER) } else { Ok(if v == 0.0 { 0.0 } else { v }) } }
/// The grammar is small on purpose: digits, dots, signs, brackets and four operators. Nothing is ever run.
struct Reader { all: Vec<char>, at: usize }
impl Reader {
    fn peek(&mut self) -> Option<char> { while matches!(self.all.get(self.at), Some(' ' | '\t')) { self.at += 1; } self.all.get(self.at).copied() }
    fn factor(&mut self, depth: usize) -> Sum {
        if depth > NESTING { return Err(NESTED); }
        match self.peek() {
            Some(c @ ('+' | '-' | '−')) => { self.at += 1; let v = self.factor(depth + 1)?; bounded(if c == '+' { v } else { -v }) }
            Some('(') => { self.at += 1; let v = self.sum(depth + 1)?; if self.peek() != Some(')') { return Err(MALFORMED); } self.at += 1; Ok(v) }
            _ => {
                let from = self.at;
                let digits = |r: &mut Self| { let a = r.at; while r.all.get(r.at).is_some_and(char::is_ascii_digit) { r.at += 1; } r.at - a };
                let whole = digits(self);
                if self.all.get(self.at) == Some(&'.') { self.at += 1; if digits(self) == 0 && whole == 0 { return Err(MALFORMED); } } else if whole == 0 { return Err(MALFORMED); }
                let text: String = self.all[from..self.at].iter().collect();
                let n = bounded(text.parse().map_err(|_| MALFORMED)?)?;
                if n == 0.0 && text.contains(|c: char| ('1'..='9').contains(&c)) { Err(UNDER) } else { Ok(n) }
            }
        }
    }
    fn product(&mut self, depth: usize) -> Sum {
        let mut left = self.factor(depth)?;
        while let Some(c @ ('*' | '/' | '×' | '÷')) = self.peek() {
            self.at += 1;
            let (right, divide) = (self.factor(depth)?, matches!(c, '/' | '÷'));
            if divide && right == 0.0 { return Err(ZERO); }
            let v = bounded(if divide { left / right } else { left * right })?;
            if v == 0.0 && left != 0.0 && right != 0.0 { return Err(UNDER); }
            left = v;
        }
        Ok(left)
    }
    fn sum(&mut self, depth: usize) -> Sum {
        let mut left = self.product(depth)?;
        while let Some(c @ ('+' | '-' | '−')) = self.peek() { self.at += 1; let right = self.product(depth)?; left = bounded(if c == '+' { left + right } else { left - right })?; }
        Ok(left)
    }
}
fn calculate(t: &str) -> Sum {
    if js::len(t) > LONG { return Err(TOO_LONG); }
    let mut r = Reader { all: t.chars().collect(), at: 0 };
    let v = r.sum(0)?;
    if r.peek().is_some() { Err(MALFORMED) } else { Ok(v) }
}
#[derive(Clone, Copy, PartialEq)]
enum Of { Length, Mass, Data, Heat }
fn unit(name: &str) -> Option<(Of, f64, f64)> {
    use Of::*;
    let p = |n: i32| 2f64.powi(n);
    Some(match name {
        "mm" => (Length, 0.001, 0.0), "cm" => (Length, 0.01, 0.0), "m" => (Length, 1.0, 0.0), "km" => (Length, 1000.0, 0.0), "in" => (Length, 0.0254, 0.0), "ft" => (Length, 0.3048, 0.0), "yd" => (Length, 0.9144, 0.0), "mi" => (Length, 1609.344, 0.0),
        "mg" => (Mass, 0.000001, 0.0), "g" => (Mass, 0.001, 0.0), "kg" => (Mass, 1.0, 0.0), "oz" => (Mass, 0.028349523125, 0.0), "lb" => (Mass, 0.45359237, 0.0),
        "B" => (Data, 1.0, 0.0), "kB" => (Data, 1000.0, 0.0), "MB" => (Data, 1e6, 0.0), "GB" => (Data, 1e9, 0.0), "TB" => (Data, 1e12, 0.0), "KiB" => (Data, 1024.0, 0.0), "MiB" => (Data, p(20), 0.0), "GiB" => (Data, p(30), 0.0), "TiB" => (Data, p(40), 0.0),
        "C" => (Heat, 1.0, 273.15), "F" => (Heat, 5.0 / 9.0, 273.15 - 32.0 * 5.0 / 9.0), "K" => (Heat, 1.0, 0.0),
        _ => return None,
    })
}
/// `<number> <unit> to <unit>`, read from its end.
fn conversion(t: &str) -> Option<(&str, &str, &str)> {
    let gap = |c: char| matches!(c, ' ' | '\t');
    let last = |t: &'_ str| -> Option<usize> { let at = t.len() - t.bytes().rev().take_while(u8::is_ascii_alphabetic).count(); (at < t.len() && t[..at].ends_with(gap)).then_some(at) };
    let t = t.trim_end_matches(gap);
    let at = last(t)?;
    let (rest, to) = (t[..at].trim_end_matches(gap), &t[at..]);
    let rest = rest.strip_suffix("to").filter(|r| r.ends_with(gap))?.trim_end_matches(gap);
    let at = last(rest)?;
    let (number, from) = (&rest[..at], &rest[at..]);
    // At least one character stands before the last gap, if only another gap.
    if number.chars().count() < 2 || number.contains(['\n', '\r', '\u{2028}', '\u{2029}']) { return None; }
    Some((number, from, to))
}
/// Fifteen digits, halves away from zero, as the original shows a conversion.
fn fifteen(v: f64) -> f64 {
    let t = format!("{:.60e}", v.abs());
    let Some((digits, power)) = t.split_once('e') else { return v };
    let digits: String = digits.chars().filter(|c| *c != '.').collect();
    let n = digits[..15].parse::<u64>().unwrap_or(0) + u64::from(digits.as_bytes()[15] >= b'5');
    format!("{n}e{}", power.parse::<i32>().unwrap_or(0) - 14).parse::<f64>().unwrap_or(v).copysign(v)
}
fn written(v: f64) -> String { js::string(Some(&js::num(v))) }
/// The answer to what begins with "=", or nothing for any other query. The flag says whether it is one.
pub fn calculation(query: &str) -> Option<(bool, String)> {
    let expression = query.trim_start_matches([' ', '\t']).strip_prefix('=')?;
    let work = || -> Result<Option<String>, &'static str> {
        if js::len(query) > LONG { return Err(TOO_LONG); }
        let Some((number, from, to)) = conversion(expression) else { return calculate(expression).map(|v| Some(written(v))) };
        let (Some(a), Some(b)) = (unit(from), unit(to)) else { return Ok(None) };
        if a.0 != b.0 { return Ok(None); }
        let n = calculate(number)?;
        let v = if from == to { n } else if a.0 == Of::Heat { bounded((bounded(n * a.1 + a.2)? - b.2) / b.1)? } else { bounded(n * (a.1 / b.1))? };
        if v == 0.0 && n != 0.0 && a.0 != Of::Heat { return Err(UNDER); }
        Ok(Some(format!("{} {to}", written(fifteen(v)))))
    };
    Some(match work() { Ok(Some(t)) => (true, format!("Result: {t}")), Ok(None) => (false, "Error: choose compatible supported units.".into()), Err(e) => (false, format!("Error: {e}")) })
}

// Phrases

/// Four phrases that open a panel after a second press. The outer answer is whether this is such a phrase at
/// all, the inner one the panel, when it is one of the four.
pub fn phrase(query: &str) -> Option<Option<&'static str>> {
    let t = query.trim_start_matches([' ', '\t']);
    if !t.get(..4).is_some_and(|w| w.eq_ignore_ascii_case("open")) || !(t.len() == 4 || t[4..].starts_with([' ', '\t'])) { return None; }
    if query.len() > 100 || query.contains(|c: char| !(c.is_ascii_alphabetic() || matches!(c, ' ' | '\t'))) { return Some(None); }
    Some(match query.split([' ', '\t']).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ").to_ascii_lowercase().as_str() { "open treasury" => Some("treasury"), "open planning room" => Some("planning"), "open approval office" => Some("approvals"), "open memory archive" => Some("memory"), _ => None })
}

// What can be found

/// id, name, one true sentence, caption, more words to find it by. As src/ui/panels.mjs lists them.
#[rustfmt::skip]
const TOOLS: [(&str, &str, &str, &str, &str); 43] = [
    ("command", "Command Mode", "Review agents, queue tasks and approve exact writes.", "Command Mode · AI agents", ""),
    ("office", "Employee Office", "An assigned employee’s recorded work, budget and reports.", "Employee Office · task and memory terminal", ""),
    ("automation", "Automation Plant", "Manage real agent workflows and schedules.", "Automation Plant · agent workflows", ""),
    ("workflows", "Workflow Stockroom", "Open the existing sample workflow stockroom.", "Workflow Stockroom", ""),
    ("graphs", "Workflow Graph", "Build and inspect the existing workflow graph.", "Workflow Graph", ""),
    ("lab", "Engineering Lab", "Repositories, check evidence and local development tools.", "Engineering Lab · repositories and checks", ""),
    ("approvals", "Approval Office", "Approve or deny what waits for you, and see what was decided.", "Approval Office", "approvals"),
    ("hq", "Executive Headquarters", "Record your organization’s objectives, products and policies. Nothing here starts work.", "Executive Headquarters", "organization"),
    ("planning", "Planning Room", "Break objectives into steps that become real agent tasks when you start them.", "Planning Room", "plans"),
    ("crm", "Sales Floor", "Your own record of contacts. Nothing here sends them anything.", "Sales Floor", "customers contacts"),
    ("campaigns", "Campaign Desk", "Plan campaigns and approve wording. Nothing here publishes.", "Campaign Desk", "campaigns marketing"),
    ("web", "Web Studio", "Build a website from files, check it, and approve exactly what you looked at. Nothing here is put online.", "Web Studio", "websites pages"),
    ("studio", "Media Studio", "Write scripts, storyboards and subtitles, and keep image, video and audio files with their approvals. Nothing here is published.", "Media Studio", "media video images audio productions"),
    ("ledger", "Ledger", "Your own record of money in and out. Nothing here pays or charges.", "Ledger", "revenue expenses"),
    ("treasury", "Treasury", "Recorded model token use and your limits that pause work. No money amounts.", "Treasury", "budget"),
    ("memory", "Memory Archive", "Search saved memory and inspect its source and versions.", "Memory Archive · colony memory", ""),
    ("library", "Knowledge Library", "Keep the documents your agents may read, shelf by shelf.", "Knowledge Library", "documents"),
    ("academy", "Training Academy", "Write standing instructions later tasks are given to read. No model is trained.", "Training Academy", ""),
    ("research", "Research Lab", "Run the existing synthetic colony experiments (simulation).", "Research Lab · synthetic experiments", ""),
    ("models", "Model Lab", "Choose each agent’s model and fallbacks, and check they can be reached.", "Model Lab", "models"),
    ("hr", "HR Department", "Recruit and manage employee records.", "HR Department", ""),
    ("staff", "Staff Tower", "Manage the station’s staff and recorded sessions.", "Staff Tower", ""),
    ("crew", "Crew Quarters", "Manage pairings and view fictional off-duty life.", "Crew Quarters · pairings and off-duty life", ""),
    ("chat", "Crew chat", "Talk with a crew member through a model you approve for each message.", "Crew chat", ""),
    ("station", "Station Board", "Quests, focus, commands, activity, hours and notices from recorded events.", "Station Board · quests, focus, commands, activity, hours, notices", ""),
    ("server", "Server Room", "Inspect this device’s real resource readings.", "Server Room · this device", ""),
    ("comms", "Communications Center", "Let an outside AI program read what you choose, and see what it suggests. Nothing it suggests happens until you approve it.", "Communications Center", "mcp connections integrations clients"),
    ("market", "Plugin Store", "Review and manage the existing plugin catalog.", "Plugin Store · plugins", ""),
    ("relay", "Relay Tower", "Review worker machines and their connection scope.", "Relay Tower · worker machines", ""),
    ("scout", "Scout tools", "Inspect context, budgets, skills and monitors. Nothing here is saved.", "Scout tools · context, budget, skills, patrol, watchtower", ""),
    ("settings", "Comfort and display", "Dream Radio, display, accessibility and presence settings.", "Comfort and display", "settings"),
    ("maintenance", "Maintenance", "See how this world and this computer are doing, and repair.", "Maintenance", "health repair diagnostics"),
    ("timemachine", "Time Machine", "Make, check and bring back this app’s own copies of this world.", "Time Machine · backups of this world", "backup restore snapshot"),
    ("security", "Security Center", "See who may do what, what was connected to, and look for secrets in a project.", "Security Center", "secrets privacy network"),
    ("home", "Your room", "Your own private room, in 2D or 3D, with a PC to reach your agents.", "Your room", "bedroom furniture desk pc"),
    ("city", "City Hall", "Walk or manage the city view of this app. Scenery is labelled.", "City Hall · the Infinite City", ""),
    ("worlds", "World Directory", "Manage and switch local worlds.", "World Directory", ""),
    ("layout", "Layout Studio", "Fit out rooms within the current local floor.", "Layout Studio", ""),
    ("ecosystem", "Ecosystem Wing", "Open the existing ecosystem and integration tools.", "Ecosystem Wing", ""),
    ("colony", "Colony", "Inspect colony resources and routines (simulation).", "Colony · simulation", ""),
    ("case", "Casebook", "Read and investigate the optional fictional mystery.", "Casebook · the missing Platform 13 (fiction)", ""),
    ("expansion", "Expansion wing", "Survey and fit out wings entered from a station gate (colony simulation).", "Expansion wing · colony simulation", ""),
    ("desktop", "Station desktop", "Open and pin the station’s applications.", "Station desktop · application launcher", ""),
];
const GENRES: &str = "Commercial Vaporwave Mallsoft Weatherwave Synthwave Eccojams Broken Transmission Slushwave Frutiger Aero Dreampunk Bossa Nova";
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { App, District, Crew }
impl Kind { pub fn word(self) -> &'static str { match self { Kind::App => "App", Kind::District => "District", Kind::Crew => "Crew" } } }
/// One of the crew as the finder shows it: the map's own record, and what an agent is doing.
#[derive(Clone)]
pub struct Person { pub member: Member, pub state: String, pub scripted: bool }
#[derive(Clone)]
pub struct Entry { pub kind: Kind, pub id: String, pub code: String, pub label: String, pub detail: String, pub pinned: bool, /** The nearest way in. */ pub stop: Option<&'static District>, /** The ride there; none when it is here or while one runs. */ pub plan: Option<Ride>, search: [String; 3] }
impl Entry { pub fn key(&self) -> String { format!("{}:{}", self.kind.word(), self.id) } }
/// From where, and what is pinned.
pub struct Here<'a> { pub crew: &'a [Person], pub pins: &'a [String], pub from: &'a str, pub riding: bool }
pub fn directory(h: &Here<'_>) -> Vec<Entry> {
    let route = |d: &District| if h.riding { None } else { plan_ride(h.from, d.id) };
    let entry = |kind: Kind, id: &str, code: &str, label: &str, detail: String, keywords: String, stops: Vec<&'static District>| {
        // Some tools have more than one entrance. The shortest trip is preferred.
        let nearer = |d: &District, b: &District| matches!((route(d), route(b)), (Some(d), Some(b)) if d.stops() < b.stops()) || d.id == h.from;
        let stop = stops.iter().copied().reduce(|b, d| if nearer(d, b) { d } else { b });
        let terms = std::iter::once(detail.as_str()).chain([keywords.as_str()]).chain(stops.iter().map(|d| d.name)).collect::<Vec<_>>().join(" ");
        Entry { kind, search: [bare(label), bare(code), bare(&terms)], pinned: kind == Kind::App && h.pins.iter().any(|p| p == id), plan: stop.and_then(route), stop, id: id.into(), code: code.into(), label: label.into(), detail }
    };
    let apps = TOOLS.iter().map(|(id, name, detail, caption, words)| {
        // A gate is a way in too: the expansion wing is opened from one.
        let stops = DISTRICTS.iter().filter(|d| d.tool.iter().chain(d.more).any(|t| t.1 == *id) || routes_from(d.id).gate.is_some_and(|g| g.panel == *id)).collect();
        let code = liminal_city::PANELS.iter().find(|p| p.0 == *id).map_or("", |p| p.1);
        entry(Kind::App, id, code, name, (*detail).into(), format!("{caption} {words} {id} {}", if *id == "settings" { GENRES } else { "" }), stops)
    });
    let places = DISTRICTS.iter().map(|d| entry(Kind::District, d.id, d.n, d.name, d.landmark.into(), std::iter::once(d.role).chain(d.enter.iter().map(|e| e.0)).collect::<Vec<_>>().join(" "), vec![d]));
    let people = h.crew.iter().map(|p| {
        let m = &p.member;
        let detail = [if m.profession.is_empty() { m.role.as_str() } else { &m.profession }, if m.agent { &p.state } else { &m.status }, if p.scripted { "scripted (not AI)" } else { "" }, if m.off_duty.is_some() { "off duty (simulation)" } else { "" }].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" · ");
        entry(Kind::Crew, &m.id, if m.agent { "AGT" } else { "STF" }, &m.label, detail, String::new(), district(district_of(m)).into_iter().collect())
    });
    apps.chain(places).chain(people).collect()
}
/// What a query finds, the best first: `>` narrows it to tools, `#` to districts, `@` to the crew.
pub fn matches<'e>(all: &'e [Entry], query: &str, recent: &[String]) -> Vec<&'e Entry> {
    let q = bare(js::trim(query));
    let scope = match q.chars().next() { Some('>') => Some(Kind::App), Some('#') => Some(Kind::District), Some('@') => Some(Kind::Crew), _ => None };
    let q = if scope.is_some() { js::trim(&q[1..]) } else { &q };
    let words: Vec<&str> = q.split_whitespace().collect();
    let mut found: Vec<(&Entry, u8, usize)> = all.iter().filter(|e| scope.is_none_or(|s| s == e.kind)).filter_map(|e| {
        let [label, code, terms] = &e.search;
        if !words.iter().all(|w| label.contains(w) || code.contains(w) || terms.contains(w)) { return None; }
        let rank = if q.is_empty() || code == q || label == q { 0 } else if label.starts_with(q) { 1 } else if words.iter().all(|w| label.contains(w)) { 2 } else { 3 };
        Some((e, rank, recent.iter().position(|k| *k == e.key()).unwrap_or(usize::MAX)))
    }).collect();
    found.sort_by(|a, b| a.1.cmp(&b.1).then(b.0.pinned.cmp(&a.0.pinned)).then(a.2.cmp(&b.2)));
    found.into_iter().map(|f| f.0).collect()
}

// On the desk

/// What was typed, and what was gone to lately in this world.
#[derive(Default)]
pub struct Finder { pub query: String, at: usize, recent: Vec<String>, world: String, /** What can be found, and what it was read for. */ all: Vec<Entry>, read: Option<(usize, String, bool)> }
/// The district a room of the mall lies in.
fn home(room: &str) -> Option<&'static str> { Some(match room { "atrium" => "nexus", "shop" | "outbox" => "mall", "arcade" => "engineering", "archive" => "archive", "garden" => "botanical", "residence" => "residential", "transit" => "hypernet", "passage" => "backrooms", _ => return None }) }
impl App {
    fn people(&self) -> Vec<Person> {
        let agents = self.desk.as_ref().and_then(|d| d.harness().agents().ok()).unwrap_or_default();
        members(&self.scene.crew, self.reading.as_ref(), crate::city::now().hour).into_iter().map(|m| {
            let a = m.id.strip_prefix("h:").and_then(|id| agents.iter().find(|a| a.id == id));
            Person { state: a.map_or(m.status.clone(), |a| a.state.clone()), scripted: a.is_some_and(|a| a.scripted), member: m }
        }).collect()
    }
    /// "Find a tool": tools, districts and the crew, and sums. Choosing one only goes there.
    pub(crate) fn finder(&mut self, ui: &mut Ui) {
        ui.add_space(8.0);
        ui.label(RichText::new("Tools").strong().color(ink(0xffc999)));
        let mut f = std::mem::take(&mut self.find);
        let world = self.desk.as_ref().map_or(String::new(), |d| d.world().to_owned());
        // Where one went in one world is not carried into another.
        if !f.world.is_empty() && f.world != world { f = Finder::default(); }
        f.world = world;
        let on_map = matches!(self.view, View::Colony | View::ColonySolid);
        let (chosen, riding) = self.colony.as_ref().map_or(("nexus", false), crate::maps::Colony::place);
        let from = if on_map { chosen } else { home(&self.scene.room).unwrap_or(chosen) };
        let now = (self.revision, from.to_owned(), riding);
        if f.read.as_ref() != Some(&now) {
            let pins: Vec<String> = self.desk.as_ref().map_or(vec![], |d| liminal_core::display::load(&d.root)["desktopPins"].as_array().into_iter().flatten().filter_map(|p| p.as_str().map(Into::into)).collect());
            f.all = directory(&Here { crew: &self.people(), pins: &pins, from, riding });
            f.read = Some(now);
        }
        let name = ui.label("Find a tool");
        let field = ui.add(egui::TextEdit::singleline(&mut f.query).desired_width(f32::INFINITY).hint_text("or a district, one of the crew, a sum")).labelled_by(name.id);
        if field.changed() { f.at = 0; }
        ui.label(RichText::new("> for tools only, # districts, @ crew. A line that begins with = is worked out: =12*3, =5 km to mi.").size(12.0).color(ink(QUIET)));
        let entered = field.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
        let mut go: Option<(Entry, bool)> = None;
        if let Some((_, said)) = calculation(&f.query) { ui.label(said); }
        else if let Some(panel) = phrase(&f.query) {
            match panel.and_then(|id| f.all.iter().find(|e| e.kind == Kind::App && e.id == id)) {
                Some(e) => { ui.label(format!("Open {}. Opens this panel only; no work is started. Select Confirm open panel to continue.", e.label)); if ui.button("Confirm open panel").clicked() { go = Some((e.clone(), false)); } }
                None => { ui.label("Unsupported command. Try open treasury, open planning room, open approval office or open memory archive."); }
            }
        } else {
            let found = matches(&f.all, &f.query, &f.recent);
            if field.has_focus() && !found.is_empty() {
                let (down, up) = ui.input(|i| (i.key_pressed(egui::Key::ArrowDown), i.key_pressed(egui::Key::ArrowUp)));
                if down { f.at = (f.at + 1) % found.len(); } else if up { f.at = (f.at + found.len() - 1) % found.len(); }
            }
            f.at = f.at.min(found.len().saturating_sub(1));
            ui.horizontal_wrapped(|ui| {
                ui.label(RichText::new(if found.len() == 1 { "1 match".into() } else { format!("{} matches", found.len()) }).size(12.0).color(ink(QUIET)));
                if !f.recent.is_empty() && ui.small_button("Clear recent places").clicked() { f.recent.clear(); }
            });
            if found.is_empty() { ui.label("No matches. Try an app code, district number or crew name."); }
            for (i, e) in found.into_iter().enumerate() {
                let (on, key) = (i == f.at, e.key());
                let note = if e.pinned { " · Pinned" } else if f.recent.contains(&key) { " · Recent" } else { "" };
                let r = ui.selectable_label(on, format!("{}  {}{}{note}", e.code, e.label, match e.kind { Kind::App => "", Kind::District => " · District", Kind::Crew => " · Crew" }));
                let heard = format!("{} {}{}", match e.kind { Kind::App => "Open", Kind::District => "Visit", Kind::Crew => "Inspect" }, e.label, if e.kind == Kind::Crew { format!(" ({})", e.detail) } else { String::new() });
                r.widget_info(|| egui::WidgetInfo::selected(egui::Role::Button, true, on, &heard));
                if r.clicked() || on && entered { go = Some((e.clone(), false)); }
                // What is known of the one that Enter goes to. A query is needed: a list of everything shows only names.
                if !on || f.query.trim().is_empty() { continue; }
                ui.indent("found", |ui| {
                    ui.label(RichText::new(&e.detail).size(12.0));
                    let way = match (&e.plan, e.stop) { (Some(p), _) => { let c = ride_card(p); format!("{} · {}", c.legs.join(" · "), c.total) } _ if riding => "Ride in progress. Finish it to plan another trip.".into(), (_, Some(d)) => format!("At this station · {}", d.name), _ => "Available directly from the desktop.".into() };
                    ui.label(RichText::new(way).size(12.0).color(ink(QUIET)));
                    if e.plan.is_some() && ui.button("Show boarding card").clicked() { go = Some((e.clone(), true)); }
                });
            }
        }
        if let Some((e, trip)) = go {
            let key = if trip { format!("District:{}", e.stop.map_or("", |d| d.id)) } else { e.key() };
            f.recent.retain(|k| *k != key);
            f.recent.insert(0, key);
            f.recent.truncate(5);
            f.query.clear();
            f.at = 0;
            self.go_found(&e, trip, from);
        }
        self.find = f;
    }
    /// Goes to what was found. A trip shows its boarding card on the colony map; boarding is another press.
    fn go_found(&mut self, e: &Entry, trip: bool, from: &'static str) {
        if e.kind == Kind::App && !trip { self.open_tool(&e.id); return; }
        let Some(d) = e.stop else { return };
        self.panel = None;
        if !matches!(self.view, View::Colony | View::ColonySolid) { self.view = View::Colony; }
        let c = self.colony.get_or_insert_default();
        if trip { c.trip(from, d.id); } else { c.visit(d.id, (e.kind == Kind::Crew).then(|| e.id.clone())); }
        if e.kind == Kind::Crew { self.picked = Some(e.id.clone()); }
        self.say = if trip { format!("The boarding card to {} {} is on this desk. Nothing was boarded yet.", d.n, d.name) } else if e.kind == Kind::Crew { format!("{} is in {} {}.", e.label, d.n, d.name) } else { format!("{} {}.", d.n, d.name) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::replay::{run, Stage, Subject};
    use liminal_base::{json, Res, Value};
    struct Original;
    impl Subject for Original {
        fn open(_: &Stage) -> Res<Self> { Ok(Self) }
        fn call(&mut self, op: &str, a: &[Value]) -> Res<Value> {
            let t = |v: &Value, k: &str| v[k].as_str().unwrap_or("").to_owned();
            let texts = |v: &Value| v.as_array().into_iter().flatten().map(|x| x.as_str().unwrap_or("").to_owned()).collect::<Vec<_>>();
            let all = || {
                let h = &a[0];
                let crew: Vec<Person> = h["crew"].as_array().into_iter().flatten().map(|m| Person { state: t(m, "state"), scripted: m["scripted"] == true, member: Member { id: t(m, "id"), label: t(m, "label"), role: t(m, "role"), status: t(m, "status"), agent: m["agent"] == true, profession: t(m, "profession"), color: None, off_duty: m["offDuty"]["district"].as_str().map(Into::into) } }).collect();
                directory(&Here { crew: &crew, pins: &texts(&h["pins"]), from: h["from"].as_str().unwrap_or(""), riding: h["riding"] == true })
            };
            let q = a[0].as_str().unwrap_or("");
            Ok(match op {
                "sum" => calculation(q).map_or(Value::Null, |(ok, text)| json!({ "ok": ok, "text": text })),
                "phrase" => phrase(q).map_or(Value::Null, |p| p.map_or(json!({}), |id| json!({ "id": id }))),
                "find" => matches(&all(), a[1].as_str().unwrap_or(""), &texts(&a[2])).iter().map(|e| e.key()).collect(),
                _ => all().iter().map(|e| json!({ "key": e.key(), "code": e.code, "label": e.label, "detail": e.detail, "pinned": e.pinned, "stop": e.stop.map(|d| d.id), "card": e.plan.as_ref().map(|p| { let c = ride_card(p); json!({ "legs": c.legs, "total": c.total }) }) })).collect(),
            })
        }
    }
    #[test] fn the_finder_answers_as_recorded() { assert_eq!(run::<Original>(include_str!("../cases/station-finder.json")), 5); }

    #[test]
    fn what_is_found_is_gone_to_and_nothing_else_happens() {
        let ctx = egui::Context::default();
        ctx.enable_accesskit();
        let at = std::env::temp_dir().join(format!("liminal-finder-{}", liminal_base::ids::uuid()));
        let mut app = App::with(&ctx, crate::app::Start { profile: Some(at.join("none")), ..Default::default() });
        app.desk = Some(crate::session::Desk::throwaway(liminal_base::Clock::system()).unwrap());
        let words = |app: &mut App, q: &str| {
            app.find.query = q.into();
            let input = egui::RawInput { screen_rect: Some(egui::Rect::from_min_size(egui::Pos2::ZERO, egui::vec2(620.0, 4000.0))), ..Default::default() };
            let mut out = ctx.run_ui(input, |ui| { egui::CentralPanel::default().show(ui, |ui| app.finder(ui)); });
            out.textures_delta.clear();
            let tree = out.platform_output.accesskit_update.unwrap();
            assert_eq!(crate::panels::tests::unnamed(&tree), None);
            crate::panels::tests::words(&tree)
        };
        assert!(words(&mut app, "= 5 km to mi").contains("Result: 3.10685596118667 mi"));
        assert!(words(&mut app, "open treasury").contains("Confirm open panel"));
        let t = words(&mut app, "#08");
        assert!(t.contains("1 match") && t.contains("Visit Botanical District") && t.contains("Show boarding card"), "{t}");
        assert_eq!(app.panel, None, "looking opens nothing");
        let find = |app: &App, q: &str| matches(&app.find.all, q, &[])[0].clone();
        let e = find(&app, "#08");
        app.go_found(&e, true, "nexus");
        assert!(app.view == View::Colony && app.colony.as_ref().unwrap().place() == ("nexus", false));
        app.go_found(&e, false, "nexus");
        assert_eq!(app.colony.as_ref().unwrap().place().0, "botanical");
        let e = find(&app, ">trs");
        app.go_found(&e, false, "nexus");
        assert_eq!(app.panel.as_deref(), Some("treasury"));
    }
}
