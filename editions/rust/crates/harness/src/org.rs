//! The Enterprise District's organization: its profile, and the records the owner writes about it. A
//! record is text the owner reads: it grants no agent anything. Rust counterpart of
//! `src/harness/org.js`.
use crate::check::{absent, bad_line, bad_text, current, day, from_one, given, id, line, prose, stamp, untrusted};
use crate::events::About;
use crate::index::{text, whole, Harness, Row};
use liminal_base::{fail, ids, js, json, Db, Map, Res, Value};

pub const FORMAT: &str = "liminal-organization/1";
pub const KINDS: &[&str] = &["objective", "product", "customer", "brand", "procedure", "policy", "kpi", "budget"];
pub const EMBLEMS: &[&str] = &["tower", "lantern", "gate", "anchor", "compass", "bridge", "archive", "signal", "orchard", "forge", "harbor", "atrium"];
const NAME: usize = 60;
const MISSION: usize = 2000;
const TITLE: usize = 120;
const BODY: usize = 4000;
const RECORDS: i64 = 400;
const STALE: &str = "This changed since you opened it. Reload and try again.";

fn only<'a>(x: &'a Value, keys: &[&str], what: &str) -> Res<&'a Row> {
    let Value::Object(m) = x else { fail!("Invalid {what}.") };
    if let Some(k) = m.keys().find(|k| !keys.contains(&k.as_str())) { fail!("A {what} has no \"{k}\"."); }
    Ok(m)
}
fn line_of(x: Option<&Value>, label: &str, max: usize) -> Res<String> { match line(x, max) { Some(t) => Ok(t), None => fail!("Enter {label} (1–{max} characters on one line).") } }
fn maybe_line(x: Option<&Value>, label: &str, max: usize) -> Res<Option<String>> { if absent(x) { Ok(None) } else { line_of(x, label, max).map(Some) } }
fn text_of(x: Option<&Value>, label: &str, max: usize) -> Res<String> {
    if absent(x) { return Ok(String::new()); }
    match prose(x, max) { Some(t) => Ok(t), None => fail!("{label} can be up to {max} characters of plain text.") }
}
fn day_of(x: Option<&Value>, label: &str) -> Res<Option<String>> {
    if absent(x) { return Ok(None); }
    match x.and_then(Value::as_str).filter(|t| day(t)) { Some(t) => Ok(Some(t.into())), None => fail!("{label} is a date written YYYY-MM-DD.") }
}
fn number_of(x: Option<&Value>, label: &str) -> Res<Value> { match x.filter(|v| v.as_f64().is_some_and(|n| n.is_finite() && n.abs() <= 1e15)) { Some(v) => Ok(v.clone()), None => fail!("{label} is a number.") } }
fn whole_of(x: Option<&Value>, label: &str) -> Res<Option<i64>> { given(x).map(|v| js::safe_int(v).filter(|n| *n >= 0).map_or_else(|| fail!("{label} is a whole number, 0 or more."), Ok)).transpose() }
fn one_of(x: Option<&Value>, list: &[&str], normal: &str, refusal: &str) -> Res<String> {
    match given(x) { None => Ok(normal.into()), Some(v) => match v.as_str().filter(|t| list.contains(t)) { Some(t) => Ok(t.into()), None => fail!("{refusal}") } }
}
fn identity_of(x: &Value) -> Res<Value> {
    let m = only(x, &["tagline", "color", "emblem"], "organization identity")?;
    let mut out = Map::new();
    if let Some(t) = maybe_line(m.get("tagline"), "a tagline", 120)? { out.insert("tagline".into(), t.into()); }
    if !absent(m.get("color")) {
        let Some(c) = m["color"].as_str().filter(|c| c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))) else { fail!("A colour is written #rrggbb, in lower case.") };
        out.insert("color".into(), c.into());
    }
    if !absent(m.get("emblem")) { out.insert("emblem".into(), one_of(m.get("emblem"), EMBLEMS, "", &format!("An emblem is one of: {}.", EMBLEMS.join(", ")))?.into()); }
    Ok(out.into())
}
/// What a record of each kind may hold besides its title and text.
fn data_of(kind: &str, d: &Value) -> Res<Value> {
    let mut out = Map::new();
    let mut put = |k: &str, v: Value| { if !v.is_null() { out.insert(k.into(), v); } };
    match kind {
        "objective" => {
            let d = only(d, &["state", "due"], kind)?;
            let due = day_of(d.get("due"), "The due date")?;
            put("state", one_of(d.get("state"), &["open", "met", "dropped"], "open", "An objective is open, met or dropped.")?.into());
            put("due", due.into());
        }
        "product" => {
            let d = only(d, &["type", "price"], kind)?;
            let price = maybe_line(d.get("price"), "a price", 60)?;
            put("type", one_of(d.get("type"), &["product", "service"], "product", "Choose product or service.")?.into());
            put("price", price.into());
        }
        "customer" => put("segment", maybe_line(only(d, &["segment"], kind)?.get("segment"), "a segment", 120)?.into()),
        "brand" => put("aspect", one_of(only(d, &["aspect"], "brand guideline")?.get("aspect"), &["voice", "visual", "naming", "other"], "other", "A brand guideline covers voice, visual, naming or other.")?.into()),
        "kpi" => {
            let d = only(d, &["unit", "target", "current", "asOf"], "KPI")?;
            let unit = maybe_line(d.get("unit"), "a unit", 24)?;
            let now = given(d.get("current")).map(|v| number_of(Some(v), "The current value")).transpose()?;
            let read = day_of(d.get("asOf"), "The \"as of\" date")?;
            if now.is_none() != read.is_none() { fail!("Give a current value together with the date it was read."); }
            put("target", number_of(d.get("target"), "The target")?);
            put("unit", unit.into());
            put("current", now.into());
            put("asOf", read.into());
        }
        "budget" => {
            let d = only(d, &["period", "tokens", "amount", "currency"], kind)?;
            let (tokens, amount) = (whole_of(d.get("tokens"), "The token budget")?, whole_of(d.get("amount"), "The amount")?);
            if tokens.is_none() && amount.is_none() { fail!("A budget names tokens, an amount, or both."); }
            if amount.is_none() != absent(d.get("currency")) { fail!("Give an amount together with its currency."); }
            if amount.is_some() && !d["currency"].as_str().is_some_and(|c| c.len() == 3 && c.bytes().all(|b| b.is_ascii_uppercase())) { fail!("A currency is three capital letters, such as USD."); }
            put("period", one_of(d.get("period"), &["month", "quarter", "year", "total"], "month", "A budget covers a month, a quarter, a year or the total.")?.into());
            put("tokens", tokens.into());
            put("amount", amount.into());
            if amount.is_some() { put("currency", d["currency"].clone()); }
        }
        _ => { only(d, &[], kind)?; }
    }
    Ok(out.into())
}
fn shape(r: &Row) -> Res<Value> {
    Ok(json!({ "id": r["id"], "kind": r["kind"], "title": r["title"], "body": r["body"], "data": serde_json::from_str::<Value>(&text(r, "data"))?, "departmentId": r["department_id"], "projectId": r["project_id"],
        "status": r["status"], "revision": r["revision"], "createdAt": r["created_at"], "updatedAt": r["updated_at"] }))
}
struct Clean { title: String, body: String, data: String, department: Value, project: Value }

