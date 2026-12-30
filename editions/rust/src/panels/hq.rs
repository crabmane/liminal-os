//! Executive Headquarters: the organization this world runs as. Every figure is the owner's own entry:
//! a KPI is not a measurement and a budget is a plan. Nothing here starts work or grants anything.
//! Counterpart of `src/ui/hq-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::{Color32, RichText, Ui};
use liminal_base::{json, Map, Res, Value};
use liminal_harness::org::EMBLEMS;
use std::collections::HashMap;

const SECTIONS: [(&str, &str, &str); 8] = [
    ("objective", "Objectives", "What the organization is trying to reach."), ("product", "Products and services", "What it offers."), ("customer", "Target customers", "Who it is for."),
    ("brand", "Brand guidelines", "How it sounds and looks."), ("procedure", "Operating procedures", "How recurring work is done."), ("policy", "Policies", "Rules the organization keeps."),
    ("kpi", "KPIs", "Your own readings, with the day you read them. The app does not measure these yet."), ("budget", "Budgets", "A plan in tokens, money or both. It does not pause work yet."),
];
enum How { Choice(&'static [&'static str]), Line, Number, Date }
use How::{Choice, Date, Line, Number};
/// The fields each kind keeps beside its title and text.
fn fields(kind: &str) -> &'static [(&'static str, &'static str, How)] {
    match kind {
        "objective" => &[("state", "State", Choice(&["open", "met", "dropped"])), ("due", "Due date", Date)],
        "product" => &[("type", "Kind", Choice(&["product", "service"])), ("price", "Price", Line)],
        "customer" => &[("segment", "Segment", Line)],
        "brand" => &[("aspect", "Covers", Choice(&["voice", "visual", "naming", "other"]))],
        "kpi" => &[("target", "Target", Number), ("unit", "Unit", Line), ("current", "Current value", Number), ("asOf", "Read on", Date)],
        "budget" => &[("period", "Period", Choice(&["month", "quarter", "year", "total"])), ("tokens", "Tokens", Number), ("amount", "Amount, in minor units such as cents", Number), ("currency", "Currency, such as USD", Line)],
        _ => &[],
    }
}

pub fn found(d: &mut Desk, input: &Value) -> Res<String> { d.may()?; Ok(format!("{} founded.", s(&d.harness().found_organization(input)?, "name"))) }
pub fn save(d: &mut Desk, input: &Value, revision: &Value) -> Res<String> { d.may()?; Ok(format!("Saved {}.", s(&d.harness().update_organization(input, revision)?, "name"))) }
pub fn add(d: &mut Desk, kind: &str, input: &Value) -> Res<String> { d.may()?; let mut x = input.clone(); x["kind"] = kind.into(); Ok(format!("Saved \"{}\".", s(&d.harness().add_org_record(&x)?, "title"))) }
pub fn change(d: &mut Desk, id: &str, input: &Value, revision: &Value) -> Res<String> { d.may()?; d.harness().update_org_record(&id.into(), input, revision)?; Ok("Saved.".into()) }
pub fn archive(d: &mut Desk, id: &str, revision: &Value, away: bool) -> Res<String> { d.may()?; d.harness().archive_org_record(&id.into(), revision, away)?; Ok(if away { "Archived. It is kept under Archived records." } else { "Restored." }.into()) }

