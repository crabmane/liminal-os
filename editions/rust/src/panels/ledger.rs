//! Ledger: the owner's own record of money in and out, items that come round, and an estimate of what
//! recorded model calls cost at prices the owner wrote. Nothing here pays, charges or asks a provider
//! for a bill. Counterpart of `src/ui/ledger-panel.mjs`.
use super::parts::*;
use super::{Ctx, Tool};
use crate::session::Desk;
use eframe::egui::Ui;
use liminal_base::{fail, json, Res, Value};
use liminal_harness::ledger::{EVERY, KINDS};
use std::collections::HashMap;

const MAX_PRICE: i64 = 1_000_000_000;
fn kind(k: &str) -> &str { if k == "revenue" { "Revenue" } else { "Expense" } }
fn every(k: &str) -> &str { match k { "week" => "every week", "month" => "every month", _ => "every year" } }
// What is typed is checked here and answered in the form it is typed in; the store speaks of hundredths.
fn amount(t: &str) -> Res<i64> { match cents(t).filter(|n| *n > 0) { Some(n) => Ok(n), None => fail!("Give the amount like 12.50: above 0, digits only, with a point before the decimals and at most two of them.") } }
fn price(t: &str) -> Res<i64> { match cents(t).filter(|n| *n <= MAX_PRICE) { Some(n) => Ok(n), None => fail!("Give each price like 0.50: digits only, with a point before the decimals and at most two of them, from 0 to {}.", money(MAX_PRICE, "").replace(',', "")) } }
fn on(t: &str) -> Value { date(t).map_or_else(|| t.into(), Value::from) }

/// What was typed about an amount of money, before any of it is checked.
#[derive(Default, Clone)]
pub struct Typed { pub kind: String, pub amount: String, pub currency: String, pub category: String, pub memo: String, pub day: String, pub project: String, pub department: String, pub agent: String }
impl Typed {
    fn read(&self) -> Res<Value> { Ok(json!({ "amount": amount(&self.amount)?, "currency": self.currency.trim().to_uppercase(), "category": self.category, "memo": self.memo, "projectId": maybe(&self.project), "departmentId": maybe(&self.department), "agentId": maybe(&self.agent) })) }
}
pub fn add(d: &mut Desk, t: &Typed) -> Res<String> {
    d.may()?;
    let mut x = t.read()?;
    x["kind"] = t.kind.as_str().into();
    if !t.day.trim().is_empty() { x["day"] = on(&t.day); }
    let y = d.harness().add_ledger_entry(&x)?;
    Ok(format!("Recorded {} on {}. Nothing was paid or charged.", money(n(&y, "amount"), s(&y, "currency")), day(n(&y, "day"))))
}
pub fn change(d: &mut Desk, id: &str, t: &Typed, rev: &Value) -> Res<String> {
    d.may()?;
    let mut x = t.read()?;
    if !t.day.trim().is_empty() { x["day"] = on(&t.day); }
    let y = d.harness().update_ledger_entry(&id.into(), &x, rev)?;
    Ok(if y["revision"] == *rev { "Nothing changed." } else { "Entry saved." }.into())
}
pub fn remove(d: &mut Desk, id: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().remove_ledger_entry(&id.into(), rev)?; Ok("Entry removed.".into()) }
pub fn come_round(d: &mut Desk, t: &Typed, how: &str) -> Res<String> {
    d.may()?;
    let mut x = t.read()?;
    if let Some(m) = x.as_object_mut() { m.remove("agentId"); }
    x["kind"] = t.kind.as_str().into();
    x["every"] = how.into();
    if !t.day.trim().is_empty() { x["nextDay"] = on(&t.day); }
    let y = d.harness().add_recurring_item(&x)?;
    Ok(format!("Saved: {}, next on {}. Nothing was recorded yet.", every(s(&y, "every")), day(n(&y, "nextDay"))))
}
pub fn post(d: &mut Desk, id: &str, rev: &Value) -> Res<String> { d.may()?; let x = d.harness().post_recurring_item(&id.into(), rev)?; Ok(format!("Recorded for {}. Next on {}.", day(n(&x["entry"], "day")), day(n(&x["recurring"], "nextDay")))) }
pub fn end(d: &mut Desk, id: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().end_recurring_item(&id.into(), rev)?; Ok("Ended. Its recorded entries are kept.".into()) }
pub fn set_price(d: &mut Desk, provider: &str, model: &str, tokens_in: &str, tokens_out: &str, currency: &str, rev: &Value) -> Res<String> {
    d.may()?;
    let p = d.harness().set_model_price(&json!({ "provider": provider, "model": model, "inputPerMillion": price(tokens_in)?, "outputPerMillion": price(tokens_out)?, "currency": currency.trim().to_uppercase() }), rev)?;
    Ok(format!("Your price for {} {} is saved.", s(&p, "provider"), s(&p, "model")))
}
pub fn unprice(d: &mut Desk, provider: &str, model: &str, rev: &Value) -> Res<String> { d.may()?; d.harness().remove_model_price(&provider.into(), &model.into(), rev)?; Ok("Price removed.".into()) }