impl Harness {
    fn org_profile(&self) -> Res<Option<Row>> { self.row("SELECT * FROM org_profile WHERE one=1", &[]) }
    fn org_needed(&self) -> Res<Row> { match self.org_profile()? { Some(p) => Ok(p), None => fail!("Found the organization first.") } }
    /// The organization, founded or not, with counts of what the world holds.
    pub fn organization(&self) -> Res<Value> {
        let n = |sql: &str| self.db().int(sql, &[]);
        let mut records: Map<String, Value> = KINDS.iter().map(|k| ((*k).into(), 0.into())).collect();
        for r in self.rows("SELECT kind, COUNT(*) AS n FROM org_records WHERE status='active' GROUP BY kind", &[])? { records.insert(text(&r, "kind"), r["n"].clone()); }
        let counts = json!({ "agents": n("SELECT COUNT(*) AS n FROM agents WHERE fired_at IS NULL")?, "departments": n("SELECT COUNT(*) AS n FROM departments")?, "projects": n("SELECT COUNT(*) AS n FROM projects")?, "records": records });
        Ok(match self.org_profile()? {
            None => json!({ "format": FORMAT, "founded": false, "id": null, "name": null, "mission": "", "identity": {}, "revision": 0, "createdAt": null, "updatedAt": null, "counts": counts }),
            Some(p) => json!({ "format": FORMAT, "founded": true, "id": p["id"], "name": p["name"], "mission": p["mission"], "identity": serde_json::from_str::<Value>(&text(&p, "identity"))?, "revision": p["revision"], "createdAt": p["created_at"], "updatedAt": p["updated_at"], "counts": counts }),
        })
    }
    /// One organization for each world, once.
    pub fn found_organization(&self, input: &Value) -> Res<Value> {
        let m = only(input, &["name", "mission", "identity"], "organization")?;
        let name = line_of(m.get("name"), "the organization's name", NAME)?;
        let mission = text_of(m.get("mission"), "The mission", MISSION)?;
        let identity = identity_of(given(m.get("identity")).unwrap_or(&json!({})))?;
        self.events.transaction(|| {
            if self.org_profile()?.is_some() { fail!("This world already has its organization. Edit it instead."); }
            let (id, at) = (ids::uuid(), self.now());
            self.run("INSERT INTO org_profile(one,id,name,mission,identity,revision,created_at,updated_at) VALUES(1,?,?,?,?,1,?,?)", &[id.as_str().into(), name.as_str().into(), mission.into(), js::stringify(&identity).into(), at.into(), at.into()])?;
            self.events.append("org.created", json!({ "orgId": id, "name": name }), About::default())
        })?;
        self.changed();
        self.organization()
    }
    pub fn update_organization(&self, patch: &Value, expected: &Value) -> Res<Value> {
        let m = only(patch, &["name", "mission", "identity"], "organization")?;
        self.events.transaction(|| {
            let p = self.org_needed()?;
            current(whole(&p, "revision"), expected, STALE)?;
            let had = |k: &str| text(&p, k);
            let next = [
                ("name", m.get("name").map_or_else(|| Ok(had("name")), |v| line_of(Some(v), "the organization's name", NAME))?),
                ("mission", m.get("mission").map_or_else(|| Ok(had("mission")), |v| text_of(Some(v), "The mission", MISSION))?),
                ("identity", m.get("identity").map_or_else(|| Ok(had("identity")), |v| identity_of(v).map(|i| js::stringify(&i)))?),
            ];
            let fields: Map<String, Value> = next.iter().filter(|(k, v)| had(k) != *v).map(|(k, _)| ((*k).into(), true.into())).collect();
            if fields.is_empty() { return Ok(()); }
            self.run("UPDATE org_profile SET name=?,mission=?,identity=?,revision=revision+1,updated_at=? WHERE one=1", &[next[0].1.as_str().into(), next[1].1.as_str().into(), next[2].1.as_str().into(), self.now().into()])?;
            self.events.append("org.updated", json!({ "orgId": p["id"], "name": next[0].1, "fields": fields }), About::default()).map(|_| ())
        })?;
        self.changed();
        self.organization()
    }
    pub fn org_records(&self, kind: Option<&str>, archived: bool) -> Res<Vec<Value>> {
        if kind.is_some_and(|k| !KINDS.contains(&k)) { fail!("A record is one of: {}.", KINDS.join(", ")); }
        let status = Value::from(if archived { "archived" } else { "active" });
        match kind {
            Some(k) => self.rows("SELECT * FROM org_records WHERE status=? AND kind=? ORDER BY created_at, id", &[status, k.into()])?,
            None => self.rows("SELECT * FROM org_records WHERE status=? ORDER BY kind, created_at, id", &[status])?,
        }.iter().map(shape).collect()
    }
    pub fn org_record(&self, record: &Value) -> Res<Value> {
        match id(record).map(|i| self.row("SELECT * FROM org_records WHERE id=?", &[i.into()])).transpose()?.flatten() { Some(r) => shape(&r), None => fail!("Unknown organization record.") }
    }
    fn clean_record(&self, kind: &str, x: &Row) -> Res<Clean> {
        let link = |k: &str, table: &str, what: &str| -> Res<Value> {
            let Some(v) = given(x.get(k)) else { return Ok(Value::Null) };
            if !v.is_string() || !self.has(&format!("SELECT 1 FROM {table} WHERE id=?"), std::slice::from_ref(v))? { fail!("Unknown {what}."); }
            Ok(v.clone())
        };
        Ok(Clean { title: line_of(x.get("title"), "a title", TITLE)?, body: text_of(x.get("body"), "The text", BODY)?, data: js::stringify(&data_of(kind, given(x.get("data")).unwrap_or(&json!({})))?), department: link("departmentId", "departments", "department")?, project: link("projectId", "projects", "project")? })
    }
    pub fn add_org_record(&self, input: &Value) -> Res<Value> {
        let m = only(input, &["kind", "title", "body", "data", "departmentId", "projectId"], "record")?;
        let Some(kind) = m.get("kind").and_then(Value::as_str).filter(|k| KINDS.contains(k)) else { fail!("A record is one of: {}.", KINDS.join(", ")) };
        let new = ids::uuid();
        self.events.transaction(|| {
            let (p, row, at) = (self.org_needed()?, self.clean_record(kind, m)?, self.now());
            if self.db().int("SELECT COUNT(*) AS n FROM org_records", &[])? >= RECORDS { fail!("An organization keeps up to {RECORDS} records, archived ones included."); }
            self.run("INSERT INTO org_records(id,kind,title,body,data,department_id,project_id,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,?,?)",
                &[new.as_str().into(), kind.into(), row.title.as_str().into(), row.body.into(), row.data.into(), row.department, row.project, "active".into(), at.into(), at.into()])?;
            self.events.append("org.record.saved", json!({ "orgId": p["id"], "recordId": new, "kind": kind, "title": row.title, "created": true, "revision": 1 }), About::default())
        })?;
        self.changed();
        self.org_record(&new.into())
    }
    pub fn update_org_record(&self, record: &Value, patch: &Value, expected: &Value) -> Res<Value> {
        let m = only(patch, &["title", "body", "data", "departmentId", "projectId"], "record")?;
        self.events.transaction(|| {
            let (p, cur) = (self.org_needed()?, self.org_record(record)?);
            let revision = cur["revision"].as_i64().unwrap_or(0);
            current(revision, expected, STALE)?;
            if cur["status"] != "active" { fail!("Restore this record before editing it."); }
            let mut merged = cur.as_object().cloned().unwrap_or_default();
            merged.extend(m.clone());
            let row = self.clean_record(cur["kind"].as_str().unwrap_or(""), &merged)?;
            self.run("UPDATE org_records SET title=?,body=?,data=?,department_id=?,project_id=?,revision=revision+1,updated_at=? WHERE id=?", &[row.title.as_str().into(), row.body.into(), row.data.into(), row.department, row.project, self.now().into(), record.clone()])?;
            self.events.append("org.record.saved", json!({ "orgId": p["id"], "recordId": record, "kind": cur["kind"], "title": row.title, "created": false, "revision": revision + 1 }), About::default())
        })?;
        self.changed();
        self.org_record(record)
    }
    /// Archived, or restored from the archive. Nothing is deleted.
    pub fn archive_org_record(&self, record: &Value, expected: &Value, archived: bool) -> Res<Value> {
        self.events.transaction(|| {
            let (p, cur) = (self.org_needed()?, self.org_record(record)?);
            current(cur["revision"].as_i64().unwrap_or(0), expected, STALE)?;
            if (cur["status"] == "archived") == archived { return Ok(()); }
            self.run("UPDATE org_records SET status=?,revision=revision+1,updated_at=? WHERE id=?", &[if archived { "archived" } else { "active" }.into(), self.now().into(), record.clone()])?;
            self.events.append("org.record.archived", json!({ "orgId": p["id"], "recordId": record, "kind": cur["kind"], "title": cur["title"], "archived": archived }), About::default()).map(|_| ())
        })?;
        self.changed();
        self.org_record(record)
    }
}