struct View { org: Value, records: Vec<Value>, archived: Vec<Value>, departments: Vec<(String, String)>, projects: Vec<(String, String)>, names: HashMap<String, String> }
fn view(d: &Desk) -> Res<View> {
    let h = d.harness();
    let (records, archived) = (h.org_records(None, false)?, h.org_records(None, true)?);
    let new: Vec<String> = SECTIONS.iter().map(|x| format!("new {}", x.0)).collect();
    let mut fixed: Vec<&str> = new.iter().map(String::as_str).collect();
    fixed.push("profile");
    let names = name_all(records.iter().chain(&archived).map(|r| (s(r, "id"), s(r, "title"))), &fixed, |_| vec![]);
    let mut departments = options([("", "No department")]);
    departments.extend(h.departments()?.iter().map(|x| (s(x, "id").to_owned(), s(x, "name").to_owned())));
    let mut projects = options([("", "No project")]);
    projects.extend(h.projects()?.into_iter().map(|p| (p.id, p.name)));
    Ok(View { org: h.organization()?, records, archived, departments, projects, names })
}
fn emblems() -> Vec<(String, String)> { let mut o = options([("", "No emblem")]); o.extend(options(EMBLEMS.iter().map(|e| (e, e)))); o }
/// The form of one record. Answers what the store will check again.
fn form(ui: &mut Ui, can: bool, f: &mut Form, v: &View, kind: &str, r: &Value) -> Value {
    let tag = if r.is_null() { format!("New {kind} ") } else { format!("{}: ", v.names[s(r, "id")]) };
    let title = f.line(ui, can, &format!("{tag}title"), 120, s(r, "title"), "");
    let mut data = Map::new();
    for (key, caption, how) in fields(kind) {
        let (label, was) = (format!("{tag}{caption}"), word(&r["data"][*key]));
        let raw = match how {
            Choice(list) => f.pick(ui, can, &label, &options(list.iter().map(|x| (x, x))), if was.is_empty() { list[0] } else { &was }),
            How::Date => f.line(ui, can, &label, 10, &was, "YYYY-MM-DD"),
            _ => f.line(ui, can, &label, 120, &was, ""),
        };
        let raw = raw.trim();
        if !raw.is_empty() { data.insert((*key).into(), if matches!(how, Number) { number(raw) } else { raw.into() }); }
    }
    let body = f.area(ui, can, &format!("{tag}text"), 4000, s(r, "body"), "");
    let department = f.pick(ui, can, &format!("{tag}department"), &v.departments, s(r, "departmentId"));
    let project = f.pick(ui, can, &format!("{tag}project"), &v.projects, s(r, "projectId"));
    json!({ "title": title, "body": body, "data": data, "departmentId": maybe(&department), "projectId": maybe(&project) })
}
fn summary(v: &View, r: &Value) -> String {
    let named = |list: &[(String, String)], id: &str| list.iter().find(|x| x.0 == id).map_or("unknown".to_owned(), |x| x.1.clone());
    let mut out: Vec<String> = fields(s(r, "kind")).iter().filter(|f| !r["data"][f.0].is_null()).map(|f| format!("{}: {}", f.1, word(&r["data"][f.0]))).collect();
    if !s(r, "departmentId").is_empty() { out.push(format!("Department: {}", named(&v.departments, s(r, "departmentId")))); }
    if !s(r, "projectId").is_empty() { out.push(format!("Project: {}", named(&v.projects, s(r, "projectId")))); }
    out.join(" · ")
}