struct View { list: Value, sum: Value, recurring: Vec<Value>, prices: Vec<Value>, costs: Value, names: HashMap<String, String>, projects: Vec<(String, String)>, departments: Vec<(String, String)>, agents: Vec<(String, String)>, /** Why the days asked for are not the ones shown. */ why: Option<String> }
fn priced(p: &Value) -> String { format!("{} {}", s(p, "provider"), s(p, "model")) }
/// The records of the days asked for. Days the store refuses are left for this month, with the reason.
fn view(d: &Desk, range: Option<(i64, i64)>) -> Res<View> {
    let h = d.harness();
    let (mut q, mut why) = (range.map_or(json!({}), |r| json!({ "from": r.0, "to": r.1 })), None);
    let list = h.ledger_entries(&q).or_else(|e| { if range.is_none() { return Err(e); } why = Some(format!("Those days cannot be shown: {} This month is shown instead.", e.0)); q = json!({}); h.ledger_entries(&q) })?;
    let (recurring, prices) = (h.recurring_items()?, h.model_prices()?);
    let mut words: Vec<(String, String)> = prices.iter().map(|p| (format!("price {}", priced(p)), priced(p))).collect();
    words.extend(recurring.iter().map(|r| (s(r, "id").to_owned(), format!("{} {}", Some(s(r, "category")).filter(|c| !c.is_empty()).unwrap_or(kind(s(r, "kind"))), money(n(r, "amount"), s(r, "currency"))))));
    words.extend(super::parts::list(&list, "entries").iter().map(|e| (s(e, "id").to_owned(), format!("{} {} {}", day(n(e, "day")), if s(e, "category").is_empty() { kind(s(e, "kind")).to_lowercase() } else { s(e, "category").into() }, money(n(e, "amount"), s(e, "currency"))))));
    let names = name_all(words.iter().map(|w| (w.0.as_str(), w.1.as_str())), &["new entry", "new recurring item", "new price"], |_| vec![]);
    let some = |l: Vec<(String, String)>| { let mut o = options([("", "None")]); o.extend(l); o };
    Ok(View { sum: h.ledger_summary(&q)?, costs: h.model_costs(&q)?, list, recurring, prices, names, why, projects: some(h.projects()?.into_iter().map(|p| (p.id, p.name)).collect()), departments: some(h.departments()?.iter().map(|x| (s(x, "id").into(), s(x, "name").into())).collect()), agents: some(h.agents()?.into_iter().map(|a| (a.id, a.name)).collect()) })
}
fn form(ui: &mut Ui, can: bool, f: &mut Form, v: &View, tag: &str, e: &Value, choose: bool, agent: bool) -> Typed {
    let was = if e.is_null() { String::new() } else { money(n(e, "amount"), "").replace(',', "") };
    Typed {
        kind: if choose { f.pick(ui, can, &format!("{tag} kind"), &options(KINDS.iter().map(|k| (k, kind(k)))), "expense") } else { s(e, "kind").into() },
        amount: f.line(ui, can, &format!("{tag} amount"), 14, &was, "12.50"), currency: f.line(ui, can, &format!("{tag} currency"), 3, s(e, "currency"), "EUR"),
        category: f.line(ui, can, &format!("{tag} category"), 40, s(e, "category"), ""), memo: f.line(ui, can, &format!("{tag} memo"), 300, s(e, "memo"), ""),
        day: f.line(ui, can, &format!("{tag} day"), 10, &e["day"].as_i64().map_or(String::new(), day), if e.is_null() { "YYYY-MM-DD, empty for today" } else { "YYYY-MM-DD, empty keeps the day" }),
        project: f.pick(ui, can, &format!("{tag} project"), &v.projects, s(e, "projectId")), department: f.pick(ui, can, &format!("{tag} department"), &v.departments, s(e, "departmentId")),
        agent: if agent { f.pick(ui, can, &format!("{tag} agent"), &v.agents, s(e, "agentId")) } else { String::new() },
    }
}
fn whose(e: &Value) -> String { ["projectName", "departmentName", "agentName"].iter().map(|k| s(e, k)).filter(|x| !x.is_empty()).collect::<Vec<_>>().join(", ") }