/// Stored text that this file would have written the same way.
fn kept_json(v: &Value, clean: impl FnOnce(&Value) -> Res<Value>) -> bool { v.as_str().is_some_and(|t| js::parse(t).is_some_and(|x| clean(&x).is_ok_and(|x| js::stringify(&x) == t))) }
fn kept_line(v: &Value, max: usize) -> bool { v.as_str().is_some_and(|t| js::trim(t) == t && !t.is_empty() && js::len(t) <= max && !bad_line(t)) }
fn kept_text(v: &Value, max: usize) -> bool { v.as_str().is_some_and(|t| js::trim(t) == t && js::len(t) <= max && !bad_text(t)) }
/// For a restored backup: keeps only what this file would have written. Records without a valid
/// profile go too.
pub fn restore_organization(db: &Db) -> Res<Value> {
    let rows = untrusted(db, "SELECT * FROM org_profile")?;
    let kept = matches!(rows.as_slice(), [(p, false)] if p["one"] == 1 && id(&p["id"]).is_some() && kept_line(&p["name"], NAME) && kept_text(&p["mission"], MISSION)
        && kept_json(&p["identity"], identity_of) && from_one(&p["revision"]) && stamp(&p["created_at"]) && stamp(&p["updated_at"]));
    if !kept {
        db.exec("DELETE FROM org_records; DELETE FROM org_profile;")?;
        return Ok(json!({ "profile": false, "records": 0 }));
    }
    let mut records = 0;
    for (r, bad) in untrusted(db, "SELECT rowid AS rid, * FROM org_records ORDER BY created_at, id")? {
        let kind = text(&r, "kind");
        let ok = !bad && records < RECORDS && id(&r["id"]).is_some() && KINDS.contains(&kind.as_str()) && ["active", "archived"].contains(&text(&r, "status").as_str()) && kept_line(&r["title"], TITLE) && kept_text(&r["body"], BODY)
            && kept_json(&r["data"], |d| data_of(&kind, d)) && from_one(&r["revision"]) && stamp(&r["created_at"]) && stamp(&r["updated_at"]) && ["department_id", "project_id"].iter().all(|k| r[*k].is_null() || r[*k].is_string());
        if !ok { db.run("DELETE FROM org_records WHERE rowid=?", &[r["rid"].clone()])?; continue; }
        for (k, table) in [("department_id", "departments"), ("project_id", "projects")] {
            if !r[k].is_null() && db.get(&format!("SELECT 1 FROM {table} WHERE id=?"), &[r[k].clone()])?.is_none() { db.run(&format!("UPDATE org_records SET {k}=NULL WHERE id=?"), &[r["id"].clone()])?; }
        }
        records += 1;
    }
    Ok(json!({ "profile": true, "records": records }))
}