#[derive(Default)]
pub struct Hq { kept: Kept<View>, profile: Form, forms: HashMap<String, Form> }
impl Tool for Hq {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || view(c.desk)) { Ok(v) => v, Err(e) => { ui.label(format!("This world’s organization could not be read. {e}")); return; } };
        let (o, p) = (&v.org, &mut self.profile);
        if o["founded"] != true {
            heading(ui, "This world has no organization yet");
            quiet(ui, "Give this world its organization. It keeps its own agents, departments, projects, memory and files, apart from every other world.");
            card(ui, |ui| {
                let (name, mission) = (p.line(ui, can, "Organization name", 60, "", ""), p.area(ui, can, "Mission", 2000, "", ""));
                let (tagline, emblem) = (p.line(ui, can, "Tagline", 120, "", ""), p.pick(ui, can, "Emblem", &emblems(), ""));
                if main_button(ui, can && !name.trim().is_empty(), "Found organization", "Found organization") && c.act(|d| found(d, &json!({ "name": name, "mission": mission, "identity": { "tagline": tagline, "emblem": emblem } }))) { p.clear(); }
            });
            quiet(ui, "Founding hires no one, starts no work and grants no permission.");
            return;
        }
        let i = &o["identity"];
        card(ui, |ui| {
            let mut plaque = RichText::new(s(o, "name")).strong().size(17.0);
            let color = Color32::from_hex(s(i, "color")).ok();
            // A dark colour would be unreadable as text here, so the name keeps its own and the mark shows it.
            if let Some(c) = color { if c.r() as u16 + c.g() as u16 + c.b() as u16 > 360 { plaque = plaque.color(c); } }
            ui.horizontal(|ui| { if color.is_some() { swatch(ui, s(i, "color")); } ui.label(plaque); });
            let line: Vec<&str> = [s(i, "emblem"), s(i, "tagline")].into_iter().filter(|x| !x.is_empty()).collect();
            ui.label(if line.is_empty() { "Executive Headquarters".into() } else { line.join(" · ") });
        });
        if !s(o, "mission").is_empty() { ui.label(s(o, "mission")); }
        let k = &o["counts"];
        quiet(ui, format!("{} agent(s) · {} department(s) · {} project(s)", n(k, "agents"), n(k, "departments"), n(k, "projects")));
        ui.horizontal_wrapped(|ui| for (label, id) in [("HR Department", "hr"), ("Command Mode", "command"), ("Treasury", "treasury"), ("Worlds", "worlds")] { c.door(ui, label, id); });
        fold(ui, "profile", "Edit profile", false, |ui| {
            let since = p.began(&o["revision"]);
            let (name, mission) = (p.line(ui, can, "Organization name", 60, s(o, "name"), ""), p.area(ui, can, "Mission", 2000, s(o, "mission"), ""));
            let (tagline, emblem) = (p.line(ui, can, "Tagline", 120, s(i, "tagline"), ""), p.pick(ui, can, "Emblem", &emblems(), s(i, "emblem")));
            let color = p.line(ui, can, "Colour, written #rrggbb", 7, s(i, "color"), "");
            p.moved(ui, &o["revision"], "profile");
            if main_button(ui, can, "Save profile", "Save profile") && c.act(|d| save(d, &json!({ "name": name, "mission": mission, "identity": { "tagline": tagline, "emblem": emblem, "color": color.trim() } }), &since)) { p.clear(); }
        });
        for (kind, label, note) in SECTIONS {
            let list: Vec<&Value> = v.records.iter().filter(|r| r["kind"] == kind).collect();
            heading(ui, &format!("{label} ({})", list.len()));
            quiet(ui, note);
            for r in list {
                let (id, name) = (s(r, "id"), &v.names[s(r, "id")]);
                card(ui, |ui| {
                    ui.strong(s(r, "title"));
                    let about = summary(v, r);
                    if !about.is_empty() { quiet(ui, about); }
                    if !s(r, "body").is_empty() { ui.label(s(r, "body")); }
                    fold(ui, id, format!("Edit {name}"), false, |ui| {
                        let f = self.forms.entry(id.into()).or_default();
                        let since = f.began(&r["revision"]);
                        let next = form(ui, can, f, v, kind, r);
                        f.moved(ui, &r["revision"], name);
                        let label = format!("Save {name}");
                        if main_button(ui, can, &label, &label) && c.act(|d| change(d, id, &next, &since)) { f.clear(); }
                    });
                    let label = format!("Archive {name}");
                    if button(ui, can, &label, &label) { c.act(|d| archive(d, id, &r["revision"], true)); }
                });
            }
            fold(ui, ("add", kind), format!("Add to {}", label.to_lowercase()), false, |ui| {
                let f = self.forms.entry(kind.into()).or_default();
                let next = form(ui, can, f, v, kind, &Value::Null);
                let label = format!("Save new {kind}");
                if main_button(ui, can, &label, &label) && c.act(|d| add(d, kind, &next)) { f.clear(); }
            });
        }
        if !v.archived.is_empty() {
            fold(ui, "archived", format!("Archived records ({})", v.archived.len()), false, |ui| for r in &v.archived {
                card(ui, |ui| {
                    ui.strong(s(r, "title"));
                    quiet(ui, s(r, "kind"));
                    let label = format!("Restore {}", v.names[s(r, "id")]);
                    if button(ui, can, &label, &label) { c.act(|d| archive(d, s(r, "id"), &r["revision"], false)); }
                });
            });
        }
    }
}