#[derive(Default)]
pub struct Ledger { kept: Kept<View>, range: Option<(i64, i64)>, days: Form, edit: Option<String>, confirm: Option<String>, entry: Form, new: Form, round: Form, price: Form }
impl Tool for Ledger {
    fn draw(&mut self, ui: &mut Ui, c: &mut Ctx<'_>) {
        let can = c.can();
        let v = match self.kept.get(c.desk.stamp, || view(c.desk, self.range)) { Ok(v) => v, Err(e) => { ui.label(format!("The ledger could not be read. {e}")); return; } };
        if let Some(w) = &v.why { ui.label(w); }
        ui.label("Your own record of money in and out. Nothing here pays, charges or asks a provider for a bill: an entry is something you wrote down.");
        quiet(ui, "Amounts are kept to two decimals. Currencies are never added together or converted. Today and this month follow this computer's calendar.");
        let mut again = false;
        let (from, to) = (self.days.line(ui, true, "Ledger from", 10, &day(n(&v.sum, "from")), "YYYY-MM-DD"), self.days.line(ui, true, "Ledger to", 10, &day(n(&v.sum, "to")), "YYYY-MM-DD"));
        ui.horizontal_wrapped(|ui| {
            if ui.button("Show these days").clicked() { match (date(&from), date(&to)) {
                (Some(a), Some(b)) if b < a => *c.say = "The last day is before the first. Put the earlier day in From and the later in To.".into(),
                (Some(a), Some(b)) => { self.range = Some((a, b)); again = true; }
                _ => *c.say = "Give both days as dates like 2027-03-31.".into(),
            } }
            if ui.button("This month").clicked() { self.range = None; self.days.clear(); again = true; }
        });
        heading(ui, &format!("From {} to {}", day(n(&v.sum, "from")), day(n(&v.sum, "to"))));
        let totals = list(&v.sum, "totals");
        if totals.is_empty() { quiet(ui, "No entries in these days."); }
        for t in totals { ui.label(format!("{}: revenue {} · expenses {} · net {} · {}", s(t, "currency"), money(n(t, "revenue"), ""), money(n(t, "expense"), ""), money(n(t, "net"), ""), plural(n(t, "entries"), "entry", "entries"))); }
        for (title, key) in [("By category", "byCategory"), ("By project", "byProject"), ("By department", "byDepartment"), ("By agent", "byAgent")] {
            let rows: Vec<Vec<String>> = list(&v.sum, key).iter().map(|x| vec![word(&x["name"]), s(x, "currency").into(), money(n(x, "revenue"), ""), money(n(x, "expense"), "")]).collect();
            if !rows.is_empty() { table(ui, key, &[title, "Currency", "Revenue", "Expenses"], &rows); }
        }

        heading(ui, "Model calls in these days, at your prices");
        quiet(ui, s(&v.costs, "note"));
        quiet(ui, "Calls are counted by the day in UTC, which near midnight is not always the day here.");
        let models = list(&v.costs, "models");
        if models.is_empty() { quiet(ui, "No model call is recorded in these days."); } else {
            let rows: Vec<Vec<String>> = models.iter().map(|m| vec![priced(m), n(m, "calls").to_string(), count(n(m, "tokensIn")), format!("{}{}", count(n(m, "tokensOut")), if m["tokensEstimated"] == true { " (partly estimated)" } else { "" }), if m["priced"] == true { format!("about {}", money(n(m, "cost"), s(m, "currency"))) } else { "no price written".into() }]).collect();
            table(ui, "costs", &["Model", "Calls", "Tokens in", "Tokens out", "Estimate"], &rows);
            for t in list(&v.costs, "totals") { ui.label(format!("Estimated: about {}", money(n(t, "cost"), s(t, "currency")))); }
            let u = n(&v.costs, "unpriced");
            if u > 0 { quiet(ui, format!("{u} {} no price and {} in no total.", if u == 1 { "model has" } else { "models have" }, if u == 1 { "is" } else { "are" })); }
        }
        fold(ui, "prices", format!("Your prices ({})", v.prices.len()), false, |ui| {
            quiet(ui, "A price is a figure you type, per million tokens. The app knows no price of its own.");
            for p in &v.prices { card(ui, |ui| {
                ui.strong(priced(p));
                quiet(ui, format!("{} in · {} out · {} per million tokens", money(n(p, "inputPerMillion"), ""), money(n(p, "outputPerMillion"), ""), s(p, "currency")));
                let label = format!("Remove price for {}", v.names[&format!("price {}", priced(p))]);
                if button(ui, can, &label, &label) { c.act(|d| unprice(d, s(p, "provider"), s(p, "model"), &p["revision"])); }
            }); }
            let (f, first) = (&mut self.price, models.first().unwrap_or(&Value::Null));
            let provider = f.line(ui, can, "New price provider, as the table shows it", 40, s(first, "provider"), "ollama");
            let model = f.line(ui, can, "New price model", 120, s(first, "model"), "qwen3:8b");
            let (a, b) = (f.line(ui, can, "New price per million tokens in", 14, "", "0.50"), f.line(ui, can, "New price per million tokens out", 14, "", "1.50"));
            let currency = f.line(ui, can, "New price currency", 3, "", "EUR");
            if main_button(ui, can, "Save new price", "Save new price") {
                let have = v.prices.iter().find(|p| p["provider"] == provider.trim() && p["model"] == model.trim()).map_or(Value::Null, |p| p["revision"].clone());
                if c.act(|d| set_price(d, &provider, &model, &a, &b, &currency, &have)) { f.clear(); }
            }
        });

        heading(ui, &format!("What comes round ({})", v.recurring.iter().filter(|r| r["endedAt"].is_null()).count()));
        quiet(ui, "A recurring item is never recorded by itself. Record each occurrence when it is due.");
        for r in &v.recurring { card(ui, |ui| {
            let (id, name, ended) = (s(r, "id"), &v.names[s(r, "id")], !r["endedAt"].is_null());
            let part = |t: &str| if t.is_empty() { String::new() } else { format!(" · {t}") };
            ui.strong(format!("{} · {} · {}{}", kind(s(r, "kind")), money(n(r, "amount"), s(r, "currency")), every(s(r, "every")), part(s(r, "category"))));
            quiet(ui, format!("{}{}{}", if ended { "Ended.".into() } else { format!("Next on {}{}", day(n(r, "nextDay")), if r["due"] == true { " (due now)" } else { "" }) }, part(s(r, "memo")), part(&whose(r))));
            if ended { return; }
            ui.horizontal_wrapped(|ui| {
                let label = format!("Record {name} for {}", day(n(r, "nextDay")));
                if r["due"] == true && main_button(ui, can, &label, &label) { c.act(|d| post(d, id, &r["revision"])); }
                let label = format!("End {name}");
                if button(ui, can, &label, &label) { c.act(|d| end(d, id, &r["revision"])); }
            });
        }); }

        let entries = list(&v.list, "entries");
        heading(ui, &format!("Entries ({}{})", entries.len(), if n(&v.list, "total") > entries.len() as i64 { format!(" of {}", n(&v.list, "total")) } else { String::new() }));
        if entries.is_empty() { quiet(ui, "None in these days."); }
        for e in entries { card(ui, |ui| {
            let (id, name) = (s(e, "id"), &v.names[s(e, "id")]);
            ui.strong(format!("{} · {} · {}{}", day(n(e, "day")), kind(s(e, "kind")), money(n(e, "amount"), s(e, "currency")), if s(e, "category").is_empty() { String::new() } else { format!(" · {}", s(e, "category")) }));
            let about: Vec<String> = [s(e, "memo").to_owned(), whose(e), if e["recurringId"].is_null() { String::new() } else { "from an item that comes round".into() }].into_iter().filter(|x| !x.is_empty()).collect();
            quiet(ui, if about.is_empty() { "No memo.".into() } else { about.join(" · ") });
            if self.edit.as_deref() == Some(id) {
                let f = &mut self.entry;
                let since = f.began(&e["revision"]);
                let t = form(ui, can, f, v, "Entry", e, false, true);
                f.moved(ui, &e["revision"], name);
                ui.horizontal_wrapped(|ui| {
                    if main_button(ui, can, "Save entry", "Save entry") && c.act(|d| change(d, id, &t, &since)) { self.edit = None; }
                    if button(ui, true, "Leave entry as it is", "Leave entry as it is") { self.edit = None; }
                });
                return;
            }
            ui.horizontal_wrapped(|ui| {
                let label = format!("Change {name}");
                if button(ui, can, &label, &label) { self.edit = Some(id.into()); self.confirm = None; self.entry.clear(); }
                if self.confirm.as_deref() == Some(id) {
                    let label = format!("Remove {name} for good");
                    if button(ui, can, &label, &label) && c.act(|d| remove(d, id, &e["revision"])) { self.confirm = None; }
                    let label = format!("Keep {name}");
                    if button(ui, true, &label, &label) { self.confirm = None; }
                } else { let label = format!("Remove {name}"); if button(ui, can, &label, &label) { self.confirm = Some(id.into()); self.edit = None; } }
            });
        }); }
        fold(ui, "record", "Record an entry", entries.is_empty(), |ui| {
            let t = form(ui, can, &mut self.new, v, "New entry", &Value::Null, true, true);
            if main_button(ui, can, "Save new entry", "Save new entry") && c.act(|d| add(d, &t)) { self.new.clear(); }
        });
        fold(ui, "round", "Add something that comes round", false, |ui| {
            let t = form(ui, can, &mut self.round, v, "New recurring item", &Value::Null, true, false);
            quiet(ui, "The day above is the first day it comes round.");
            let how = self.round.pick(ui, can, "New recurring item comes round", &options(EVERY.iter().map(|e| (e, every(e)))), "month");
            if main_button(ui, can, "Save new recurring item", "Save new recurring item") && c.act(|d| come_round(d, &t, &how)) { self.round.clear(); }
        });
        ui.horizontal_wrapped(|ui| for (label, id) in [("Treasury", "treasury"), ("Sales Floor", "crm"), ("Executive Headquarters", "hq")] { c.door(ui, label, id); });
        if again { self.edit = None; self.confirm = None; self.kept.forget(); }
    }
}
